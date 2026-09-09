from contextlib import asynccontextmanager
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

from tools import (
    get_all_credit_balances as get_all_credit_balances_impl,
    get_customer_balance as get_customer_balance_impl,
    get_daily_summary as get_daily_summary_impl,
    log_credit as log_credit_impl,
    log_sale as log_sale_impl,
)


mcp = FastMCP(
    "dukaan-saathi-tools",
    streamable_http_path="/",
    transport_security=TransportSecuritySettings(
        allowed_hosts=[
            "localhost:8000",
            "127.0.0.1:8000",
            "synecdochical-overflatly-jaclyn.ngrok-free.dev",
            "synecdochical-overflatly-jaclyn.ngrok-free.dev:443",
        ]
    ),
)


@mcp.tool()
def log_sale(item: str, quantity: str | None, amount: float) -> str:
    """Log a sale when the shop owner mentions selling an item."""
    result = log_sale_impl(item=item, quantity=quantity, amount=amount)
    print(f"[MCP] log_sale success: {result}")
    return str(result["message"])


@mcp.tool()
def log_credit(
    customer_name: str,
    amount: float,
    transaction_type: str,
    note: str = "",
) -> str:
    """Log udhaar; transaction_type must be exactly 'given' or 'repaid'."""
    result = log_credit_impl(
        customer_name=customer_name,
        amount=amount,
        transaction_type=transaction_type,
        note=note or None,
    )
    print(f"[MCP] log_credit success: {result}")
    return str(result["message"])


@mcp.tool()
def get_customer_balance(customer_name: str) -> str:
    """Get the outstanding udhaar balance for a customer."""
    result = get_customer_balance_impl(customer_name=customer_name)
    print(f"[MCP] get_customer_balance success: {result}")
    return str(result["message"])


@mcp.tool()
def get_all_credit_balances() -> str:
    """List every customer with their outstanding udhaar balance."""
    result = get_all_credit_balances_impl()
    print(f"[MCP] get_all_credit_balances success: {result}")
    if not result:
        return "Kisi customer ka udhaar baaki nahi hai."
    return ", ".join(
        f"{entry['customer_name']} ka ₹{entry['balance']:.0f} baaki hai"
        for entry in result
    ) + "."


@mcp.tool()
def get_daily_summary() -> str:
    """Get today's sales total and outstanding credit summary."""
    result = get_daily_summary_impl()
    print(f"[MCP] get_daily_summary success: {result}")
    return str(result["message"])


mcp_app = mcp.streamable_http_app()


@asynccontextmanager
async def mcp_lifespan(_app: Any):
    async with mcp.session_manager.run():
        yield
