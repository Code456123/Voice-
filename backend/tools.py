"""Ledger operations and business rules for Dukaan Saathi."""

from datetime import date, timedelta
from difflib import SequenceMatcher
import json
import math
from typing import Any

from db import get_conn


DEFAULT_BALANCE_LIMIT = 2000.0
CUSTOMER_NAME_ALIASES = {
    "रमेश": "Ramesh",
    "साक्षी": "Sakshi",
    "प्रशांत": "Prashant",
    "निश": "Nish",
}
HONORIFICS = {"ji", "bhau", "chacha", "chachi", "uncle", "aunty"}


def _normalized_name(name: str) -> str:
    normalized = CUSTOMER_NAME_ALIASES.get(name.strip().casefold(), name.strip())
    return " ".join(normalized.casefold().split())


def _customer_candidates(conn: Any, requested_name: str) -> list[str]:
    requested = _normalized_name(requested_name)
    if not requested:
        return []
    names = [
        row["name"]
        for row in conn.execute(
            """SELECT name FROM customers
               UNION SELECT customer_name AS name FROM credit_transactions
               ORDER BY name COLLATE NOCASE"""
        ).fetchall()
    ]
    exact_literal = [
        name for name in names
        if name.strip().casefold() == requested_name.strip().casefold()
    ]
    if exact_literal:
        return exact_literal
    exact = [name for name in names if _normalized_name(name) == requested]
    if exact:
        return exact

    requested_tokens = [token for token in requested.split() if token not in HONORIFICS]
    requested_core = " ".join(requested_tokens)
    candidates: list[str] = []
    for name in names:
        candidate = _normalized_name(name)
        candidate_tokens = [token for token in candidate.split() if token not in HONORIFICS]
        candidate_core = " ".join(candidate_tokens)
        if (
            requested in candidate
            or candidate in requested
            or requested_core in candidate_core
            or candidate_core in requested_core
        ):
            candidates.append(name)
            continue
        similarity = max(
            (
                SequenceMatcher(None, left, right).ratio()
                for left in requested_tokens
                for right in candidate_tokens
            ),
            default=0.0,
        )
        if len(requested_core) >= 4 and similarity >= 0.5:
            candidates.append(name)
    return candidates


def _resolve_customer(conn: Any, customer_name: str) -> tuple[str | None, dict[str, Any] | None]:
    cleaned_name = customer_name.strip()
    if not cleaned_name:
        return None, {"status": "error", "message": "Customer name is required."}
    candidates = _customer_candidates(conn, cleaned_name)
    if len(candidates) > 1:
        return None, {
            "status": "clarification_required",
            "candidates": candidates,
            "message": f"Multiple customers match {cleaned_name}. Ask which customer they mean.",
        }
    return (candidates[0] if candidates else cleaned_name), None


def _balance(conn: Any, customer_name: str) -> float:
    row = conn.execute(
        """SELECT
               COALESCE(SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END), 0)
             - COALESCE(SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END), 0)
                 AS balance
           FROM credit_transactions
           WHERE LOWER(customer_name) = LOWER(?)""",
        (customer_name,),
    ).fetchone()
    return float(row["balance"])


def _balance_limit(conn: Any, customer_name: str) -> float:
    row = conn.execute(
        "SELECT balance_limit FROM customer_limits WHERE LOWER(customer_name)=LOWER(?)",
        (customer_name,),
    ).fetchone()
    return float(row["balance_limit"]) if row else DEFAULT_BALANCE_LIMIT


def _ensure_customer(conn: Any, customer_name: str) -> None:
    conn.execute("INSERT OR IGNORE INTO customers (name) VALUES (?)", (customer_name,))


def _customer_exists(conn: Any, customer_name: str) -> bool:
    row = conn.execute(
        """SELECT 1 FROM customers WHERE LOWER(name)=LOWER(?)
           UNION SELECT 1 FROM credit_transactions
           WHERE LOWER(customer_name)=LOWER(?) LIMIT 1""",
        (customer_name, customer_name),
    ).fetchone()
    return row is not None


def _existing_operation(conn: Any, idempotency_key: str | None) -> dict[str, Any] | None:
    if not idempotency_key:
        return None
    row = conn.execute(
        "SELECT response_json FROM chat_operations WHERE idempotency_key=?",
        (idempotency_key,),
    ).fetchone()
    return json.loads(row["response_json"]) if row else None


