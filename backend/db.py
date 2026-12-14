"""SQLite database setup and connection helpers for Dukaan Saathi."""

from contextlib import contextmanager
import json
import sqlite3
from pathlib import Path
from typing import Any, Iterator

DB_PATH = Path(__file__).parent / "dukaan.db"


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=15000")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create ledger tables and migrate names from existing transaction data."""
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sales (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                item        TEXT    NOT NULL,
                quantity    TEXT,
                amount      REAL    NOT NULL,
                created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
            );

            CREATE TABLE IF NOT EXISTS credit_transactions (
                id                INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name     TEXT    NOT NULL,
                amount            REAL    NOT NULL,
                transaction_type  TEXT    NOT NULL CHECK(transaction_type IN ('given', 'repaid')),
                note              TEXT,
                created_at        TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
            );

            CREATE TABLE IF NOT EXISTS customers (
                name        TEXT PRIMARY KEY COLLATE NOCASE,
                created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            );

            CREATE TABLE IF NOT EXISTS customer_limits (
                customer_name TEXT PRIMARY KEY COLLATE NOCASE,
                balance_limit REAL NOT NULL CHECK(balance_limit > 0),
                FOREIGN KEY(customer_name) REFERENCES customers(name) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS pending_credit_confirmations (
                session_id       TEXT PRIMARY KEY,
                customer_name    TEXT NOT NULL,
                amount           REAL NOT NULL CHECK(amount > 1000),
                transaction_type TEXT NOT NULL CHECK(transaction_type IN ('given', 'repaid')),
                note             TEXT,
                idempotency_key  TEXT
            );

            CREATE TABLE IF NOT EXISTS pending_sale_confirmations (
                session_id TEXT PRIMARY KEY,
                item       TEXT NOT NULL,
                quantity   TEXT,
                amount     REAL NOT NULL CHECK(amount > 1000),
                idempotency_key TEXT
            );

            CREATE TABLE IF NOT EXISTS pending_undo_confirmations (
                session_id TEXT PRIMARY KEY,
                transaction_id INTEGER NOT NULL,
                customer_name TEXT NOT NULL,
                amount REAL NOT NULL,
                transaction_type TEXT NOT NULL,
                idempotency_key TEXT
            );

            CREATE TABLE IF NOT EXISTS chat_operations (
                idempotency_key TEXT PRIMARY KEY,
                response_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chat_responses (
                request_id TEXT PRIMARY KEY,
                response_json TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_credit_customer_date
                ON credit_transactions(customer_name, created_at);
            """
        )
        pending_columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(pending_credit_confirmations)"
            ).fetchall()
        }
        if "idempotency_key" not in pending_columns:
            conn.execute(
                "ALTER TABLE pending_credit_confirmations ADD COLUMN idempotency_key TEXT"
            )
        sale_columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(pending_sale_confirmations)"
            ).fetchall()
        }
        if "idempotency_key" not in sale_columns:
            conn.execute(
                "ALTER TABLE pending_sale_confirmations ADD COLUMN idempotency_key TEXT"
            )
        undo_columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(pending_undo_confirmations)"
            ).fetchall()
        }
        if "idempotency_key" not in undo_columns:
            conn.execute(
                "ALTER TABLE pending_undo_confirmations ADD COLUMN idempotency_key TEXT"
            )
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            """INSERT OR IGNORE INTO customers (name)
               SELECT DISTINCT customer_name FROM credit_transactions"""
        )


def save_pending_confirmation(session_id: str, transaction: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO pending_credit_confirmations
                   (session_id, customer_name, amount, transaction_type, note, idempotency_key)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(session_id) DO UPDATE SET
                   customer_name=excluded.customer_name,
                   amount=excluded.amount,
                   transaction_type=excluded.transaction_type,
                   note=excluded.note,
                   idempotency_key=excluded.idempotency_key""",
            (
                session_id,
                transaction["customer_name"],
                transaction["amount"],
                transaction["transaction_type"],
                transaction.get("note"),
                transaction.get("idempotency_key"),
            ),
        )


def get_pending_confirmation(session_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            """SELECT customer_name, amount, transaction_type, note, idempotency_key
               FROM pending_credit_confirmations WHERE session_id=?""",
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def clear_pending_confirmation(session_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "DELETE FROM pending_credit_confirmations WHERE session_id=?",
            (session_id,),
        )


def save_pending_sale_confirmation(session_id: str, sale: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO pending_sale_confirmations
                   (session_id, item, quantity, amount, idempotency_key)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(session_id) DO UPDATE SET
                   item=excluded.item, quantity=excluded.quantity, amount=excluded.amount,
                   idempotency_key=excluded.idempotency_key""",
            (
                session_id,
                sale["item"],
                sale.get("quantity"),
                sale["amount"],
                sale.get("idempotency_key"),
            ),
        )


def get_pending_sale_confirmation(session_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            """SELECT item, quantity, amount, idempotency_key FROM pending_sale_confirmations
               WHERE session_id=?""",
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def clear_pending_sale_confirmation(session_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "DELETE FROM pending_sale_confirmations WHERE session_id=?",
            (session_id,),
        )


def save_pending_undo_confirmation(session_id: str, transaction: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO pending_undo_confirmations
                   (session_id, transaction_id, customer_name, amount, transaction_type,
                    idempotency_key)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(session_id) DO UPDATE SET
                   transaction_id=excluded.transaction_id,
                   customer_name=excluded.customer_name,
                   amount=excluded.amount,
                   transaction_type=excluded.transaction_type,
                   idempotency_key=excluded.idempotency_key""",
            (
                session_id,
                transaction["transaction_id"],
                transaction["customer_name"],
                transaction["amount"],
                transaction["transaction_type"],
                transaction.get("idempotency_key"),
            ),
        )


def get_pending_undo_confirmation(session_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            """SELECT transaction_id, customer_name, amount, transaction_type,
                      idempotency_key
               FROM pending_undo_confirmations WHERE session_id=?""",
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def clear_pending_undo_confirmation(session_id: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "DELETE FROM pending_undo_confirmations WHERE session_id=?",
            (session_id,),
        )


def get_chat_response(request_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT response_json FROM chat_responses WHERE request_id=?",
            (request_id,),
        ).fetchone()
    return json.loads(row["response_json"]) if row else None


def save_chat_response(request_id: str, response: dict[str, Any]) -> None:
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO chat_responses (request_id, response_json) VALUES (?, ?)
               ON CONFLICT(request_id) DO NOTHING""",
            (request_id, json.dumps(response, ensure_ascii=False)),
        )
