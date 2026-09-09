"""
tools.py — Implementations of the four LLM tool functions for Dukaan Saathi.
Each function talks directly to SQLite and returns a plain dict that gets
serialised back to the LLM as a tool result.
"""

from datetime import date, datetime
from typing import Any

from db import get_conn


CUSTOMER_NAME_ALIASES = {
    "रमेश": "Ramesh",
    "साक्षी": "Sakshi",
    "प्रशांत": "Prashant",
    "निश": "Nish",
}


# ──────────────────────────────────────────────
# Tool 1: Log a sale
# ──────────────────────────────────────────────

def log_sale(item: str, quantity: str | None, amount: float) -> dict[str, Any]:
    """
    Insert one sale record.
    Returns confirmation dict with the assigned id.
    """
    with get_conn() as conn:
        cur = conn.execute(
            "INSERT INTO sales (item, quantity, amount) VALUES (?, ?, ?)",
            (item, quantity, amount),
        )
        sale_id = cur.lastrowid
    return {
        "status": "ok",
        "sale_id": sale_id,
        "item": item,
        "quantity": quantity,
        "amount": amount,
        "message": f"Sale logged: {item} — ₹{amount}",
    }


# ──────────────────────────────────────────────
# Tool 2: Log a credit transaction
# ──────────────────────────────────────────────

def log_credit(
    customer_name: str,
    amount: float,
    transaction_type: str,  # "given" | "repaid"
    note: str | None = None,
) -> dict[str, Any]:
    """
    Insert one credit transaction.
    transaction_type must be 'given' (customer owes more) or 'repaid'.
    """
    if transaction_type not in ("given", "repaid"):
        return {"status": "error", "message": "transaction_type must be 'given' or 'repaid'"}

    with get_conn() as conn:
        cur = conn.execute(
            """INSERT INTO credit_transactions
               (customer_name, amount, transaction_type, note)
               VALUES (?, ?, ?, ?)""",
            (customer_name, amount, transaction_type, note),
        )
        txn_id = cur.lastrowid

    action = "diya" if transaction_type == "given" else "wapas liya"
    return {
        "status": "ok",
        "transaction_id": txn_id,
        "customer_name": customer_name,
        "amount": amount,
        "transaction_type": transaction_type,
        "message": f"₹{amount} {action} — {customer_name}",
    }


# ──────────────────────────────────────────────
# Tool 3: Get balance for a single customer
# ──────────────────────────────────────────────

def get_customer_balance(customer_name: str) -> dict[str, Any]:
    """
    Returns net balance for the customer (given − repaid).
    Positive balance means customer still owes money.
    """
    lookup_name = CUSTOMER_NAME_ALIASES.get(customer_name.strip(), customer_name.strip())

    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN transaction_type='given'   THEN amount ELSE 0 END), 0) AS total_given,
                COALESCE(SUM(CASE WHEN transaction_type='repaid'  THEN amount ELSE 0 END), 0) AS total_repaid
            FROM credit_transactions
            WHERE LOWER(customer_name) = LOWER(?)
            """,
            (lookup_name,),
        ).fetchone()

    total_given = row["total_given"]
    total_repaid = row["total_repaid"]
    balance = total_given - total_repaid

    return {
        "status": "ok",
        "customer_name": customer_name,
        "total_given": total_given,
        "total_repaid": total_repaid,
        "balance": balance,
        "message": (
            f"{customer_name} ka ₹{balance:.0f} baaki hai."
            if balance > 0
            else f"{customer_name} ka koi baaki nahi hai."
        ),
    }


# ──────────────────────────────────────────────
# Tool 4: Daily summary
# ──────────────────────────────────────────────

def get_daily_summary() -> dict[str, Any]:
    """
    Returns today's total sales + count, and total outstanding credit
    across all customers.
    """
    today = date.today().isoformat()  # e.g. "2025-01-15"

    with get_conn() as conn:
        sales_row = conn.execute(
            """
            SELECT
                COUNT(*)    AS sale_count,
                COALESCE(SUM(amount), 0) AS total_sales
            FROM sales
            WHERE DATE(created_at) = ?
            """,
            (today,),
        ).fetchone()

        outstanding_row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN transaction_type='given'  THEN amount ELSE 0 END), 0)
              - COALESCE(SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END), 0)
                AS total_outstanding
            FROM credit_transactions
            """,
        ).fetchone()

    return {
        "status": "ok",
        "date": today,
        "sale_count": sales_row["sale_count"],
        "total_sales": sales_row["total_sales"],
        "total_outstanding": outstanding_row["total_outstanding"],
        "message": (
            f"Aaj {sales_row['sale_count']} sale(s) hue, "
            f"kul ₹{sales_row['total_sales']:.0f}. "
            f"Total udhaar baaki: ₹{outstanding_row['total_outstanding']:.0f}."
        ),
    }


# ──────────────────────────────────────────────
# Helpers used by /api/summary and /api/credit endpoints directly
# ──────────────────────────────────────────────

def get_summary_direct() -> dict[str, Any]:
    return get_daily_summary()


def get_all_credit_balances() -> list[dict[str, Any]]:
    """Returns all customers with non-zero balance, sorted descending."""
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT
                customer_name,
                SUM(CASE WHEN transaction_type='given'  THEN amount ELSE 0 END)
              - SUM(CASE WHEN transaction_type='repaid' THEN amount ELSE 0 END)
                AS balance
            FROM credit_transactions
            GROUP BY LOWER(customer_name)
            HAVING balance != 0
            ORDER BY balance DESC
            """
        ).fetchall()
    return [{"customer_name": r["customer_name"], "balance": r["balance"]} for r in rows]
