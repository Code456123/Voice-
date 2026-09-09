# Dukaan Saathi

Voice-first khata assistant for Indian kirana shops. Dukaan Saathi lets a shop owner record sales, track udhaar, check customer balances, and ask for a daily summary in Hindi or Hinglish.

The project combines a FastAPI backend, SQLite ledger, Groq tool calling, an MCP tool server, Agora Conversational AI, Cartesia TTS, and a Next.js frontend.

## What It Does

- Records sales such as `Sugar becha 40 rupaye mein`
- Records credit such as `Ramesh ko 100 rupaye udhaar diya`
- Answers balance questions such as `Ramesh ka kitna baaki hai`
- Lists outstanding customer balances
- Gives today's sales and credit summary
- Supports text chat and Agora voice sessions
- Uses MCP over Streamable HTTP for Agora tool calls
- Refreshes the khata panel after ledger actions

---

## Architecture

```text
Browser (Next.js + Agora RTC)
  |
  v
FastAPI backend  ---->  Groq LLM
  |
  +----> SQLite ledger
  |
  +----> FastMCP /mcp/ <---- public ngrok tunnel <---- Agora agent
              |
              +----> Cartesia TTS
```

## Project Layout

```
VOICEAGENT/
├── backend/          # FastAPI + SQLite + Groq tool calling
│   ├── main.py       # API server, Groq tool loop, Agora agent payload
│   ├── db.py         # SQLite schema & connection
│   ├── mcp_server.py # MCP tools exposed to Agora
│   ├── tools.py      # Ledger operations and business rules
│   ├── requirements.txt
│   └── .env.example  # Safe configuration template
│
├── frontend/         # Next.js 16 / React 19 / Tailwind v4
│   ├── app/          # App Router pages & CSS
│   ├── components/   # ChatPanel, KhataPanel, MessageBubble
│   ├── lib/api.ts    # Typed fetch helpers
│   └── types/        # TypeScript interfaces
│
└── README.md
```

---

## Requirements

| Tool | Minimum version |
|------|----------------|
| Python | 3.10+ |
| Node.js | 18+ |
| npm | 9+ |

You also need Groq, Agora, and Cartesia credentials, plus an authenticated ngrok CLI for public MCP access.

---

## Setup & Run

### 1. Configure the backend

```bash
cd backend

copy .env.example .env
```

Open `backend/.env` and fill in your own credentials. Never commit this file.

### 2. Install and run the backend

```powershell
cd backend
..\.venv\Scripts\Activate.ps1

pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

The backend runs at **http://localhost:8000**.  
SQLite database (`dukaan.db`) is created automatically on first run.

#### Quick API test
```bash
# Health check
curl http://localhost:8000/api/summary

# Chat test
curl -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "500g sugar becha 40 rupaye mein", "history": []}'
```

---

### 3. Expose MCP for Agora

Keep the backend running, then start a second terminal:

```powershell
ngrok http 8000
```

Set `TOOL_WEBHOOK_URL` in `backend/.env` to the HTTPS forwarding URL and restart the backend. The MCP endpoint is `https://your-domain.ngrok-free.dev/mcp/`.

A raw GET may return `400 Missing session ID`; that is expected before an MCP session is initialized.

### 4. Frontend

```bash
cd frontend

# Install dependencies (already done if you ran create-next-app)
npm install

# Start dev server
npm run dev
```

The frontend runs at **http://localhost:3000**.

---

## Voice Test

Start the backend, ngrok, and frontend. Then click the microphone button and try these in one session:

1. `Sugar becha 40 rupaye mein`
2. `Ramesh ko 100 rupaye udhaar diya`
3. `Aaj ka summary batao`

The browser console logs Agora state transitions, transcripts, remote audio publication, and playback. The backend logs MCP `CallToolRequest` and the executed tool result.

## Text Test Flow

| You type | What happens |
|----------|-------------|
| `500g sugar becha 40 rupaye mein` | LLM calls `log_sale` → sale logged → Khata refreshes |
| `Ramesh ko 200 rupaye udhaar diya` | LLM calls `log_credit(given)` → Ramesh appears in ledger |
| `Ramesh ne 100 rupaye wapas diye` | LLM calls `log_credit(repaid)` → Ramesh's balance drops to ₹100 |
| `Ramesh ka kitna baaki hai?` | LLM calls `get_customer_balance` → shows ₹100 baaki |
| `Aaj ka summary batao` | LLM calls `get_daily_summary` → shows sales count + total + udhaar |

---

## Backend API Reference

### `POST /api/chat`
```json
Request:  { "message": "string", "history": [{"role": "user|assistant", "content": "string"}] }
Response: { "reply": "string", "action": "sale_logged|credit_logged|balance_checked|summary_fetched|null" }
```

### `GET /api/summary`
```json
{ "date": "2025-01-15", "sale_count": 5, "total_sales": 340.0, "total_outstanding": 500.0 }
```

### `GET /api/credit`
```json
[{ "customer_name": "Ramesh", "balance": 100.0 }, ...]
```

---

## Design Notes

The UI is themed around a real **khata (ledger) notebook**:
- **Palette**: cream paper (`#F5F0E8`) · deep indigo ink (`#1E2B5E`) · marigold amounts (`#E8A020`) · ledger green (`#2D7A4F`)
- **Typography**: Playfair Display for headings (shop-sign feel) · Inter for body with tabular numerals
- **Texture**: CSS `repeating-linear-gradient` ruled lines on credit rows

---

## Security

- Keep `backend/.env` and `frontend/.env.local` local; both are ignored by Git.
- Use `backend/.env.example` only as a placeholder template.
- Never commit API keys, Agora secrets, Cartesia keys, or `backend/dukaan.db`.
- If a key is exposed, revoke and rotate it immediately in the provider dashboard.
- Use HTTPS for any public MCP endpoint.

---

## Troubleshooting

**`GROQ_API_KEY` not set error** → Make sure `.env` exists in `backend/` with the key.

**CORS error in browser** → Backend must be running on port 8000. Check `uvicorn` is up.

**`dukaan.db` locked** → Close any SQLite browser tools that have the file open.

**Tailwind styles missing** → The project uses Tailwind v4's CSS-first mode. No `tailwind.config.js` needed. Ensure `@import "tailwindcss"` is at the top of `globals.css`.

## License

No license has been selected yet. Add a license before accepting external contributions or distributing the project publicly.