def _save_operation(
    conn: Any, idempotency_key: str | None, response: dict[str, Any]
) -> None:
    if idempotency_key:
        conn.execute(
            "INSERT INTO chat_operations (idempotency_key, response_json) VALUES (?, ?)",
            (idempotency_key, json.dumps(response, ensure_ascii=False)),
        )


def log_sale(
    item: str,
    quantity: str | None,
    amount: float,
    confirmed: bool = False,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Insert a sale record, requiring confirmation for amounts above ₹1,000."""
    if amount is None or not math.isfinite(amount) or amount <= 0:
        return {"status": "error", "message": "Sale amount must be greater than zero."}
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        previous = _existing_operation(conn, idempotency_key)
        if previous is not None:
            return previous
        if amount > 1000 and not confirmed:
            return {
                "status": "confirmation_required",
                "item": item,
                "quantity": quantity,
                "amount": amount,
                "message": f"Ask the user to confirm a ₹{amount:.0f} sale of {item} before saving.",
            }
        cur = conn.execute(
            "INSERT INTO sales (item, quantity, amount) VALUES (?, ?, ?)",
            (item, quantity, amount),
        )
        result = {
            "status": "ok",
            "sale_id": cur.lastrowid,
            "item": item,
            "quantity": quantity,
            "amount": amount,
            "message": f"Sale logged: {item} — ₹{amount}",
        }
        _save_operation(conn, idempotency_key, result)
    return result


def log_credit(
    customer_name: str,
    amount: float | None,
    transaction_type: str,
    note: str | None = None,
    confirmed: bool = False,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Record credit or repayment; high amounts require explicit confirmation."""
    if amount is None:
        return {"status": "error", "message": "Amount is required; ask the user instead of guessing."}
    if not math.isfinite(amount) or amount <= 0:
        return {"status": "error", "message": "Amount must be greater than zero."}
    if transaction_type not in ("given", "repaid"):
        return {"status": "error", "message": "transaction_type must be 'given' or 'repaid'."}

    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        previous = _existing_operation(conn, idempotency_key)
        if previous is not None:
            return previous
        resolved_name, error = _resolve_customer(conn, customer_name)
        if error:
            return error
        assert resolved_name is not None
        if amount > 1000 and not confirmed:
            return {
                "status": "confirmation_required",
                "customer_name": resolved_name,
                "amount": amount,
                "transaction_type": transaction_type,
                "message": f"Ask the user to confirm ₹{amount:.0f} for {resolved_name} before saving.",
            }

        old_balance = _balance(conn, resolved_name)
        limit = _balance_limit(conn, resolved_name)
        _ensure_customer(conn, resolved_name)
        cur = conn.execute(
            """INSERT INTO credit_transactions
               (customer_name, amount, transaction_type, note)
               VALUES (?, ?, ?, ?)""",
            (resolved_name, amount, transaction_type, note),
        )
        new_balance = _balance(conn, resolved_name)
        crossed_limit = transaction_type == "given" and old_balance <= limit < new_balance
        action = "diya" if transaction_type == "given" else "wapas liya"
        result = {
            "status": "ok",
            "transaction_id": cur.lastrowid,
            "customer_name": resolved_name,
            "amount": amount,
            "transaction_type": transaction_type,
            "balance": new_balance,
            "balance_limit": limit,
            "limit_warning": crossed_limit,
            "message": (
                f"₹{amount:.0f} {action} — {resolved_name}. "
                f"{resolved_name} ji ka kul baaki ₹{new_balance:.0f}."
                + (f" Warning: balance limit ₹{limit:.0f} cross ho gayi." if crossed_limit else "")
            ),
        }
        _save_operation(conn, idempotency_key, result)
    return result


def get_customer_balance(customer_name: str) -> dict[str, Any]:
    """Return one customer's net balance and limit, or possible name matches."""
    with get_conn() as conn:
        conn.execute("BEGIN")
        resolved_name, error = _resolve_customer(conn, customer_name)
        if error:
            return error
        assert resolved_name is not None
        if not _customer_exists(conn, resolved_name):
            return {
                "status": "not_found",
                "customer_name": customer_name.strip(),
                "message": f"No customer record found for {customer_name.strip()}.",
            }
        balance = _balance(conn, resolved_name)
        limit = _balance_limit(conn, resolved_name)
    return {
        "status": "ok",
        "customer_name": resolved_name,
        "balance": balance,
        "balance_limit": limit,
        "message": f"{resolved_name} ji ka kul baaki ₹{balance:.0f}.",
    }


def get_daily_credit_totals() -> dict[str, float]:
    today = date.today().isoformat()
    with get_conn() as conn:
        row = conn.execute(
            """SELECT
                   COALESCE(SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END), 0)
                       AS credit_given_today,
                   COALESCE(SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END), 0)
                       AS payments_received_today
               FROM credit_transactions WHERE DATE(created_at)=?""",
            (today,),
        ).fetchone()
    return {
        "credit_given_today": float(row["credit_given_today"]),
        "payments_received_today": float(row["payments_received_today"]),
    }


def _total_positive_balances(conn: Any) -> float:
    row = conn.execute(
        """SELECT COALESCE(SUM(CASE WHEN balance > 0 THEN balance ELSE 0 END), 0)
                    AS total_outstanding
           FROM (
               SELECT LOWER(customer_name) AS customer_key,
                      SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END)
                    - SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END) AS balance
               FROM credit_transactions
               GROUP BY LOWER(customer_name)
           )"""
    ).fetchone()
    return float(row["total_outstanding"])


def get_total_outstanding() -> dict[str, Any]:
    """Sum positive outstanding balances calculated customer by customer."""
    with get_conn() as conn:
        conn.execute("BEGIN")
        total = _total_positive_balances(conn)
    return {
        "status": "ok",
        "total_outstanding": total,
        "message": f"Total customer udhaar baaki ₹{total:.0f}.",
    }


def get_top_customer_debt() -> dict[str, Any]:
    """Return the customer with the largest positive outstanding balance."""
    with get_conn() as conn:
        row = conn.execute(
            """SELECT MIN(customer_name) AS customer_name,
                      SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END)
                    - SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END) AS balance
               FROM credit_transactions
               GROUP BY LOWER(customer_name)
               HAVING balance > 0
               ORDER BY balance DESC, customer_name COLLATE NOCASE
               LIMIT 1"""
        ).fetchone()
    if row is None:
        return {
            "status": "ok",
            "customer_name": None,
            "balance": 0.0,
            "message": "No customer currently has a positive outstanding balance.",
        }
    return {
        "status": "ok",
        "customer_name": row["customer_name"],
        "balance": float(row["balance"]),
        "message": f"{row['customer_name']} has the largest outstanding balance.",
    }


def get_today_payment_customer_count() -> dict[str, Any]:
    """Count distinct customers with a repayment recorded today."""
    today = date.today().isoformat()
    with get_conn() as conn:
        count = conn.execute(
            """SELECT COUNT(DISTINCT LOWER(TRIM(customer_name))) AS customer_count
               FROM credit_transactions
               WHERE transaction_type='repaid' AND DATE(created_at)=?""",
            (today,),
        ).fetchone()["customer_count"]
    return {
        "status": "ok",
        "date": today,
        "customer_count": int(count),
        "message": f"{int(count)} customers made a payment today.",
    }


def get_period_summary(period: str) -> dict[str, Any]:
    """Return sales and credit flows for this month or the previous calendar week."""
    today = date.today()
    if period == "this_month":
        start = today.replace(day=1)
        end = today + timedelta(days=1)
        label = "this month"
    elif period == "last_week":
        this_week_start = today - timedelta(days=today.weekday())
        start = this_week_start - timedelta(days=7)
        end = this_week_start
        label = "last week"
    else:
        return {"status": "error", "message": "Unsupported report period."}

    start_text = start.isoformat()
    end_text = end.isoformat()
    with get_conn() as conn:
        conn.execute("BEGIN")
        sales = conn.execute(
            """SELECT COUNT(*) AS sale_count, COALESCE(SUM(amount), 0) AS total_sales
               FROM sales WHERE DATE(created_at)>=? AND DATE(created_at)<?""",
            (start_text, end_text),
        ).fetchone()
        credit = conn.execute(
            """SELECT
                   COALESCE(SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END), 0)
                       AS credit_given,
                   COALESCE(SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END), 0)
                       AS payments_received
               FROM credit_transactions
               WHERE DATE(created_at)>=? AND DATE(created_at)<?""",
            (start_text, end_text),
        ).fetchone()
        current_outstanding = _total_positive_balances(conn)

    return {
        "status": "ok",
        "period": period,
        "period_label": label,
        "start_date": start_text,
        "end_date_exclusive": end_text,
        "sale_count": int(sales["sale_count"]),
        "total_sales": float(sales["total_sales"]),
        "credit_given": float(credit["credit_given"]),
        "payments_received": float(credit["payments_received"]),
        "current_total_outstanding": current_outstanding,
        "message": (
            f"For {label}: {sales['sale_count']} sales totalling ₹{sales['total_sales']:.0f}; "
            f"credit given ₹{credit['credit_given']:.0f}; "
            f"payments received ₹{credit['payments_received']:.0f}. "
            f"Current outstanding udhaar is ₹{current_outstanding:.0f}. "
            "Credit and payments are reported separately and are not counted as sales."
        ),
    }


def get_daily_summary() -> dict[str, Any]:
    """Return today's sales and credit flows plus all-time outstanding credit."""
    today = date.today().isoformat()
    with get_conn() as conn:
        conn.execute("BEGIN")
        sales_row = conn.execute(
            """SELECT COUNT(*) AS sale_count, COALESCE(SUM(amount), 0) AS total_sales
               FROM sales WHERE DATE(created_at)=?""",
            (today,),
        ).fetchone()
        total_outstanding = _total_positive_balances(conn)
        credit_row = conn.execute(
            """SELECT
                   COALESCE(SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END), 0)
                       AS credit_given_today,
                   COALESCE(SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END), 0)
                       AS payments_received_today
               FROM credit_transactions WHERE DATE(created_at)=?""",
            (today,),
        ).fetchone()
    credit_given_today = float(credit_row["credit_given_today"])
    payments_received_today = float(credit_row["payments_received_today"])
    return {
        "status": "ok",
        "date": today,
        "sale_count": sales_row["sale_count"],
        "total_sales": float(sales_row["total_sales"]),
        "total_outstanding": total_outstanding,
        "credit_given_today": credit_given_today,
        "payments_received_today": payments_received_today,
        "message": (
            f"Aaj {sales_row['sale_count']} sale(s), ₹{sales_row['total_sales']:.0f} ki bikri. "
            f"Udhaar diya ₹{credit_given_today:.0f}, "
            f"payment mila ₹{payments_received_today:.0f}. "
            f"Total udhaar baaki ₹{total_outstanding:.0f}."
        ),
    }


def get_summary_direct() -> dict[str, Any]:
    return get_daily_summary()


def get_all_credit_balances() -> list[dict[str, Any]]:
    """Return non-zero customer balances in descending order."""
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT customer_name,
                      SUM(CASE WHEN transaction_type='given' THEN amount ELSE 0 END)
                    - SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END) AS balance
               FROM credit_transactions
               GROUP BY LOWER(customer_name)
               HAVING balance != 0
               ORDER BY balance DESC"""
        ).fetchall()
    return [{"customer_name": row["customer_name"], "balance": row["balance"]} for row in rows]


def get_all_customers() -> list[dict[str, Any]]:
    """Return seeded and transacted customers, including zero balances."""
    with get_conn() as conn:
        conn.execute("BEGIN")
        rows = conn.execute(
            """SELECT c.name AS customer_name,
                      COALESCE(SUM(CASE WHEN t.transaction_type='given' THEN t.amount ELSE 0 END), 0)
                    - COALESCE(SUM(CASE WHEN t.transaction_type='repaid' THEN t.amount ELSE 0 END), 0)
                        AS balance
               FROM customers c
               LEFT JOIN credit_transactions t
                 ON LOWER(t.customer_name)=LOWER(c.name)
               GROUP BY LOWER(c.name)
               ORDER BY c.name COLLATE NOCASE"""
        ).fetchall()
        return [
            {
                "customer_name": row["customer_name"],
                "balance": float(row["balance"]),
                "balance_limit": _balance_limit(conn, row["customer_name"]),
            }
            for row in rows
        ]


def get_last_transactions(limit: int = 5) -> list[dict[str, Any]]:
    """Return recent sales and credit transactions together."""
    safe_limit = max(1, min(int(limit), 50))
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT * FROM (
                   SELECT id, 'sale' AS type, NULL AS customer_name, item, quantity,
                          amount, NULL AS transaction_type, created_at, NULL AS note
                   FROM sales
                   UNION ALL
                   SELECT id,
                          CASE transaction_type WHEN 'given' THEN 'credit_given'
                                               ELSE 'payment_received' END AS type,
                          customer_name, NULL AS item, NULL AS quantity, amount,
                          transaction_type, created_at, note
                   FROM credit_transactions
               )
               ORDER BY created_at DESC, id DESC
               LIMIT ?""",
            (safe_limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def get_customer_history(customer_name: str, limit: int = 100) -> dict[str, Any]:
    safe_limit = max(1, min(int(limit), 500))
    with get_conn() as conn:
        conn.execute("BEGIN")
        resolved_name, error = _resolve_customer(conn, customer_name)
        if error:
            return error
        assert resolved_name is not None
        if not _customer_exists(conn, resolved_name):
            return {
                "status": "not_found",
                "customer_name": customer_name.strip(),
                "message": f"No customer record found for {customer_name.strip()}.",
            }
        rows = conn.execute(
            """SELECT id, customer_name,
                      CASE transaction_type WHEN 'given' THEN 'credit_given'
                                           ELSE 'payment_received' END AS type,
                      amount, transaction_type, note, created_at
               FROM credit_transactions
               WHERE LOWER(customer_name)=LOWER(?)
               ORDER BY created_at DESC, id DESC LIMIT ?""",
            (resolved_name, safe_limit),
        ).fetchall()
        balance = _balance(conn, resolved_name)
        balance_limit = _balance_limit(conn, resolved_name)
    return {
        "status": "ok",
        "customer_name": resolved_name,
        "balance": balance,
        "balance_limit": balance_limit,
        "transactions": [dict(row) for row in rows],
    }


def undo_last_credit(
    transaction_id: int | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Preview the latest credit entry, or delete it after explicit confirmation."""
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        previous = _existing_operation(conn, idempotency_key)
        if previous is not None:
            return previous
        row = conn.execute(
            """SELECT id, customer_name, amount, transaction_type
               FROM credit_transactions WHERE id = ?
               ORDER BY id DESC LIMIT 1""",
            (transaction_id,),
        ).fetchone() if transaction_id is not None else conn.execute(
            """SELECT id, customer_name, amount, transaction_type
               FROM credit_transactions ORDER BY id DESC LIMIT 1"""
        ).fetchone()
        if row is None:
            return {
                "status": "error",
                "message": "That credit entry no longer exists; nothing was removed.",
            } if transaction_id is not None else {
                "status": "error",
                "message": "There is no credit transaction to undo.",
            }
        if transaction_id is None:
            return {
                "status": "confirmation_required",
                "transaction_id": int(row["id"]),
                "customer_name": row["customer_name"],
                "amount": float(row["amount"]),
                "transaction_type": row["transaction_type"],
                "idempotency_key": idempotency_key,
                "message": (
                    f"Confirm removing the latest ₹{row['amount']:.0f} "
                    f"{row['transaction_type']} entry for {row['customer_name']}."
                ),
            }
        conn.execute("DELETE FROM credit_transactions WHERE id=?", (row["id"],))
        balance = _balance(conn, row["customer_name"])
        result = {
            "status": "ok",
            "customer_name": row["customer_name"],
            "undone_amount": float(row["amount"]),
            "undone_type": row["transaction_type"],
            "balance": balance,
            "message": f"Last entry removed. {row['customer_name']} ji ka kul baaki ₹{balance:.0f}.",
        }
        _save_operation(conn, idempotency_key, result)
    return result


def set_customer_balance_limit(customer_name: str, balance_limit: float) -> dict[str, Any]:
    if (
        balance_limit is None
        or not math.isfinite(balance_limit)
        or balance_limit <= 0
    ):
        return {"status": "error", "message": "Balance limit must be greater than zero."}
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        resolved_name, error = _resolve_customer(conn, customer_name)
        if error:
            return error
        assert resolved_name is not None
        if not _customer_exists(conn, resolved_name):
            return {
                "status": "not_found",
                "customer_name": customer_name.strip(),
                "message": f"No customer record found for {customer_name.strip()}.",
            }
        _ensure_customer(conn, resolved_name)
        conn.execute(
            """INSERT INTO customer_limits (customer_name, balance_limit) VALUES (?, ?)
               ON CONFLICT(customer_name) DO UPDATE SET balance_limit=excluded.balance_limit""",
            (resolved_name, balance_limit),
        )
        balance = _balance(conn, resolved_name)
    return {
        "status": "ok",
        "customer_name": resolved_name,
        "balance_limit": balance_limit,
        "balance": balance,
        "message": f"{resolved_name} ka balance limit ₹{balance_limit:.0f} set ho gaya.",
    }
