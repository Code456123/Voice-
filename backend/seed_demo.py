"""Seed the local ledger with repeatable sample customers and transactions."""

from db import get_conn, init_db


DEMO_CREDIT_ENTRIES = (
    ("Sharma ji", 500.0, "given", "demo-seed:sharma-credit"),
    ("Sharma ji", 150.0, "repaid", "demo-seed:sharma-payment"),
    ("Patil bhau", 300.0, "given", "demo-seed:patil-credit"),
    ("Khan chacha", 800.0, "given", "demo-seed:khan-credit"),
)
def seed_demo() -> None:
    init_db()
    with get_conn() as conn:
        for customer_name in ("Sharma ji", "Patil bhau", "Khan chacha"):
            conn.execute("INSERT OR IGNORE INTO customers (name) VALUES (?)", (customer_name,))
        for customer_name, amount, transaction_type, note in DEMO_CREDIT_ENTRIES:
            conn.execute(
                """INSERT INTO credit_transactions
                       (customer_name, amount, transaction_type, note)
                   SELECT ?, ?, ?, ?
                   WHERE NOT EXISTS (
                       SELECT 1 FROM credit_transactions WHERE note=?
                   )""",
                   (customer_name, amount, transaction_type, note, note),
            )


if __name__ == "__main__":
    seed_demo()
    print("Demo customers and transactions are ready.")
