"""
main.py — FastAPI backend for Dukaan Saathi.

Endpoints:
  POST /api/chat — LLM conversation with tool calling
  POST /api/tts  — text-to-speech audio
  GET  /api/summary
  GET  /api/credit
"""

import json
import asyncio
import logging
import os
import re
import sqlite3
import traceback
import uuid
from typing import Any, Literal

from dotenv import load_dotenv
load_dotenv()  # loads backend/.env → GROQ_API_KEY

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from groq import APIConnectionError, APIStatusError, AuthenticationError, Groq

from db import (
    clear_pending_confirmation,
    clear_pending_sale_confirmation,
    get_pending_confirmation,
    get_pending_sale_confirmation,
    get_pending_undo_confirmation,
    init_db,
    save_pending_confirmation,
    save_pending_sale_confirmation,
    save_pending_undo_confirmation,
    clear_pending_undo_confirmation,
    get_chat_response,
    save_chat_response,
)
from tools import (
    get_all_customers,
    log_sale,
    log_credit,
    get_customer_balance,
    get_customer_history,
    get_daily_summary,
    get_summary_direct,
    get_all_credit_balances,
    get_daily_credit_totals,
    get_total_outstanding,
    get_top_customer_debt,
    get_today_payment_customer_count,
    get_period_summary,
    get_last_transactions,
    set_customer_balance_limit,
    undo_last_credit,
)
from number_words import normalize_hindi_number_words
from voice_tts import SUPPORTED_VOICES, TTSProviderError, synthesize_speech

# ── App setup ─────────────────────────────────────────────────────────────────

app = FastAPI(title="Dukaan Saathi API")
logger = logging.getLogger(__name__)


@app.exception_handler(Exception)
async def handle_unexpected_exception(request: Request, exc: Exception) -> JSONResponse:
    frames = traceback.extract_tb(exc.__traceback__)
    location = " -> ".join(
        f"{os.path.basename(frame.filename)}:{frame.lineno}:{frame.name}"
        for frame in frames[-5:]
    ) or "unknown"
    logger.error(
        "Unhandled %s for %s %s at %s",
        type(exc).__name__,
        request.method,
        request.url.path,
        location,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
    )

# Create DB tables on startup
init_db()

# ── Groq client ───────────────────────────────────────────────────────────────

groq_api_key = os.environ.get("GROQ_API_KEY", "").strip()
GROQ_TIMEOUT_SECONDS = 30
groq_client = (
    Groq(api_key=groq_api_key, timeout=GROQ_TIMEOUT_SECONDS, max_retries=1)
    if groq_api_key
    else None
)

RESPONSE_LANGUAGE_NAMES = {
    "hi-IN": "Hindi and Hinglish",
    "mr-IN": "Marathi",
    "en-IN": "Indian English",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "bn-IN": "Bengali",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
}

MODEL = "openai/gpt-oss-120b"

SYSTEM_PROMPT = """
You are Dukaan Saathi — a friendly, reliable shop assistant for a small Indian kirana store.
You help with sales, udhaar (credit), payments, customer balances, and business summaries.

Intent and tool use:
- Treat each message as a ledger action, a business-data query, normal conversation/business advice, or unclear/unrelated.
- Use a write tool only when the owner clearly asks to record, receive, undo, or change a ledger entry. A question about totals or history is never permission to write.
- Use read tools for business facts. Do not invent balances, customers, sales, payments, dates, or totals.
- Greetings and small talk deserve a natural, brief reply. Give practical general shop suggestions when asked; do not call ledger tools or imply you inspected business data.
- For unrelated requests, politely explain that you focus on shop assistance and redirect. For unclear requests, ask one focused clarification.
- Use prior conversation to understand a clear follow-up such as "Aur Mohan ka?". Never carry an old amount or customer into a new write. Reuse a value only to answer the specific clarification question you just asked.

Personality & tone:
- Warm, natural, conversational — like a trusted helper standing right in the shop.
- Keep replies very short (1–2 sentences max unless a list is needed).
- Use the response language selected for this turn and conversation history for context.
- Avoid repeating the previous answer unless the owner asks again.
- If an action is ambiguous or missing required details, ask one short clarifying question before writing anything.
- After logging a sale or credit, confirm briefly: e.g. "Ho gaya! Sugar 500g — ₹40 note kar liya."
- After every successful tool call, continue the same turn and speak a short confirmation using the tool result; never end the turn silently after a tool result.
- For balance queries, give the number clearly: "Ramesh ka ₹200 baaki hai."

Tools you have:
1. log_sale — use when a sale is described
2. log_credit — use when udhaar is given or repaid
3. get_customer_balance — use when asked about a customer's outstanding balance
4. get_total_outstanding — sum customers' actual positive outstanding balances
5. get_top_customer_debt — identify the customer with the largest positive outstanding balance
6. get_all_credit_balances — list customers' actual balances
7. get_daily_summary — today's sales, credit, payments, and current outstanding balances
8. get_today_credit_totals — today's udhaar given and payments received
9. get_today_payment_customer_count — count distinct customers who paid today
10. get_period_summary — sales, credit, and payments for this month or the previous calendar week
11. undo_last_credit — prepare to undo the latest credit entry when explicitly requested
12. set_customer_balance_limit — update a customer's limit only when explicitly asked
13. get_last_transactions — list the latest five ledger transactions
14. get_customer_history — list one customer's transactions

Important:
- Always use tools to actually record/retrieve data — never make up or estimate data.
- Sales come only from sales records. Never count credit given or payments received as sales.
- Use get_total_outstanding for "total udhaar baaki"; do not add today's credit to that total.
- Use get_today_credit_totals for today's credit/payment flows; use get_daily_summary for the full daily hisaab.
- For month/week reports, clearly separate sales from credit and payments. "Last week" means the previous Monday-through-Sunday calendar week.
- For "aaj kitne customers ne payment ki", count distinct customers with actual repayment entries today.
- Never infer or invent an amount. If a transaction amount was not spoken or typed, ask for it before calling a write tool.
- If a customer lookup reports multiple candidates, ask the owner to choose one and do not write until resolved.
- Credit entries above ₹1,000 require explicit user confirmation. Ask for a clear yes/no and do not claim it was saved before confirmation.
- Undoing a ledger entry is destructive: state the customer, amount, and entry type, then wait for a clear yes before deleting it.
- If a tool reports an error or asks for confirmation, explain that accurately and do not imply the action succeeded.
- After logging credit, state the returned new total balance and any balance-limit warning.
- For factual business questions in Hindi, Hinglish, or English, call the most specific matching read tool and answer only from its results.
- For a customer's balance/history, use that customer's name from the current request or a clear contextual follow-up. If multiple customers match, ask which one.
- If the user asks a name without a clear context, first clarify the customer's name; do not guess.
""".strip()

# ── Tool schemas (passed to Groq) ─────────────────────────────────────────────

TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "log_sale",
            "description": "Log a product sale. Call this when the owner describes selling something.",
            "parameters": {
                "type": "object",
                "properties": {
                    "item": {
                        "type": "string",
                        "description": "Name of the item sold (e.g. 'sugar', 'chai patti').",
                    },
                    "quantity": {
                        "type": "string",
                        "description": "Quantity sold as a string (e.g. '500 gram', '2 kg', '1 dozen'). Optional.",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Sale amount in Indian Rupees.",
                    },
                },
                "required": ["item", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_credit",
            "description": (
                "Log a credit (udhaar) transaction — either giving credit to a customer "
                "or recording a repayment."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "customer_name": {
                        "type": "string",
                        "description": "Name of the customer.",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Amount in INR.",
                    },
                    "transaction_type": {
                        "type": "string",
                        "enum": ["given", "repaid"],
                        "description": (
                            "'given' = customer owes more (udhaar diya), "
                            "'repaid' = customer paid back (wapas diya)."
                        ),
                    },
                    "note": {
                        "type": "string",
                        "description": "Optional short note about this transaction.",
                    },
                },
                "required": ["customer_name", "amount", "transaction_type"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer_balance",
            "description": "Get the current outstanding balance for a specific customer.",
            "parameters": {
                "type": "object",
                "properties": {
                    "customer_name": {
                        "type": "string",
                        "description": "Name of the customer to look up.",
                    }
                },
                "required": ["customer_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_daily_summary",
            "description": (
                "Get today's sales summary: total sales amount, count, and total outstanding credit. "
                "Use when the owner asks for 'aaj ka summary', 'aaj ka hisaab', or similar."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_all_credit_balances",
            "description": "List every customer with their outstanding udhaar balance.",
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_total_outstanding",
            "description": "Sum actual positive customer balances when asked for total outstanding udhaar or credit still owed.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_top_customer_debt",
            "description": "Find which customer currently has the largest positive outstanding udhaar balance.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_today_credit_totals",
            "description": "Get today's total credit given and payments received.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_today_payment_customer_count",
            "description": "Count distinct customers with at least one payment/repayment recorded today.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_period_summary",
            "description": "Get sales, credit given, and payments received for this month or the previous Monday-to-Sunday calendar week. Keep the categories separate; credit is not sales.",
            "parameters": {
                "type": "object",
                "properties": {
                    "period": {
                        "type": "string",
                        "enum": ["this_month", "last_week"],
                    }
                },
                "required": ["period"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "undo_last_credit",
            "description": "Delete the most recent credit or repayment entry when the owner asks to undo it.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_customer_balance_limit",
            "description": "Set a customer's maximum udhaar balance limit; default is ₹2,000.",
            "parameters": {
                "type": "object",
                "properties": {
                    "customer_name": {"type": "string"},
                    "balance_limit": {"type": "number", "description": "New limit in INR."},
                },
                "required": ["customer_name", "balance_limit"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_last_transactions",
            "description": "Get the five most recent sales, credit entries, and repayments.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer_history",
            "description": "Get a customer's balance and credit/payment transaction history.",
            "parameters": {
                "type": "object",
                "properties": {"customer_name": {"type": "string"}},
                "required": ["customer_name"],
            },
        },
    },
]

# ── Tool dispatcher ────────────────────────────────────────────────────────────

TOOL_DISPATCH = {
    "log_sale": lambda args: log_sale(
        item=args.get("item", ""),
        quantity=args.get("quantity"),
        amount=args.get("amount"),
        idempotency_key=args.get("_idempotency_key"),
    ),
    "log_credit": lambda args: log_credit(
        customer_name=args["customer_name"],
        amount=args["amount"],
        transaction_type=args["transaction_type"],
        note=args.get("note"),
        idempotency_key=args.get("_idempotency_key"),
    ),
    "get_customer_balance": lambda args: get_customer_balance(
        customer_name=args["customer_name"]
    ),
    "get_all_credit_balances": lambda _args: get_all_credit_balances(),
    "get_total_outstanding": lambda _args: get_total_outstanding(),
    "get_top_customer_debt": lambda _args: get_top_customer_debt(),
    "get_daily_summary": lambda _args: get_daily_summary(),
    "get_today_credit_totals": lambda _args: get_daily_credit_totals(),
    "get_today_payment_customer_count": lambda _args: get_today_payment_customer_count(),
    "get_period_summary": lambda args: get_period_summary(args.get("period", "")),
    "undo_last_credit": lambda args: undo_last_credit(
        idempotency_key=args.get("_idempotency_key")
    ),
    "set_customer_balance_limit": lambda args: set_customer_balance_limit(
        customer_name=args.get("customer_name", ""),
        balance_limit=args.get("balance_limit"),
    ),
    "get_last_transactions": lambda _args: get_last_transactions(5),
    "get_customer_history": lambda args: get_customer_history(
        customer_name=args.get("customer_name", "")
    ),
}

# Map tool name → frontend action label so the UI knows when to refresh
TOOL_ACTION_MAP = {
    "log_sale": "sale_logged",
    "log_credit": "credit_logged",
    "get_customer_balance": "balance_checked",
    "get_daily_summary": "summary_fetched",
    "get_today_credit_totals": "summary_fetched",
    "get_total_outstanding": "summary_fetched",
    "get_top_customer_debt": "summary_fetched",
    "get_today_payment_customer_count": "summary_fetched",
    "get_period_summary": "summary_fetched",
    "undo_last_credit": "credit_logged",
    "set_customer_balance_limit": "credit_logged",
}

WRITE_TOOL_NAMES = {
    "log_credit",
    "log_sale",
    "undo_last_credit",
    "set_customer_balance_limit",
}
READ_TOOL_NAMES = set(TOOL_DISPATCH) - WRITE_TOOL_NAMES

# ── Request / Response models ─────────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=5000)

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=40)
    conversation_id: str = Field(default="default", max_length=128)
    request_id: str = Field(default_factory=lambda: str(uuid.uuid4()), max_length=128)
    response_language: str = Field(default="hi-IN", max_length=8)

class ChatResponse(BaseModel):
    reply: str
    action: str | None = None   # e.g. "sale_logged"


_SHOP_DATA_CUE = re.compile(
    r"\b(?:udhaar|udhar|credit|baaki|balance|outstanding|debt|debtor|owes|owed|"
    r"payment|paid|sale|sales|sell|sold|"
    r"bikri|becha|diya|diye|mila|wapas|customer|grahak|hisaab|hisab|summary|report|transaction|"
    r"history|entry|entries|business)\b",
    re.IGNORECASE,
)
_QUERY_CUE = re.compile(
    r"\b(?:kitna|kitni|kitne|total|baaki|balance|history|summary|report|"
    r"how much|how many|what is|what was|which|who|show|tell me|hisaab|hisab)\b",
    re.IGNORECASE,
)
_WRITE_VERB = re.compile(
    r"\b(?:add|record|log|save|give|gave|receive|received|repay|paid|sell|sold|"
    r"diya|diye|de do|de diya|de diye|likh|likho|jamaa|jama|wapas|"
    r"becha|bechi|bikri karo|hata|hatao|hata do|remove|delete|undo|"
    r"set|change|badal)\b",
    re.IGNORECASE,
)
_ACTION_COMMAND = re.compile(
    r"^(?:please\s+)?(?:add|record|log|save|give|sell|remove|delete|undo|set)\b"
    r"|\b(?:can|could)\s+you\b.{0,60}\b(?:add|record|log|save|give|remove|delete|undo|set)\b"
    r"|\b(?:de do|likh do|likh lo|hata do|hatao|kar do)\b",
    re.IGNORECASE,
)
_GREETING = re.compile(
    r"^(?:namaste|namaskar|hello|hi|hey|kaise ho|how are you|"
    r"thanks|thank you|shukriya|dhanyavaad|नमस्ते|नमस्कार|"
    r"வணக்கம்|నమస్కారం|নমস্কার|નમસ્તે|ನಮಸ್ಕಾರ|നമസ്കാരം)[!.?\s]*$",
    re.IGNORECASE,
)
_SHOP_ADVICE = re.compile(
    r"(?:kya karna chahiye|kya karu|kya karoon|salah|suggest(?:ion)?s?|"
    r"ideas?|business ke liye|shop ke liye|how can i (?:improve|grow)|"
    r"what should i do)",
    re.IGNORECASE,
)
_FOLLOW_UP = re.compile(
    r"^(?:aur\b|and\b|what about\b|how about\b|uska\b|iska\b|"
    r"un ka\b|their\b|that\b).{0,80}$",
    re.IGNORECASE,
)


def _is_explicit_write_request(message: str) -> bool:
    text = normalize_hindi_number_words(message).strip()
    lowered = text.casefold()
    if not _WRITE_VERB.search(text):
        return False
    action_command = bool(_ACTION_COMMAND.search(lowered))
    if ("?" in text or _QUERY_CUE.search(text)) and not action_command:
        return False
    if action_command:
        return True
    return bool(
        re.search(
            r"\b(?:gave|received|repaid|paid|diya|diye|de diya|de diye|"
            r"mila|mili|wapas|sold|becha|bechi)\b",
            lowered,
        )
        and _SHOP_DATA_CUE.search(text)
    )


def _last_user_message(req: ChatRequest) -> str:
    return next(
        (message.content for message in reversed(req.history) if message.role == "user"),
        "",
    )


def _last_assistant_asked_for_amount(req: ChatRequest) -> bool:
    last_assistant = next(
        (message.content.casefold() for message in reversed(req.history)
         if message.role == "assistant"),
        "",
    )
    return any(cue in last_assistant for cue in ("amount", "rakam", "kitni", "how much"))


def _last_assistant_asked_for_customer(req: ChatRequest) -> bool:
    last_assistant = next(
        (message.content.casefold() for message in reversed(req.history)
         if message.role == "assistant"),
        "",
    )
    return any(
        cue in last_assistant
        for cue in ("customer", "which one", "who", "kaun", "naam", "name")
    )


def _is_clarification_reply(req: ChatRequest) -> bool:
    previous_user = _last_user_message(req)
    if not previous_user or not (
        _last_assistant_asked_for_amount(req)
        or _last_assistant_asked_for_customer(req)
    ):
        return False
    return _is_explicit_write_request(previous_user) or (
        _credit_write_without_amount(previous_user)
        or _sale_write_without_amount(previous_user)
    )


def _classify_intent(req: ChatRequest) -> str:
    message = req.message.strip()
    if _GREETING.fullmatch(message) or _SHOP_ADVICE.search(message):
        return "conversation"
    if _is_explicit_write_request(message) or _is_clarification_reply(req):
        return "ledger_action"
    if _SHOP_DATA_CUE.search(message):
        return "business_query"
    if (
        _FOLLOW_UP.fullmatch(message)
        and _SHOP_DATA_CUE.search(_last_user_message(req))
    ):
        return "business_query"
    if (
        _last_assistant_asked_for_customer(req)
        and _SHOP_DATA_CUE.search(_last_user_message(req))
    ):
        return "business_query"
    return "unclear"


def _read_tools_for_request(req: ChatRequest) -> list[dict[str, Any]]:
    current = normalize_hindi_number_words(req.message).casefold()
    context = current
    if _FOLLOW_UP.fullmatch(req.message.strip()):
        context = f"{current} {_last_user_message(req).casefold()}"
    selected: set[str]

    asks_payment_customer_count = (
        any(term in context for term in ("customer", "customers", "grahak"))
        and any(term in context for term in ("payment", "paid", "repay"))
        and bool(_QUERY_CUE.search(context))
    )
    asks_month = any(term in context for term in ("this month", "is mahine", "iss mahine"))
    asks_last_week = any(term in context for term in ("last week", "pichhle hafte", "pichle hafte"))
    asks_top_debtor = any(
        term in context
        for term in (
            "sabse zyada",
            "most owed",
            "owes most",
            "owes the most",
            "highest balance",
            "highest outstanding",
            "most outstanding",
            "largest balance",
            "top debtor",
            "largest debt",
        )
    )
    asks_total_outstanding = bool(
        re.search(r"\b(?:total|overall|kul|sabhi)\b.{0,35}\b(?:udhaar|udhar|baaki|outstanding)\b", context)
        or re.search(r"\b(?:udhaar|udhar|baaki|outstanding)\b.{0,35}\b(?:total|kul)\b", context)
        or "total outstanding" in context
    )
    asks_customer_history = any(
        term in context for term in ("history", "entries", "entry", "purani entries", "transactions")
    )
    asks_customer_balance = any(
        term in context for term in ("balance", "baaki", "udhaar", "udhar")
    )
    asks_daily_credit = any(term in context for term in ("today", "aaj")) and any(
        term in context for term in ("udhaar", "udhar", "credit", "payment", "paid")
    )
    asks_daily_sales = any(term in context for term in ("today", "aaj")) and any(
        term in context for term in ("sale", "sales", "sell", "sold", "bikri", "revenue")
    )

    if asks_payment_customer_count:
        selected = {"get_today_payment_customer_count"}
    elif asks_month or asks_last_week:
        selected = {"get_period_summary"}
    elif asks_top_debtor:
        selected = {"get_top_customer_debt"}
    elif asks_total_outstanding:
        selected = {"get_total_outstanding"}
    elif asks_customer_history:
        selected = {"get_customer_history"}
    elif asks_daily_credit:
        selected = {"get_today_credit_totals"}
    elif (
        asks_daily_sales
        or (
            any(term in context for term in ("today", "aaj"))
            and "business" in context
        )
        or any(term in context for term in ("summary", "hisaab", "hisab"))
    ):
        selected = {"get_daily_summary"}
    elif asks_customer_balance:
        selected = {"get_customer_balance"}
    else:
        selected = READ_TOOL_NAMES
    return [tool for tool in TOOLS if tool["function"]["name"] in selected]


def _clear_pending_confirmations(conversation_id: str) -> None:
    clear_pending_confirmation(conversation_id)
    clear_pending_sale_confirmation(conversation_id)
    clear_pending_undo_confirmation(conversation_id)


def _format_tool_result(
    name: str, result: Any, response_language: str = "hi-IN"
) -> str:
    if name == "log_credit" and isinstance(result, dict) and result.get("status") == "confirmation_required":
        customer = result["customer_name"]
        amount = f"{result['amount']:,.0f}"
        kind = "payment" if result["transaction_type"] == "repaid" else "udhaar"
        translated_kind = {
            "hi-IN": kind,
            "en-IN": kind,
            "mr-IN": "परतफेडीची" if kind == "payment" else "उधार",
            "ta-IN": "கட்டண" if kind == "payment" else "கடன்",
            "te-IN": "చెల్లింపు" if kind == "payment" else "బాకీ",
            "bn-IN": "পেমেন্ট" if kind == "payment" else "ধার",
            "gu-IN": "ચુકવણી" if kind == "payment" else "ઉધાર",
            "kn-IN": "ಪಾವತಿ" if kind == "payment" else "ಸಾಲ",
            "ml-IN": "പേയ്മെന്റ്" if kind == "payment" else "കടം",
        }
        templates = {
            "hi-IN": f"{customer} ke liye ₹{amount} {translated_kind['hi-IN']} entry save karne se pehle confirm karein. Haan ya nahi?",
            "en-IN": f"Confirm adding the ₹{amount} {translated_kind['en-IN']} entry for {customer}. Should I save it?",
            "mr-IN": f"{customer} यांच्यासाठी ₹{amount} ची {translated_kind['mr-IN']} नोंद करण्यापूर्वी पुष्टी करा. करू का?",
            "ta-IN": f"{customer} கணக்கில் ₹{amount} {translated_kind['ta-IN']} சேர்க்க உறுதிப்படுத்தவும். சேர்க்கவா?",
            "te-IN": f"{customer} ఖాతాలో ₹{amount} {translated_kind['te-IN']} నమోదు చేయడానికి నిర్ధారించండి. నమోదు చేయాలా?",
            "bn-IN": f"{customer}-এর খাতায় ₹{amount} {translated_kind['bn-IN']} যোগ করার বিষয়টি নিশ্চিত করুন। যোগ করব?",
            "gu-IN": f"{customer}ના ખાતામાં ₹{amount} {translated_kind['gu-IN']} ઉમેરવાની પુષ્ટિ કરો. ઉમેરું?",
            "kn-IN": f"{customer} ಖಾತೆಗೆ ₹{amount} {translated_kind['kn-IN']} ಸೇರಿಸಲು ದೃಢೀಕರಿಸಿ. ಸೇರಿಸಲೇ?",
            "ml-IN": f"{customer}ന്റെ ഖാതയിൽ ₹{amount} {translated_kind['ml-IN']} ചേർക്കുന്നത് ഉറപ്പാക്കുക. ചേർക്കട്ടേ?",
        }
        return templates.get(response_language, templates["hi-IN"])
    if name == "log_sale" and isinstance(result, dict) and result.get("status") == "confirmation_required":
        amount = f"{result['amount']:,.0f}"
        item = result["item"]
        templates = {
            "hi-IN": f"{item} ki ₹{amount} ki sale save karne se pehle confirm karein. Haan ya nahi?",
            "en-IN": f"Confirm saving the ₹{amount} sale of {item}. Should I save it?",
            "mr-IN": f"{item} ची ₹{amount} ची विक्री नोंदवण्यापूर्वी पुष्टी करा. करू का?",
            "ta-IN": f"{item} விற்பனையை ₹{amount}க்கு பதிவு செய்ய உறுதிப்படுத்தவும். பதிவு செய்யவா?",
            "te-IN": f"{item} అమ్మకాన్ని ₹{amount}గా నమోదు చేయడానికి నిర్ధారించండి. నమోదు చేయాలా?",
            "bn-IN": f"{item}-এর ₹{amount} বিক্রি নথিভুক্ত করার বিষয়টি নিশ্চিত করুন। নথিভুক্ত করব?",
            "gu-IN": f"{item}નું ₹{amount}નું વેચાણ નોંધવાની પુષ્ટિ કરો. નોંધું?",
            "kn-IN": f"{item} ಮಾರಾಟವನ್ನು ₹{amount} ಎಂದು ದಾಖಲಿಸಲು ದೃಢೀಕರಿಸಿ. ದಾಖಲಿಸಲೇ?",
            "ml-IN": f"{item}-ന്റെ ₹{amount} വിൽപ്പന രേഖപ്പെടുത്താൻ ഉറപ്പാക്കുക. രേഖപ്പെടുത്തട്ടേ?",
        }
        return templates.get(response_language, templates["hi-IN"])
    if name == "undo_last_credit" and isinstance(result, dict) and result.get("status") == "confirmation_required":
        customer = result["customer_name"]
        amount = f"{result['amount']:,.0f}"
        templates = {
            "hi-IN": f"{customer} ki ₹{amount} wali aakhri entry hatane ki pushti karein. Hata doon?",
            "en-IN": f"Confirm removing {customer}'s latest ₹{amount} entry. Should I remove it?",
            "mr-IN": f"{customer} यांची ₹{amount} ची शेवटची नोंद काढण्याची पुष्टी करा. काढू का?",
            "ta-IN": f"{customer}-க்கான கடைசி ₹{amount} பதிவை நீக்க உறுதிப்படுத்தவும். நீக்கவா?",
            "te-IN": f"{customer}కు సంబంధించిన చివరి ₹{amount} నమోదును తొలగించడానికి నిర్ధారించండి. తొలగించాలా?",
            "bn-IN": f"{customer}-এর শেষ ₹{amount} এন্ট্রি মুছতে নিশ্চিত করুন। মুছব?",
            "gu-IN": f"{customer}ની છેલ્લી ₹{amount} એન્ટ્રી દૂર કરવાની પુષ્ટિ કરો. દૂર કરું?",
            "kn-IN": f"{customer} ಅವರ ಕೊನೆಯ ₹{amount} ಎಂಟ್ರಿ ತೆಗೆದುಹಾಕಲು ದೃಢೀಕರಿಸಿ. ತೆಗೆದುಹಾಕಲೇ?",
            "ml-IN": f"{customer}ന്റെ അവസാന ₹{amount} എൻട്രി നീക്കാൻ ഉറപ്പാക്കുക. നീക്കട്ടേ?",
        }
        return templates.get(response_language, templates["hi-IN"])
    if isinstance(result, dict) and result.get("status") == "not_found":
        customer = result.get("customer_name", "Customer")
        return (
            f"{customer} ka khata nahi mila. Kripya customer ka sahi naam check karein."
            if response_language != "en-IN"
            else f"I couldn't find a ledger record for {customer}. Please check the customer name."
        )
    if isinstance(result, dict) and result.get("status") == "clarification_required":
        candidates = ", ".join(result.get("candidates", []))
        prompts = {
            "hi-IN": f"Milte-julte naam hain: {candidates}. Kripya sahi customer chunein.",
            "en-IN": f"Several customers match: {candidates}. Please choose the exact customer.",
            "mr-IN": f"ही नावे जुळतात: {candidates}. कृपया योग्य ग्राहक निवडा.",
            "ta-IN": f"இந்தப் பெயர்கள் பொருந்துகின்றன: {candidates}. சரியான வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்.",
            "te-IN": f"ఈ పేర్లు సరిపోతున్నాయి: {candidates}. సరైన కస్టమర్‌ను ఎంచుకోండి.",
            "bn-IN": f"এই নামগুলো মিলে যাচ্ছে: {candidates}। সঠিক গ্রাহক বেছে নিন।",
            "gu-IN": f"આ નામો મેળ ખાય છે: {candidates}. યોગ્ય ગ્રાહક પસંદ કરો.",
            "kn-IN": f"ಈ ಹೆಸರುಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ: {candidates}. ಸರಿಯಾದ ಗ್ರಾಹಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
            "ml-IN": f"ഈ പേരുകൾ പൊരുത്തപ്പെടുന്നു: {candidates}. ശരിയായ ഉപഭോക്താവിനെ തിരഞ്ഞെടുക്കുക.",
        }
        return prompts.get(response_language, prompts["hi-IN"])
    if name == "log_credit" and isinstance(result, dict) and result.get("status") == "ok":
        name_text = result["customer_name"]
        amount = f"{result['amount']:,.0f}"
        balance = f"{result['balance']:,.0f}"
        credit_text = {
            "hi-IN": f"{name_text} ke khate mein ₹{amount} udhaar add ho gaya hai. Ab total baaki ₹{balance} hai.",
            "en-IN": f"₹{amount} credit has been added to {name_text}'s account. Their outstanding balance is now ₹{balance}.",
            "mr-IN": f"{name_text} यांच्या खात्यात ₹{amount} उधार नोंदवले आहे. आता एकूण बाकी ₹{balance} आहे.",
            "ta-IN": f"{name_text} கணக்கில் ₹{amount} கடன் சேர்க்கப்பட்டது. இப்போது மொத்த நிலுவை ₹{balance}.",
            "te-IN": f"{name_text} ఖాతాలో ₹{amount} బాకీ జమైంది. ఇప్పుడు మొత్తం బాకీ ₹{balance}.",
            "bn-IN": f"{name_text}-এর খাতায় ₹{amount} ধার যোগ হয়েছে। এখন মোট বাকি ₹{balance}।",
            "gu-IN": f"{name_text}ના ખાતામાં ₹{amount} ઉધાર ઉમેરાયું છે. હવે કુલ બાકી ₹{balance} છે.",
            "kn-IN": f"{name_text} ಖಾತೆಗೆ ₹{amount} ಸಾಲ ಸೇರಿಸಲಾಗಿದೆ. ಈಗ ಒಟ್ಟು ಬಾಕಿ ₹{balance}.",
            "ml-IN": f"{name_text}ന്റെ ഖാതയിൽ ₹{amount} കടം ചേർത്തു. ഇപ്പോൾ ആകെ ബാക്കി ₹{balance}.",
        }
        payment_text = {
            "hi-IN": f"{name_text} se ₹{amount} payment mil gaya hai. Ab total baaki ₹{balance} hai.",
            "en-IN": f"₹{amount} payment was received from {name_text}. Their outstanding balance is now ₹{balance}.",
            "mr-IN": f"{name_text} कडून ₹{amount} जमा झाले. आता एकूण बाकी ₹{balance} आहे.",
            "ta-IN": f"{name_text} விடம் ₹{amount} payment பெறப்பட்டது. இப்போது மொத்த நிலுவை ₹{balance}.",
            "te-IN": f"{name_text} నుంచి ₹{amount} చెల్లింపు అందింది. ఇప్పుడు మొత్తం బాకీ ₹{balance}.",
            "bn-IN": f"{name_text}-এর কাছ থেকে ₹{amount} পেমেন্ট পাওয়া গেছে। এখন মোট বাকি ₹{balance}।",
            "gu-IN": f"{name_text} પાસેથી ₹{amount} ચુકવણી મળી. હવે કુલ બાકી ₹{balance} છે.",
            "kn-IN": f"{name_text}ರಿಂದ ₹{amount} ಪಾವತಿ ಬಂದಿದೆ. ಈಗ ಒಟ್ಟು ಬಾಕಿ ₹{balance}.",
            "ml-IN": f"{name_text}ൽ നിന്ന് ₹{amount} പേയ്മെന്റ് ലഭിച്ചു. ഇപ്പോൾ ആകെ ബാക്കി ₹{balance}.",
        }
        templates = payment_text if result["transaction_type"] == "repaid" else credit_text
        return templates.get(response_language, templates["hi-IN"])
    if name == "get_customer_balance" and isinstance(result, dict) and result.get("status") == "ok":
        customer = result["customer_name"]
        balance = f"{result['balance']:,.0f}"
        return (
            f"{customer} ka ₹{balance} baaki hai."
            if response_language != "en-IN"
            else f"{customer}'s outstanding balance is ₹{balance}."
        )
    if name == "get_daily_summary" and isinstance(result, dict) and result.get("status") == "ok":
        sales = f"₹{result['total_sales']:,.0f}"
        credit = f"₹{result['credit_given_today']:,.0f}"
        payments = f"₹{result['payments_received_today']:,.0f}"
        outstanding = f"₹{result['total_outstanding']:,.0f}"
        if response_language == "en-IN":
            return (
                f"Today: {result['sale_count']} sales totalling {sales}; "
                f"{credit} credit given and {payments} payments received. "
                f"Current outstanding udhaar is {outstanding}."
            )
        return (
            f"Aaj {result['sale_count']} sale, bikri {sales}; udhaar diya {credit}, "
            f"payment mila {payments}. Kul baaki udhaar {outstanding}."
        )
    if name == "log_sale" and isinstance(result, dict) and result.get("status") == "ok":
        item = result["item"]
        amount = f"{result['amount']:,.0f}"
        sales_text = {
            "hi-IN": f"{item} ki ₹{amount} ki sale save ho gayi.",
            "en-IN": f"Sale saved: {item}, ₹{amount}.",
            "mr-IN": f"{item} ची ₹{amount} ची विक्री नोंदवली आहे.",
            "ta-IN": f"{item} விற்பனை ₹{amount}க்கு பதிவு செய்யப்பட்டது.",
            "te-IN": f"{item} అమ్మకం ₹{amount}గా నమోదు చేయబడింది.",
            "bn-IN": f"{item}-এর ₹{amount} বিক্রি নথিভুক্ত হয়েছে।",
            "gu-IN": f"{item}નું ₹{amount}નું વેચાણ નોંધાયું છે.",
            "kn-IN": f"{item} ಮಾರಾಟ ₹{amount} ಎಂದು ದಾಖಲಿಸಲಾಗಿದೆ.",
            "ml-IN": f"{item}-ന്റെ ₹{amount} വിൽപ്പന രേഖപ്പെടുത്തി.",
        }
        return sales_text.get(response_language, sales_text["hi-IN"])
    if name == "undo_last_credit" and isinstance(result, dict) and result.get("status") == "ok":
        customer = result["customer_name"]
        amount = f"{result['undone_amount']:,.0f}"
        balance = f"{result['balance']:,.0f}"
        templates = {
            "hi-IN": f"{customer} ki ₹{amount} wali aakhri entry hata di. Ab baaki ₹{balance} hai.",
            "en-IN": f"Last entry removed: ₹{amount} for {customer}. Current balance: ₹{balance}.",
            "mr-IN": f"{customer} यांची ₹{amount} ची शेवटची नोंद काढली. आता बाकी ₹{balance} आहे.",
            "ta-IN": f"{customer}-க்கான கடைசி ₹{amount} பதிவு நீக்கப்பட்டது. இப்போது நிலுவை ₹{balance}.",
            "te-IN": f"{customer}కు సంబంధించిన చివరి ₹{amount} నమోదు తొలగించబడింది. ఇప్పుడు బాకీ ₹{balance}.",
            "bn-IN": f"{customer}-এর শেষ ₹{amount} এন্ট্রি মুছে দেওয়া হয়েছে। এখন বাকি ₹{balance}।",
            "gu-IN": f"{customer}ની છેલ્લી ₹{amount}ની એન્ટ્રી દૂર કરી. હવે બાકી ₹{balance} છે.",
            "kn-IN": f"{customer} ಅವರ ಕೊನೆಯ ₹{amount} ಎಂಟ್ರಿ ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ಈಗ ಬಾಕಿ ₹{balance}.",
            "ml-IN": f"{customer}ന്റെ അവസാന ₹{amount} എൻട്രി നീക്കി. ഇപ്പോൾ ബാക്കി ₹{balance}.",
        }
        return templates.get(response_language, templates["hi-IN"])
    if name == "set_customer_balance_limit" and isinstance(result, dict) and result.get("status") == "ok":
        return (
            f"{result['customer_name']} ka balance limit ₹{result['balance_limit']:,.0f} set ho gaya."
            if response_language == "hi-IN"
            else f"Balance limit for {result['customer_name']} is now ₹{result['balance_limit']:,.0f}."
        )
    if isinstance(result, dict) and result.get("message"):
        message = str(result["message"])
        if response_language == "hi-IN" and result.get("status") == "error":
            lowered_message = message.casefold()
            if "amount was not stated" in lowered_message:
                return "Yeh rakam aapke message mein nahi thi, isliye entry save nahi hui. Sahi amount batayein."
            if "customer name was not clearly stated" in lowered_message:
                return "Customer ka naam saaf nahi tha, isliye entry save nahi hui. Sahi naam batayein."
            if "required details are missing" in lowered_message:
                return "Zaroori jaankari chhoot gayi hai, isliye entry save nahi hui. Customer ka naam aur amount batayein."
        return message
    if name == "get_today_credit_totals" and isinstance(result, dict):
        credit = f"₹{result['credit_given_today']:,.0f}"
        payments = f"₹{result['payments_received_today']:,.0f}"
        return (
            f"Today: {credit} credit given and {payments} payments received."
            if response_language == "en-IN"
            else f"Aaj udhaar diya {credit}, payment mila {payments}."
        )
    if name == "get_total_outstanding" and isinstance(result, dict):
        amount = f"{result['total_outstanding']:,.0f}"
        return (
            f"Sabhi customers ka kul baaki udhaar ₹{amount} hai."
            if response_language != "en-IN"
            else f"Total outstanding across customer balances is ₹{amount}."
        )
    if name == "get_top_customer_debt" and isinstance(result, dict):
        customer = result.get("customer_name")
        if not customer:
            return "Abhi kisi customer ka positive udhaar baaki nahi hai."
        amount = f"{result['balance']:,.0f}"
        return (
            f"{customer} ka sabse zyada udhaar baaki hai: ₹{amount}."
            if response_language != "en-IN"
            else f"{customer} has the highest outstanding balance: ₹{amount}."
        )
    if name == "get_today_payment_customer_count" and isinstance(result, dict):
        count = result["customer_count"]
        return (
            f"Aaj {count} customers ne payment ki."
            if response_language != "en-IN"
            else f"{count} customers made a payment today."
        )
    if (
        name == "get_period_summary"
        and isinstance(result, dict)
        and result.get("status") == "ok"
    ):
        label = "is mahine" if result["period"] == "this_month" else "pichhle hafte"
        sales = f"₹{result['total_sales']:,.0f}"
        credit = f"₹{result['credit_given']:,.0f}"
        payments = f"₹{result['payments_received']:,.0f}"
        if response_language == "en-IN":
            label = result["period_label"].capitalize()
            return (
                f"{label}: {sales} sales across {result['sale_count']} entries; "
                f"{credit} credit given and {payments} payments received. "
                f"Current outstanding udhaar is ₹{result['current_total_outstanding']:,.0f}. "
                "Credit and payments are separate from sales."
            )
        return (
            f"{label} bikri {sales} ({result['sale_count']} entries), "
            f"udhaar diya {credit}, payment mila {payments}. "
            f"Ab total baaki udhaar ₹{result['current_total_outstanding']:,.0f} hai. "
            "Udhaar aur payment ko sale mein nahi joda gaya hai."
        )
    if name == "get_all_credit_balances" and isinstance(result, list):
        if not result:
            return (
                "No customer currently has an outstanding balance."
                if response_language == "en-IN"
                else "Abhi kisi customer ka udhaar baaki nahi hai."
            )
        if response_language == "en-IN":
            return "Outstanding balances: " + "; ".join(
                f"{entry['customer_name']} ₹{entry['balance']:,.0f}"
                for entry in result
            ) + "."
        return "Baaki: " + "; ".join(
            f"{entry['customer_name']} ₹{entry['balance']:,.0f}"
            for entry in result
        ) + "."
    if name == "get_last_transactions" and isinstance(result, list):
        if not result:
            return (
                "There are no transactions yet."
                if response_language == "en-IN"
                else "Abhi koi transaction nahi hai."
            )
        if response_language == "en-IN":
            return "Recent entries: " + "; ".join(
                (
                    f"{entry['customer_name']} "
                    f"{'credit' if entry['type'] == 'credit_given' else 'payment'} "
                    f"₹{entry['amount']:,.0f}"
                    if entry["type"] != "sale"
                    else f"{entry['item'] or 'Sale'} sale ₹{entry['amount']:,.0f}"
                )
                for entry in result[:5]
            ) + "."
        return "Aakhri entries: " + "; ".join(
            (
                f"{entry['customer_name']} "
                f"{'udhaar' if entry['type'] == 'credit_given' else 'payment'} "
                f"₹{entry['amount']:.0f}"
                if entry["type"] != "sale"
                else f"{entry['item'] or 'Sale'} ₹{entry['amount']:.0f}"
            )
            for entry in result[:5]
        ) + "."
    if name == "get_customer_history" and isinstance(result, dict):
        transactions = result["transactions"]
        if response_language == "en-IN":
            details = "; ".join(
                f"{'Credit' if entry['transaction_type'] == 'given' else 'Payment'} "
                f"₹{entry['amount']:,.0f} ({entry['created_at']})"
                for entry in transactions[:5]
            )
            return (
                f"{result['customer_name']}'s balance is ₹{result['balance']:,.0f}. "
                f"Recent entries: {details}."
                if details
                else f"{result['customer_name']}'s balance is ₹{result['balance']:,.0f}; no past entries."
            )
        details = "; ".join(
            f"{'Udhaar' if entry['transaction_type'] == 'given' else 'Payment'} "
            f"₹{entry['amount']:.0f} ({entry['created_at']})"
            for entry in transactions[:5]
        )
        return (
            f"{result['customer_name']} ka baaki ₹{result['balance']:.0f}. "
            f"Aakhri entries: {details}."
            if details
            else f"{result['customer_name']} ka baaki ₹{result['balance']:.0f}; koi purani entry nahi."
        )
    logger.error("Could not format the result from tool %s.", name)
    return "Data ka jawab banane mein dikkat hui. Kripya dobara koshish karein."


def _reply_preserves_tool_facts(name: str, result: Any, reply: str) -> bool:
    reply_numbers = _amounts_in_text(reply)
    required_numbers: set[float] = set()
    required_names: list[str] = []
    if isinstance(result, dict):
        if result.get("customer_name"):
            required_names.append(str(result["customer_name"]))
        if name == "log_credit":
            required_numbers.update(
                float(result[key]) for key in ("amount", "balance") if key in result
            )
        elif name == "log_sale":
            required_numbers.add(float(result["amount"]))
            if result.get("item"):
                required_names.append(str(result["item"]))
        elif name == "get_customer_balance":
            required_numbers.add(float(result["balance"]))
        elif name == "get_daily_summary":
            required_numbers.update(
                float(result[key])
                for key in (
                    "total_sales",
                    "total_outstanding",
                    "credit_given_today",
                    "payments_received_today",
                )
            )
        elif name == "get_today_credit_totals":
            required_numbers.update(
                float(result[key])
                for key in ("credit_given_today", "payments_received_today")
            )
        elif name == "get_total_outstanding":
            required_numbers.add(float(result["total_outstanding"]))
        elif name == "get_top_customer_debt":
            if result.get("customer_name"):
                required_numbers.add(float(result["balance"]))
        elif name == "get_today_payment_customer_count":
            required_numbers.add(float(result["customer_count"]))
        elif name == "get_period_summary":
            required_numbers.update(
                float(result[key])
                for key in (
                    "sale_count",
                    "total_sales",
                    "credit_given",
                    "payments_received",
                    "current_total_outstanding",
                )
            )
        elif name == "get_customer_history":
            required_numbers.add(float(result["balance"]))
            required_numbers.update(
                float(transaction["amount"])
                for transaction in result["transactions"][:5]
            )
    elif isinstance(result, list):
        for entry in result[:5]:
            if entry.get("customer_name"):
                required_names.append(str(entry["customer_name"]))
            required_numbers.add(float(entry["balance"] if name == "get_all_credit_balances" else entry["amount"]))

    normalized_reply = reply.casefold()
    return (
        all(name.casefold() in normalized_reply for name in required_names)
        and required_numbers.issubset(reply_numbers)
    )


def _customer_name_was_mentioned(customer_name: str, req: ChatRequest) -> bool:
    normalized_name = " ".join(customer_name.casefold().split())
    if not normalized_name:
        return False
    user_messages = [req.message]
    if _last_assistant_asked_for_amount(req):
        previous_user = _last_user_message(req)
        if previous_user:
            user_messages.append(previous_user)
    for content in user_messages:
        text = normalize_hindi_number_words(content).casefold()
        if re.search(
            rf"(?<!\w){re.escape(normalized_name)}(?!\w)",
            " ".join(text.split()),
        ):
            return True
    return False


def _customer_names_mentioned(text: str, customer_names: list[str]) -> list[str]:
    normalized_text = " ".join(
        normalize_hindi_number_words(text).casefold().split()
    )
    return [
        customer_name
        for customer_name in customer_names
        if re.search(
            rf"(?<!\w){re.escape(' '.join(customer_name.casefold().split()))}(?!\w)",
            normalized_text,
        )
    ]


def _missing_amount_prompt(response_language: str) -> str:
    prompts = {
        "hi-IN": "Kitni rakam note karni hai? Amount batayein.",
        "en-IN": "What amount should I record? Please tell me the exact amount.",
        "mr-IN": "किती रक्कम नोंदवायची आहे? कृपया अचूक रक्कम सांगा.",
        "ta-IN": "எவ்வளவு தொகையைப் பதிவு செய்ய வேண்டும்? சரியான தொகையைச் சொல்லுங்கள்.",
        "te-IN": "ఎంత మొత్తాన్ని నమోదు చేయాలి? ఖచ్చితమైన మొత్తాన్ని చెప్పండి.",
        "bn-IN": "কত টাকা নথিভুক্ত করব? সঠিক পরিমাণটি বলুন।",
        "gu-IN": "કેટલી રકમ નોંધવી છે? ચોક્કસ રકમ જણાવો.",
        "kn-IN": "ಎಷ್ಟು ಮೊತ್ತವನ್ನು ದಾಖಲಿಸಬೇಕು? ನಿಖರ ಮೊತ್ತವನ್ನು ತಿಳಿಸಿ.",
        "ml-IN": "എത്ര തുക രേഖപ്പെടുത്തണം? കൃത്യമായ തുക പറയുക.",
    }
    return prompts.get(response_language, prompts["hi-IN"])


def _amounts_in_text(text: str) -> set[float]:
    normalized = normalize_hindi_number_words(text)
    return {
        float(value.replace(",", ""))
        for value in re.findall(
            r"(?<![\w.])\d[\d,]*(?:\.\d+)?(?![\w.])", normalized
        )
    }


def _recent_amounts(req: ChatRequest) -> set[float]:
    amounts = _amounts_in_text(req.message)
    last_assistant = next(
        (message.content.casefold() for message in reversed(req.history)
         if message.role == "assistant"),
        "",
    )
    is_customer_clarification = any(
        word in last_assistant
        for word in ("customer", "which", "who", "kaun", "naam", "which one")
    )
    if is_customer_clarification:
        previous_user = next(
            (message.content for message in reversed(req.history)
             if message.role == "user"),
            "",
        )
        amounts.update(_amounts_in_text(previous_user))
    return amounts


def _credit_write_without_amount(message: str) -> bool:
    lowered = message.casefold()
    has_credit_term = any(term in lowered for term in ("udhaar", "udhar", "repay", "payment"))
    if not has_credit_term:
        return False
    if any(term in lowered for term in ("kitna", "kitne", "baaki", "balance", "history", "summary")):
        return False
    action_terms = ("diya", "diye", "liya", "mila", "wapas", "note karo", "likho", "ko")
    return any(term in lowered for term in action_terms)


def _sale_write_without_amount(message: str) -> bool:
    lowered = message.casefold()
    sale_terms = ("sale", "sold", "becha", "bechi", "bika", "bikri")
    if not any(term in lowered for term in sale_terms):
        return False
    return not any(term in lowered for term in ("kitne", "kitna", "total", "summary"))


def _confirmation_response(message: str) -> str | None:
    answer = re.sub(r"[^\w\s]", "", message.casefold()).strip()
    if answer in {
        "yes", "yes confirm", "confirm", "confirmed", "haan", "haan ji", "ha",
        "han", "ji", "bilkul", "sahi hai", "theek hai", "thik hai", "kar do",
        "save karo",
    }:
        return "yes"
    if answer in {"no", "nahi", "nahin", "mat karo", "cancel", "rehne do"}:
        return "no"
    return None


# ── /api/chat endpoint ────────────────────────────────────────────────────────

@app.post("/api/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    cached = await asyncio.to_thread(get_chat_response, req.request_id)
    if cached is not None:
        return ChatResponse(**cached)
    response = await _chat_uncached(req)
    try:
        await asyncio.to_thread(
            save_chat_response, req.request_id, response.model_dump()
        )
    except sqlite3.Error:
        logger.exception("Could not cache the completed chat response.")
    return response


async def _chat_uncached(req: ChatRequest) -> ChatResponse:
    if req.response_language not in SUPPORTED_VOICES:
        raise HTTPException(status_code=422, detail="Unsupported response language.")
    normalized_message = normalize_hindi_number_words(req.message)
    intent = _classify_intent(req)
    if (
        _credit_write_without_amount(normalized_message)
        or _sale_write_without_amount(normalized_message)
    ) and not _amounts_in_text(normalized_message):
        await asyncio.to_thread(_clear_pending_confirmations, req.conversation_id)
        return ChatResponse(
            reply=_missing_amount_prompt(req.response_language),
            action=None,
        )

    pending, pending_sale, pending_undo = await asyncio.gather(
        asyncio.to_thread(get_pending_confirmation, req.conversation_id),
        asyncio.to_thread(get_pending_sale_confirmation, req.conversation_id),
        asyncio.to_thread(get_pending_undo_confirmation, req.conversation_id),
    )
    confirmation = _confirmation_response(normalized_message)
    if (pending or pending_sale or pending_undo) and confirmation == "yes":
        if pending:
            result = await asyncio.to_thread(log_credit, **pending, confirmed=True)
            action = "credit_logged"
            confirmed_tool_name = "log_credit"
        elif pending_sale:
            result = await asyncio.to_thread(log_sale, **pending_sale, confirmed=True)
            action = "sale_logged"
            confirmed_tool_name = "log_sale"
        else:
            result = await asyncio.to_thread(
                undo_last_credit,
                pending_undo["transaction_id"],
                idempotency_key=pending_undo.get("idempotency_key"),
            )
            action = "credit_logged"
            confirmed_tool_name = "undo_last_credit"
        await asyncio.to_thread(_clear_pending_confirmations, req.conversation_id)
        if result["status"] == "ok":
            return ChatResponse(
                reply=_format_tool_result(
                    confirmed_tool_name, result, req.response_language
                ),
                action=action,
            )
        return ChatResponse(
            reply=_format_tool_result(
                confirmed_tool_name, result, req.response_language
            ),
            action=None,
        )
    if (pending or pending_sale or pending_undo) and confirmation == "no":
        await asyncio.to_thread(_clear_pending_confirmations, req.conversation_id)
        return ChatResponse(reply="Theek hai, entry save nahi ki.", action=None)
    if confirmation in {"yes", "no"}:
        return ChatResponse(
            reply="Koi action confirmation ka intezar nahi kar raha; kuch badla nahi hai.",
            action=None,
        )
    if pending or pending_sale or pending_undo:
        await asyncio.to_thread(_clear_pending_confirmations, req.conversation_id)

    if groq_client is None:
        raise HTTPException(
            status_code=503,
            detail="Chat is not configured. Set GROQ_API_KEY in the backend environment.",
        )

    # Build message list for Groq
    selected_language = RESPONSE_LANGUAGE_NAMES[req.response_language]
    language_instruction = (
        f"\n\nResponse language: The shopkeeper currently prefers {selected_language}. "
        "Answer in that language, retaining this preference until it changes. "
        "For Hindi/Hinglish, use natural Hindi phrasing and Devanagari for Hindi words; "
        "keep familiar English business terms when natural. Do not translate customer names."
    )
    messages: list[dict[str, Any]] = [{
        "role": "system",
        "content": SYSTEM_PROMPT + language_instruction,
    }]

    for msg in req.history[-20:]:
        messages.append(
            {"role": msg.role, "content": normalize_hindi_number_words(msg.content)}
        )

    messages.append({"role": "user", "content": normalized_message})

    triggered_action: str | None = None
    operation_index = 0
    fallback_tool_results: list[tuple[str, Any]] = []
    write_completed = False
    if intent == "ledger_action":
        available_tools = TOOLS
        tool_choice = "auto"
    elif intent == "business_query":
        available_tools = _read_tools_for_request(req)
        tool_choice = "required"
    else:
        available_tools = []
        tool_choice = "none"

    def fallback_response() -> ChatResponse:
        return ChatResponse(
            reply="\n".join(
                _format_tool_result(name, result, req.response_language)
                for name, result in fallback_tool_results
            ),
            action=triggered_action,
        )

    tool_loop_limit = 5
    for _iteration in range(tool_loop_limit):
        try:
            response = await asyncio.to_thread(
                groq_client.chat.completions.create,
                model=MODEL,
                messages=messages,
                tools=available_tools,
                tool_choice=tool_choice,
                max_tokens=512,
                temperature=0.3,
            )
        except AuthenticationError as exc:
            logger.error("Groq rejected the configured API key (HTTP %s).", exc.status_code)
            if fallback_tool_results:
                return fallback_response()
            raise HTTPException(
                status_code=503,
                detail="Groq rejected the configured API key. Verify GROQ_API_KEY in backend/.env.",
            ) from exc
        except APIConnectionError as exc:
            logger.error("Groq connection failed (%s).", type(exc).__name__)
            if fallback_tool_results:
                return fallback_response()
            raise HTTPException(
                status_code=503,
                detail="Could not connect to Groq. Check the backend network and retry.",
            ) from exc
        except APIStatusError as exc:
            status_code = exc.status_code
            if status_code == 429:
                response_status = 429
                detail = "Groq rate limit or usage quota reached. Check Groq usage and retry."
            elif status_code == 402:
                response_status = 503
                detail = "Groq account quota or billing limit reached. Check Groq usage and billing."
            elif status_code == 403:
                response_status = 503
                detail = "Groq denied access. Check the API key permissions and model access."
            elif status_code == 404:
                response_status = 503
                detail = "The configured Groq model or endpoint was not found. Check the model configuration."
            elif status_code == 400:
                response_status = 502
                detail = "Groq rejected the chat request. Check the model and request configuration."
            elif status_code >= 500:
                response_status = 503
                detail = "Groq is temporarily unavailable. Please retry shortly."
            else:
                response_status = 502
                detail = f"Groq request failed with HTTP {status_code}."
            logger.error("Groq chat request failed with HTTP %s (%s).", status_code, type(exc).__name__)
            if fallback_tool_results:
                return fallback_response()
            raise HTTPException(status_code=response_status, detail=detail) from exc

        if not response.choices:
            logger.error("Groq returned no chat choices.")
            if fallback_tool_results:
                return fallback_response()
            raise HTTPException(
                status_code=502,
                detail="Groq returned an empty response. Please retry.",
            )
        choice = response.choices[0]
        assistant_msg = choice.message

        # Append assistant's reply — build dict manually to strip
        # unsupported fields (e.g. 'annotations') that cause 400 errors
        asst_dict: dict = {"role": "assistant", "content": assistant_msg.content}
        if assistant_msg.tool_calls:
            asst_dict["tool_calls"] = [
                {
                    "id": tc.id,
                    "type": "function",
                    "function": {
                        "name": tc.function.name,
                        "arguments": tc.function.arguments,
                    },
                }
                for tc in assistant_msg.tool_calls
            ]
        messages.append(asst_dict)

        # If no tool calls, we're done
        if not assistant_msg.tool_calls:
            reply = assistant_msg.content or ""
            if intent == "business_query" and not fallback_tool_results:
                raise HTTPException(
                    status_code=502,
                    detail="I couldn't verify that business answer from the ledger. Please retry.",
                )
            if fallback_tool_results:
                if reply and all(
                    _reply_preserves_tool_facts(name, result, reply)
                    for name, result in fallback_tool_results
                ):
                    return ChatResponse(reply=reply, action=triggered_action)
                return fallback_response()
            if reply:
                return ChatResponse(reply=reply, action=triggered_action)
            logger.error("Groq returned an empty chat response without tool calls.")
            raise HTTPException(
                status_code=502,
                detail="Groq returned an empty response. Please retry.",
            )

        if write_completed:
            logger.warning("Groq requested another tool after a ledger write; no second write was run.")
            return fallback_response()
        if sum(
            tool_call.function.name in WRITE_TOOL_NAMES
            for tool_call in assistant_msg.tool_calls
        ) > 1:
            return ChatResponse(
                reply="Ek baar mein ek hi ledger transaction note kar sakta hoon. Koi entry save nahi hui; har transaction alag bhejein.",
                action=None,
            )

        tool_failed = False
        for tool_call in assistant_msg.tool_calls:
            operation_index += 1
            fn_name = tool_call.function.name
            try:
                fn_args = json.loads(tool_call.function.arguments)
                if not isinstance(fn_args, dict):
                    raise ValueError("Tool arguments must be a JSON object.")
            except (json.JSONDecodeError, TypeError, ValueError):
                fn_args = None

            if fn_args is None:
                result = {"status": "error", "message": "The requested action had invalid details; nothing was saved."}
            elif fn_name in TOOL_DISPATCH:
                if fn_name in WRITE_TOOL_NAMES and intent != "ledger_action":
                    result = {
                        "status": "error",
                        "message": "No ledger change was requested; nothing was saved.",
                    }
                elif fn_name in {"log_credit", "log_sale"}:
                    try:
                        tool_amount = float(fn_args["amount"])
                    except (KeyError, TypeError, ValueError):
                        tool_amount = None
                    missing = [
                        key for key in (
                            ("customer_name", "amount", "transaction_type")
                            if fn_name == "log_credit"
                            else ("item", "amount")
                        )
                        if key not in fn_args or fn_args[key] is None
                    ]
                    mentioned_amounts = _recent_amounts(req)
                    if missing or tool_amount is None:
                        result = {
                            "status": "error",
                            "message": "Required details are missing. Ask the user; never guess an amount.",
                        }
                    elif tool_amount not in mentioned_amounts:
                        result = {
                            "status": "error",
                            "message": "That amount was not stated by the user. Ask them for the exact amount.",
                        }
                    elif fn_name == "log_credit" and not _customer_name_was_mentioned(
                        str(fn_args.get("customer_name", "")), req
                    ):
                        result = {
                            "status": "error",
                            "message": "Customer name was not clearly stated. No entry was saved; ask for the exact name.",
                        }
                    elif fn_name == "log_sale":
                        idempotency_key = f"{req.request_id}:{operation_index}"
                        fn_args["_idempotency_key"] = idempotency_key
                        result = await asyncio.to_thread(TOOL_DISPATCH[fn_name], fn_args)
                        if result.get("status") == "confirmation_required":
                            await asyncio.to_thread(
                                save_pending_sale_confirmation,
                                req.conversation_id,
                                {
                                    "item": result["item"],
                                    "quantity": result["quantity"],
                                    "amount": result["amount"],
                                    "idempotency_key": idempotency_key,
                                },
                            )
                            await asyncio.to_thread(
                                clear_pending_confirmation, req.conversation_id
                            )
                            await asyncio.to_thread(
                                clear_pending_undo_confirmation, req.conversation_id
                            )
                    else:
                        idempotency_key = f"{req.request_id}:{operation_index}"
                        fn_args["_idempotency_key"] = idempotency_key
                        result = await asyncio.to_thread(
                            TOOL_DISPATCH[fn_name], fn_args
                        )
                        if result.get("status") == "confirmation_required":
                            await asyncio.to_thread(
                                save_pending_confirmation,
                                req.conversation_id,
                                {
                                    "customer_name": result["customer_name"],
                                    "amount": result["amount"],
                                    "transaction_type": result["transaction_type"],
                                    "note": fn_args.get("note"),
                                    "idempotency_key": idempotency_key,
                                },
                            )
                            await asyncio.to_thread(
                                clear_pending_sale_confirmation, req.conversation_id
                            )
                            await asyncio.to_thread(
                                clear_pending_undo_confirmation, req.conversation_id
                            )
                elif fn_name == "undo_last_credit":
                    fn_args["_idempotency_key"] = (
                        f"{req.request_id}:{operation_index}"
                    )
                    result = await asyncio.to_thread(TOOL_DISPATCH[fn_name], fn_args)
                    if result.get("status") == "confirmation_required":
                        await asyncio.to_thread(
                            save_pending_undo_confirmation, req.conversation_id, result
                        )
                        await asyncio.to_thread(
                            clear_pending_confirmation, req.conversation_id
                        )
                        await asyncio.to_thread(
                            clear_pending_sale_confirmation, req.conversation_id
                        )
                elif fn_name in {"get_customer_balance", "get_customer_history"}:
                    known_customers = await asyncio.to_thread(get_all_customers)
                    mentioned_customers = _customer_names_mentioned(
                        req.message,
                        [customer["customer_name"] for customer in known_customers],
                    )
                    if len(mentioned_customers) == 1:
                        fn_args["customer_name"] = mentioned_customers[0]
                    result = await asyncio.to_thread(
                        TOOL_DISPATCH[fn_name], fn_args
                    )
                else:
                    result = await asyncio.to_thread(TOOL_DISPATCH[fn_name], fn_args)
                    if result.get("status") == "confirmation_required":
                        await asyncio.to_thread(
                            save_pending_sale_confirmation,
                            req.conversation_id,
                            {
                                "item": result["item"],
                                "quantity": result["quantity"],
                                "amount": result["amount"],
                            },
                        )
                        await asyncio.to_thread(
                            clear_pending_confirmation, req.conversation_id
                        )
                        await asyncio.to_thread(
                            clear_pending_undo_confirmation, req.conversation_id
                        )
                if (
                    triggered_action is None
                    and isinstance(result, dict)
                    and result.get("status") == "ok"
                ):
                    triggered_action = TOOL_ACTION_MAP.get(fn_name)
            else:
                result = {"status": "error", "message": f"Unknown tool: {fn_name}"}

            fallback_tool_results.append((fn_name, result))
            if isinstance(result, dict) and result.get("status") != "ok":
                tool_failed = True
            if (
                isinstance(result, dict)
                and result.get("status") == "ok"
                and fn_name in WRITE_TOOL_NAMES
            ):
                write_completed = True
            messages.append({
                "role": "tool",
                "tool_call_id": tool_call.id,
                "content": json.dumps(result, ensure_ascii=False),
            })
        if tool_failed:
            return fallback_response()
        if (
            intent == "business_query"
            and fallback_tool_results
            and (
                all(
                    isinstance(result, list)
                    or (
                        isinstance(result, dict)
                        and result.get("status") == "ok"
                    )
                    for _name, result in fallback_tool_results
                )
            )
        ):
            return fallback_response()
        if write_completed:
            return fallback_response()

    logger.error("Groq tool-call loop exhausted after %s rounds without a final reply.", tool_loop_limit)
    if fallback_tool_results:
        return fallback_response()
    raise HTTPException(
        status_code=502,
        detail="Groq did not complete the response after tool calls. Please retry.",
    )


# ── /api/summary endpoint ─────────────────────────────────────────────────────

@app.get("/api/summary")
def summary():
    return get_summary_direct()


@app.get("/api/health")
def health():
    return {"status": "ok", "chat_configured": groq_client is not None}


# ── /api/credit endpoint ──────────────────────────────────────────────────────

@app.get("/api/credit")
def credit():
    return get_all_credit_balances()


@app.get("/api/customers")
def customers():
    return get_all_customers()


@app.get("/api/customers/{customer_name}/history")
def customer_history(customer_name: str):
    result = get_customer_history(customer_name)
    if result.get("status") == "clarification_required":
        raise HTTPException(status_code=409, detail=result)
    return result


@app.get("/api/transactions")
def transactions(limit: int = 5):
    return get_last_transactions(limit)


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: str = "hi-IN"


@app.post("/api/tts")
async def text_to_speech(req: TTSRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text must not be empty.")
    if req.language not in SUPPORTED_VOICES:
        raise HTTPException(status_code=400, detail="Unsupported TTS language.")
    try:
        audio = await synthesize_speech(req.text, req.language)
    except TTSProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return Response(content=audio, media_type="audio/mpeg")


frontend_origins = [
    origin.strip()
    for origin in os.environ.get(
        "FRONTEND_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
app = CORSMiddleware(
    app=app,
    allow_origins=frontend_origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


# ── Dev runner ────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
