# Dukaan Saathi

**A voice-first digital khata for small Indian shops.** Dukaan Saathi helps shopkeepers record sales and udhaar, track customer balances, and ask everyday business questions in a familiar conversational way.

> The application is in beta. It is designed for local development and is not ready to be exposed publicly without authentication, deployment hardening, and a backup strategy.

## The problem

Many small shops track sales, credit, and repayments in paper notebooks. Finding a customer's balance or reviewing recent activity takes time, and handwritten records can be difficult to keep consistent.

## Project vision

Dukaan Saathi aims to make routine shop bookkeeping easier through a simple chat interface that supports both typing and speech. The assistant should use the shop's actual ledger for business facts and should only record a transaction when the owner clearly asks.

## Features

- Text and browser voice input use the same FastAPI chat and ledger workflow.
- Records sales, credit given, and repayments in separate SQLite tables.
- Shows customer balances and transaction histories; supports customer name matching and clarification for ambiguous names.
- Answers supported business questions from ledger data, including total outstanding, largest debtor, daily summaries, payment-customer count, and monthly/previous-calendar-week totals.
- Never counts a credit entry as a sale in reports.
- Supports Hindi number words and common Hindi/Hinglish/English shopkeeper requests.
- Requires confirmation for high-value sales/credit and for undoing the latest credit entry.
- Uses request IDs and database idempotency records to protect against duplicate writes when the same chat request is replayed.
- Refreshes the khata panel after successful chat actions.
- Provides Sarvam Bulbul text-to-speech, Edge TTS fallback, and browser speech synthesis fallback.
- Includes optional demo data for local testing.

## Voice capabilities

Speech recognition uses the browser Web Speech API; it is not a separate AI assistant. The transcript and selected language are submitted to the same `/api/chat` endpoint used by typed messages. Microphone support and recognition accuracy depend on the browser, device, permissions, and network.

The interface offers Hindi/Hinglish, Marathi, English (India), Tamil, Telugu, Bengali, Gujarati, Kannada, and Malayalam selections. Text-to-speech has configured voice mappings for these languages. Intent and business-query routing is strongest for Hindi, Hinglish, and English; native-language understanding is not equally complete for every selection. Language detection is explicit, not automatic.

## AI and ledger workflow

1. The frontend submits a typed message or recognized transcript, conversation history, request ID, and selected response language.
2. The FastAPI backend classifies the request and calls Groq for chat/tool selection when configured.
3. Read tools fetch factual answers from SQLite. Write tools validate the requested action, customer, amount, and confirmations before updating the database.
4. Successful writes return the verified database result to the chat and trigger a dashboard refresh.
5. The frontend displays the text response. For voice interaction it requests speech audio; TTS failure does not undo a successful ledger operation.

Ordinary conversation does not need ledger tools. Business facts are only reported when a relevant database tool supplies the result. A repeated request ID is intended for replaying the same logical request, not for issuing a new transaction.

## Customer management and reports

Customer records are maintained in SQLite and are associated with credit transactions. The application supports customer balance, history, recent transactions, and balance limits.

The database has separate `sales` and `credit_transactions` tables. Reports therefore keep sales, credit given, and repayments separate. Current reports include daily summaries, total positive outstanding balances, the largest debtor, the number of distinct customers who paid today, this month, and the previous Monday-through-Sunday calendar week. Reports use the records actually present in the local database; an empty or newly created database will not contain shop history.

## Technology

| Area | Technology |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| Backend | FastAPI, Python |
| Chat and tool selection | Groq |
| Persistence | SQLite |
| Speech input | Browser Web Speech API |
| Primary speech output | Sarvam Bulbul REST API |
| Speech output fallbacks | Edge TTS, then browser speech synthesis |

## Architecture

```mermaid
flowchart LR
    U[Shopkeeper] -->|typed text or speech| F[Next.js frontend]
    F -->|transcript, language, request ID| A[FastAPI]
    A --> G[Groq chat and tool selection]
    G -->|read/write tool calls| L[Ledger tools]
    L --> D[(SQLite: sales, customers, credit)]
    D -->|verified results| A
    A -->|chat response| F
    F -->|TTS request for voice replies| A
    A --> S[Sarvam Bulbul]
    S -. fallback .-> E[Edge TTS]
    E -. fallback .-> B[Browser speech synthesis]
    F -->|refresh after action| A
```

The final diagram arrow represents frontend dashboard refreshes through the backend's read APIs; the browser does not connect to SQLite directly.

## Repository layout

```text
backend/
  main.py             FastAPI routes, Groq chat/tool loop, request validation
  db.py               SQLite schema, initialization, and connection helpers
  tools.py            Ledger operations and database-backed reports
  number_words.py     Hindi number-word normalization
  voice_tts.py        Sarvam Bulbul integration and Edge TTS fallback
  seed_demo.py        Optional repeatable demo data
  tests/              Backend unit tests (provider calls are mocked)
  requirements.txt    Python dependencies
  .env.example        Backend configuration template
frontend/
  app/                Landing page, chat/khata app, customer history
  components/         Chat, voice controls, and ledger dashboard
  lib/                API client and speech adapters
  types/              Shared frontend types
  .env.example        Optional frontend API URL template
  package.json        Frontend scripts and dependencies
```

