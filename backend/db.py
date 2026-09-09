"""
db.py — SQLite database setup and helper functions for Dukaan Saathi.
Auto-creates dukaan.db in the backend/ directory on first import.
"""

import sqlite3
from pathlib import Path
from datetime import date, datetime

DB_PATH = Path(__file__).parent / "dukaan.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create tables if they don't exist."""
    with get_conn() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS sales (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                item        TEXT    NOT NULL,
                quantity    TEXT,               -- stored as free text, e.g. "500 gram"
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
        """)
