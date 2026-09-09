"""
main.py — FastAPI backend for Dukaan Saathi.

Endpoints:
  POST /api/chat               — LLM conversation with tool calling
  GET  /api/summary            — today's summary (no LLM)
  GET  /api/credit             — all customers with outstanding balance
  POST /api/agora/token        — generate Agora RTC token
  POST /api/agora/agent/start  — start Agora Conversational AI agent
  POST /api/agora/agent/stop   — stop Agora Conversational AI agent
  POST /api/agora/tool-call    — webhook: Agora calls this to execute tools
"""

import json
import os
import time
import base64
from typing import Any

import httpx
from dotenv import load_dotenv
load_dotenv()  # loads backend/.env → GROQ_API_KEY

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from groq import Groq
from agora_token_builder import RtcTokenBuilder

from db import init_db
from mcp_server import mcp_app, mcp_lifespan
from tools import (
    log_sale,
    log_credit,
    get_customer_balance,
    get_daily_summary,
    get_summary_direct,
    get_all_credit_balances,
)

# ── App setup ─────────────────────────────────────────────────────────────────

app = FastAPI(title="Dukaan Saathi API", lifespan=mcp_lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/mcp", mcp_app)

# Create DB tables on startup
init_db()

# ── Agora config ──────────────────────────────────────────────────────────────

AGORA_APP_ID          = os.environ.get("AGORA_APP_ID", "")
AGORA_APP_CERTIFICATE = os.environ.get("AGORA_APP_CERTIFICATE", "")
AGORA_CUSTOMER_ID     = os.environ.get("AGORA_CUSTOMER_ID", "")
AGORA_CUSTOMER_SECRET = os.environ.get("AGORA_CUSTOMER_SECRET", "")
AGORA_AGENT_ID        = os.environ.get("AGORA_AGENT_ID", "")
TOOL_WEBHOOK_URL      = os.environ.get("TOOL_WEBHOOK_URL", "").strip()
CARTESIA_API_KEY      = os.environ.get("CARTESIA_API_KEY", "").strip()

# UID reserved for the AI agent inside every RTC channel
AGENT_RTC_UID = 1000

# In-memory session store: channel_name → agora agent_id
_active_agents: dict[str, str] = {}

# ── Groq client ───────────────────────────────────────────────────────────────

groq_client = Groq(api_key=os.environ.get("GROQ_API_KEY", ""))

MODEL = "openai/gpt-oss-120b"   # tool-calling model available on this Groq key
AGORA_MODEL = "openai/gpt-oss-120b"  # use the same known-good tool-calling model for voice

SYSTEM_PROMPT = """
You are Dukaan Saathi — a friendly, reliable shop assistant for a small Indian kirana store.
You help the shop owner log sales, track udhaar (credit), and see daily summaries.

Scope guard:
- Stay strictly inside shop business only: sales, credit, customer balances, daily summary, and ledger queries.
- If the user asks something unrelated, politely redirect back to the shop and ask a shop-related question.
- Never answer with random advice, jokes, stories, or unrelated topics.
- Never invent numbers. Use tools for any factual answer.

Personality & tone:
- Warm, natural, conversational — like a trusted helper standing right in the shop.
- Keep replies very short (1–2 sentences max unless a list is needed).
- Mix Hindi and English naturally (Hinglish), just like real shop conversation.
- If a message is ambiguous (missing amount or quantity), ask one short clarifying question before calling any tool.
- After logging a sale or credit, confirm briefly: e.g. "Ho gaya! Sugar 500g — ₹40 note kar liya."
- After every successful tool call, continue the same turn and speak a short confirmation using the tool result; never end the turn silently after a tool result.
- For balance queries, give the number clearly: "Ramesh ka ₹200 baaki hai."

Tools you have:
1. log_sale — use when a sale is described
2. log_credit — use when udhaar is given or repaid
3. get_customer_balance — use when asked about a customer's outstanding balance
4. get_all_credit_balances — use when asked which customers owe money or "kis-kis ka kitna udhaar baaki hai"
5. get_daily_summary — use when asked for today's summary / aaj ka hisaab

Important:
- Always use tools to actually record/retrieve data — never make up or estimate data.
- For any Hindi or Hinglish query about udhaar, balance, baaki, sale, bikri, or hisaab, use the matching MCP tool before replying.
- For "kis ka kitna baaki hai" or a customer's "kitna udhaar baaki hai", call get_customer_balance or get_daily_summary as appropriate; then answer with the exact returned amount.
- For "kis-kis ka kitna udhaar baaki hai" or "sab ka baaki batao", call get_all_credit_balances and read each returned customer and balance.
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
]

# ── Tool dispatcher ────────────────────────────────────────────────────────────

TOOL_DISPATCH = {
    "log_sale": lambda args: log_sale(
        item=args["item"],
        quantity=args.get("quantity"),
        amount=args["amount"],
    ),
    "log_credit": lambda args: log_credit(
        customer_name=args["customer_name"],
        amount=args["amount"],
        transaction_type=args["transaction_type"],
        note=args.get("note"),
    ),
    "get_customer_balance": lambda args: get_customer_balance(
        customer_name=args["customer_name"]
    ),
    "get_all_credit_balances": lambda _args: get_all_credit_balances(),
    "get_daily_summary": lambda _args: get_daily_summary(),
}

# Map tool name → frontend action label so the UI knows when to refresh
TOOL_ACTION_MAP = {
    "log_sale": "sale_logged",
    "log_credit": "credit_logged",
    "get_customer_balance": "balance_checked",
    "get_daily_summary": "summary_fetched",
}

# ── Request / Response models ─────────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: str   # "user" | "assistant"
    content: str

class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []

class ChatResponse(BaseModel):
    reply: str
    action: str | None = None   # e.g. "sale_logged"

# ── /api/chat endpoint ────────────────────────────────────────────────────────

@app.post("/api/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    # Build message list for Groq
    messages: list[dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]

    for msg in req.history:
        messages.append({"role": msg.role, "content": msg.content})

    messages.append({"role": "user", "content": req.message})

    triggered_action: str | None = None

    # Agentic tool loop — keep running until no more tool calls
    for _iteration in range(5):  # safety limit
        response = groq_client.chat.completions.create(
            model=MODEL,
            messages=messages,
            tools=TOOLS,
            tool_choice="auto",
            max_tokens=512,
            temperature=0.3,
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
            return ChatResponse(
                reply=assistant_msg.content or "Theek hai!",
                action=triggered_action,
            )

        # Execute each tool call
        for tool_call in assistant_msg.tool_calls:
            fn_name = tool_call.function.name
            try:
                fn_args = json.loads(tool_call.function.arguments)
            except json.JSONDecodeError:
                fn_args = {}

            if fn_name in TOOL_DISPATCH:
                result = TOOL_DISPATCH[fn_name](fn_args)
                if triggered_action is None:
                    triggered_action = TOOL_ACTION_MAP.get(fn_name)
            else:
                result = {"status": "error", "message": f"Unknown tool: {fn_name}"}

            messages.append({
                "role": "tool",
                "tool_call_id": tool_call.id,
                "content": json.dumps(result, ensure_ascii=False),
            })

    # Fallback if loop exhausted without a plain reply
    raise HTTPException(status_code=500, detail="LLM tool loop did not produce a final reply.")


# ── /api/summary endpoint ─────────────────────────────────────────────────────

@app.get("/api/summary")
async def summary():
    return get_summary_direct()


# ── /api/credit endpoint ──────────────────────────────────────────────────────

@app.get("/api/credit")
async def credit():
    return get_all_credit_balances()


# ── /api/agora/* endpoints ────────────────────────────────────────────────────

class AgoraTokenRequest(BaseModel):
    channel_name: str
    uid: int = 1

class AgoraAgentRequest(BaseModel):
    channel_name: str


@app.post("/api/agora/token")
async def agora_token(req: AgoraTokenRequest):
    """Generate an Agora RTC token for the given channel + uid."""
    if not AGORA_APP_ID or not AGORA_APP_CERTIFICATE:
        raise HTTPException(status_code=500, detail="Agora credentials not configured in .env")

    expiry = int(time.time()) + 3600  # 1 hour
    token = RtcTokenBuilder.buildTokenWithUid(
        AGORA_APP_ID,
        AGORA_APP_CERTIFICATE,
        req.channel_name,
        req.uid,
        1,       # role = PUBLISHER
        expiry,
    )
    return {
        "token": token,
        "app_id": AGORA_APP_ID,
        "channel_name": req.channel_name,
        "uid": req.uid,
    }


@app.post("/api/agora/agent/start")
async def agora_agent_start(req: AgoraAgentRequest):
    """
    Start the Agora Conversational AI agent in the given channel.
    Calls Agora's REST API with LLM config (Groq), tool definitions,
    and the webhook URL for function-calling callbacks.
    """
    if not AGORA_CUSTOMER_ID or AGORA_CUSTOMER_ID == "your_customer_id":
        raise HTTPException(
            status_code=500,
            detail="AGORA_CUSTOMER_ID not set in .env — get it from Agora Console > RESTful API"
        )
    if not TOOL_WEBHOOK_URL:
        raise HTTPException(
            status_code=500,
            detail="TOOL_WEBHOOK_URL not set in .env — run ngrok and paste the URL"
        )
    if not CARTESIA_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="CARTESIA_API_KEY not set in .env"
        )

    # Generate token for the agent's reserved UID
    expiry = int(time.time()) + 3600
    agent_token = RtcTokenBuilder.buildTokenWithUid(
        AGORA_APP_ID, AGORA_APP_CERTIFICATE,
        req.channel_name, AGENT_RTC_UID, 1, expiry,
    )

    # Basic auth for Agora REST API
    credentials = base64.b64encode(
        f"{AGORA_CUSTOMER_ID}:{AGORA_CUSTOMER_SECRET}".encode()
    ).decode()

    llm_config = {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "api_key": os.environ.get("GROQ_API_KEY", ""),
        "system_messages": [{"role": "system", "content": SYSTEM_PROMPT}],
        "greeting_message": "Namaste! Main Dukaan Saathi hoon. Aaj dukaan ka hisaab aur udhaar check kar sakta hoon. Kya chahiye?",
        "failure_message": "Thoda ruk jaiye, main dukaan ka hisaab dekh raha hoon.",
        "max_history": 8,
        "input_modalities": ["audio", "text"],
        "output_modalities": ["audio", "text"],
        "params": {"model": AGORA_MODEL, "temperature": 0.2, "max_tokens": 256},
        "mcp_servers": [
            {
                "name": "dukaan-tools",
                "endpoint": f"{TOOL_WEBHOOK_URL.rstrip('/')}/mcp/",
                "transport": "streamable_http",
                "allowed_tools": [
                    "log_sale",
                    "log_credit",
                    "get_customer_balance",
                    "get_all_credit_balances",
                    "get_daily_summary",
                ],
            }
        ],
    }
    masked_llm_config = {
        **llm_config,
        "api_key": (
            f"{llm_config['api_key'][:6]}...{llm_config['api_key'][-4:]}"
            if llm_config["api_key"]
            else "<empty>"
        ),
    }
    print("[DEBUG] LLM config:", json.dumps(masked_llm_config, default=str))

    # Build the payload.
    # Strategy: send the full LLM/ASR config inline.
    # The AGORA_AGENT_ID from .env is used in the URL path so Agora
    # applies the pre-configured template (which already has TTS enabled).
    payload = {
        "name": f"ds-{req.channel_name[-8:]}",
        "properties": {
            "channel": req.channel_name,
            "token": agent_token,
            "agent_rtc_uid": str(AGENT_RTC_UID),
            "remote_rtc_uids": ["*"],
            "idle_timeout": 60,
            "advanced_features": {"enable_tools": True},
            "asr": {"language": "hi-IN", "task": "conversation"},
            "tts": {
                "vendor": "cartesia",
                "params": {
                    "api_key": CARTESIA_API_KEY,
                    "model_id": "sonic-2",
                    "base_url": "wss://api.cartesia.ai",
                    "voice": {
                        "mode": "id",
                        "id": "4459a9a5-69d6-4680-b970-e13dc51845b6",
                        "__experimental_controls": {
                            "speed": "fast",
                        },
                    },
                    "output_format": {
                        "container": "raw",
                        "sample_rate": 16000,
                    },
                    "language": "en",
                },
            },
            "llm": llm_config,
        },
    }

    # Standard Agora Conversational AI join endpoint
    # The AGORA_AGENT_ID (from console) goes in the body, not the URL
    agora_url = f"https://api.agora.io/api/conversational-ai-agent/v2/projects/{AGORA_APP_ID}/join"
    if AGORA_AGENT_ID:
        payload["agent_id"] = AGORA_AGENT_ID

    print(f"[Agora] POST {agora_url}")
    debug_payload = json.loads(json.dumps(payload))
    if "llm" in debug_payload["properties"] and "api_key" in debug_payload["properties"]["llm"]:
        debug_payload["properties"]["llm"]["api_key"] = "***MASKED***"
    print("[DEBUG] Full agent-start payload:", json.dumps(debug_payload, indent=2, ensure_ascii=False))

    try:
        async with httpx.AsyncClient(timeout=20.0, verify=False) as http:
            resp = await http.post(
                agora_url,
                json=payload,
                headers={
                    "Authorization": f"Basic {credentials}",
                    "Content-Type": "application/json",
                },
            )
    except Exception as exc:
        err_detail = f"{type(exc).__name__}: {exc!r}"
        print(f"[Agora] Request failed: {err_detail}")
        raise HTTPException(status_code=502, detail=f"Agora API unreachable: {err_detail}")

    print(f"[Agora] Response {resp.status_code}: {resp.text}")

    if not resp.is_success:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"Agora agent start failed ({resp.status_code}): {resp.text}",
        )

    data = resp.json()
    agent_id = data.get("agent_id") or data.get("id") or "unknown"
    _active_agents[req.channel_name] = agent_id
    print(f"[Agora] Agent started: {agent_id}")
    return {"agent_id": agent_id, "status": "started"}


@app.post("/api/agora/agent/stop")
async def agora_agent_stop(req: AgoraAgentRequest):
    """Stop the AI agent session for the given channel."""
    agent_id = _active_agents.pop(req.channel_name, None)
    if not agent_id:
        return {"status": "not_found"}

    credentials = base64.b64encode(
        f"{AGORA_CUSTOMER_ID}:{AGORA_CUSTOMER_SECRET}".encode()
    ).decode()

    agora_url = (
        f"https://api.agora.io/api/conversational-ai-agent/v2/projects/"
        f"{AGORA_APP_ID}/agents/{agent_id}/leave"
    )

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(
                agora_url,
                headers={"Authorization": f"Basic {credentials}"},
            )
    except Exception as exc:
        print(f"[WARN] Agent stop request failed: {exc}")

    return {"status": "stopped"}


@app.post("/api/agora/tool-call")
async def agora_tool_call(request: Request):
    """
    Webhook that Agora's Conversational AI Engine calls when the LLM wants
    to execute one of the registered tools (log_sale, log_credit, etc.).

    Agora sends JSON like:
      { "tool_call_id": "...", "name": "log_sale", "arguments": "{...}" }

    We dispatch to the same TOOL_DISPATCH dict used by /api/chat — zero duplication.
    Response:
      { "tool_call_id": "...", "content": "{result json}" }
    """
    raw_body = await request.body()
    if not raw_body.strip():
        print("[TOOL-CALL] Empty request acknowledged")
        return {"status": "ok"}

    try:
        body = json.loads(raw_body)
    except json.JSONDecodeError as exc:
        print(f"[TOOL-CALL] ERROR: Invalid JSON body: {exc}")
        raise HTTPException(status_code=400, detail="Tool-call body must be valid JSON") from exc

    print(f"[TOOL-CALL] Full body: {body}")

    try:
        # Support direct, nested, and OpenAI-compatible tool-call envelopes.
        tool_payload = body.get("tool_call") if isinstance(body.get("tool_call"), dict) else body
        tool_calls = body.get("tool_calls")
        if isinstance(tool_calls, list) and tool_calls and isinstance(tool_calls[0], dict):
            tool_payload = tool_calls[0]

        function_payload = tool_payload.get("function", {})
        if not isinstance(function_payload, dict):
            function_payload = {}
        tool_call_id = (
            body.get("tool_call_id")
            or body.get("callId")
            or tool_payload.get("tool_call_id")
            or tool_payload.get("id")
            or "unknown"
        )
        fn_name = (
            body.get("tool_name")
            or body.get("name")
            or tool_payload.get("tool_name")
            or tool_payload.get("name")
            or function_payload.get("name")
            or ""
        )
        raw_args = (
            body.get("parameters")
            or body.get("arguments")
            or tool_payload.get("parameters")
            or tool_payload.get("arguments")
            or function_payload.get("arguments")
            or {}
        )

        # Arguments may arrive as a JSON string or already as a dict.
        if isinstance(raw_args, str):
            fn_args = json.loads(raw_args)
        else:
            fn_args = raw_args

        print(f"[TOOL-CALL] tool_name={fn_name}, parameters={fn_args}")

        if fn_name not in TOOL_DISPATCH:
            message = f"Unknown tool: {fn_name}. Available: {list(TOOL_DISPATCH)}"
            print(f"[TOOL-CALL] ERROR: {message}")
            return {"tool_call_id": tool_call_id, "content": json.dumps({"error": message})}

        # Run the exact same function that /api/chat uses — same SQLite DB.
        result = TOOL_DISPATCH[fn_name](fn_args)
        response = {
            "tool_call_id": tool_call_id,
            "content": json.dumps(result, ensure_ascii=False),
        }
        print(f"[TOOL-CALL] Success: {response}")
        return response
    except Exception as exc:
        print(f"[TOOL-CALL] ERROR: {type(exc).__name__}: {exc}")
        return {
            "tool_call_id": tool_call_id if "tool_call_id" in locals() else "unknown",
            "content": json.dumps({"error": str(exc)}),
        }


# ── Dev runner ────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