## Requirements

- Python 3.10 or later
- Node.js 20.9 or later and npm
- A Groq API key for AI chat and assistant-led actions
- A Sarvam API key for primary TTS (Edge TTS and browser speech are fallbacks)
- A browser that supports the Web Speech API for speech recognition

The API keys are optional for starting the backend, but Groq chat will report that it is not configured without `GROQ_API_KEY`. The app uses a local SQLite database created automatically at `backend/dukaan.db`.

## Setup

### Backend

From the repository root in PowerShell:

```powershell
if (-not (Test-Path .venv)) { python -m venv .venv }
& .\.venv\Scripts\Activate.ps1
Set-Location .\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
python -m pip install -r requirements.txt
```

Open `backend/.env` locally and set the needed values. The example contains placeholders only. Do not commit `.env` or send its contents to anyone.

Start the backend from the `backend` directory:

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend

In another PowerShell terminal, from the repository root:

```powershell
Set-Location .\frontend
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

Open <http://localhost:3000/app>. The landing page is at <http://localhost:3000>.

## Environment variables

| Variable | Component | Required | Purpose |
|---|---|---:|---|
| `GROQ_API_KEY` | Backend | For chat/actions | Authenticates Groq chat requests |
| `SARVAM_API_KEY` | Backend | No | Enables primary Sarvam TTS; Edge TTS is the backend fallback |
| `FRONTEND_ORIGINS` | Backend | No | Comma-separated allowed browser origins; defaults to local development origins |
| `NEXT_PUBLIC_API_URL` | Frontend | No | FastAPI base URL; defaults to `http://localhost:8000` |

`NEXT_PUBLIC_` values are included in browser bundles: never put credentials in frontend environment variables. The checked-in `.env.example` files contain no working credentials.

## Run and test

Run the backend and frontend in separate terminals using the commands above. To load optional demo records, run from `backend`:

```powershell
python -m seed_demo
```

Run backend tests and Python compilation from `backend`:

```powershell
python -m unittest discover -s tests -v
python -m compileall -q main.py db.py tools.py number_words.py voice_tts.py seed_demo.py tests
```

Build the frontend from `frontend`:

```powershell
npm ci
npm run build
```

The backend tests mock Groq and TTS provider responses. They verify application behavior and fallback handling, not live API credentials, provider availability, real speech recognition, or generated audio quality. The frontend currently has no separate automated test script.

## API overview

All application API routes are served by FastAPI (default development base URL `http://localhost:8000`).

| Method and path | Purpose |
|---|---|
| `POST /api/chat` | Shared text/voice chat and tool workflow |
| `POST /api/tts` | Returns MPEG audio for supported response text/language |
| `GET /api/health` | Backend health and whether Groq is configured (not credentials) |
| `GET /api/summary` | Today's summary and outstanding balance data |
| `GET /api/credit` | Customers with non-zero outstanding balances |
| `GET /api/customers` | Customer list and balances |
| `GET /api/customers/{customer_name}/history` | Customer transaction history |
| `GET /api/transactions?limit=5` | Recent ledger transactions |

Ledger writes are made through the assistant's validated tool workflow rather than separate public write routes.

## Security and privacy

- Keep `.env`, `.env.local`, API credentials, and real SQLite data out of Git. The root `.gitignore` excludes environment files, virtual environments, generated output, and the local database.
- Do not put secrets in `NEXT_PUBLIC_*` variables, source files, screenshots, logs, or issue reports.
- The application has no user authentication or authorization. Do not expose it to the public internet or a shared network without adding access controls and reviewing deployment security.
- Development CORS defaults to local origins. Configure `FRONTEND_ORIGINS` narrowly for any deployment.
- Chat messages are sent to Groq. Speech recognition behavior depends on the browser provider; speech output can be sent to Sarvam or Edge TTS when those providers are used. Review provider privacy terms for your deployment.
- Back up the SQLite database and test with disposable data before exercising write or undo workflows.

## Current limitations

- No authentication, multi-shop tenancy, or hosted database.
- Browser speech recognition availability and language accuracy vary by browser/device.
- Intent understanding is strongest in Hindi/Hinglish/English; other configured speech languages may have weaker query/action routing.
- No automatic language detection, real-time streaming TTS, or full-duplex interruption while the model is generating.
- Live Groq/Sarvam integration, physical microphones, and browser-driven dashboard refresh require separate real-environment validation; mocked tests do not establish those behaviors.
- The local SQLite database path is fixed within the backend directory, and this setup is intended for a single local application instance.

## Future improvements

- Add authentication, user/shop separation, deployment guidance, and automated backups.
- Add browser-level end-to-end tests for voice controls and dashboard refresh.
- Expand multilingual intent and number parsing coverage with native-language evaluation.
- Add migrations and operational monitoring for hosted deployments.
- Add a secure deployment configuration and CI checks for tests, builds, and secret scanning.

## Contributing

Contributions are welcome. Before opening a pull request:

1. Keep changes focused and preserve existing ledger safety behavior.
2. Never include API keys, `.env` files, local databases, or customer data.
3. Run the backend unit tests and Python compilation.
4. Run `npm run build` in `frontend`.
5. Describe behavior changes, validation performed, and any provider tests that were mocked.
