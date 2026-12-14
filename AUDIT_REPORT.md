# Dukaan Saathi — Voice Agent Audit Report

**Report date:** 15 December 2026
**Project:** Voice-first khata (credit ledger) app for kirana shopkeepers
**Status:** Audit, targeted improvements, and available automated checks completed

## 1. Executive summary

Dukaan Saathi is a local-first khata app with a voice interface. The repository does **not** contain the Murf, LiveKit, Deepgram, or Gemini integrations mentioned in the audit request. The providers actually present are Groq for chat/tool calling, the browser Web Speech API for speech recognition, and Sarvam Bulbul TTS with Edge TTS and browser speech fallbacks.

The existing provider choices and SQLite ledger tools were retained. The reliability fixes address unbounded conversation context, blocking provider calls, writes whose truthful confirmation depended on a second provider call, duplicate writes on request replay, SQLite contention, and unreliable dashboard refreshes. Both typed and transcribed messages use the same chat/tool workflow. TTS failure does not invalidate a saved ledger action.

## 2. Architecture and technology

### Request flow

1. The browser's Web Speech API transcribes speech using the selected language; typed text skips only this step.
2. Both typed text and the transcript are sent to the same FastAPI `/api/chat` endpoint with a bounded recent history.
3. Groq may invoke the existing ledger tools. Writes are persisted and return a database-derived result without requiring another Groq response.
4. The response is shown in chat. Spoken turns and successful typed ledger actions are sent to `/api/tts`.
5. Sarvam Bulbul REST TTS returns MP3 audio; Edge TTS and then browser `speechSynthesis` are fallbacks. TTS errors leave the written result visible.

This is a request/response voice flow, not a continuous audio stream. The language is selected by the user; automatic language detection is not implemented.

### Installed stack versions observed

| Area | Technology |
|---|---|
| Backend validation runtime | Python 3.13.1 |
| AI and validation | Groq 1.7.0, Pydantic 2.13.5 |
| Speech output | Sarvam Bulbul v4 Flash REST API; edge-tts 7.3.1 fallback |
| Data | SQLite, stored in `backend/dukaan.db` |
| Frontend | Node 22.19.0, npm 10.9.3, Next.js 16.5.1, React 19.2.8, TypeScript 5.9.3 |

### Important files

| File | Purpose |
|---|---|
| `backend/main.py` | FastAPI endpoints, Groq chat/tool loop, request validation, health check |
| `backend/tools.py` | Ledger and customer operations exposed to the assistant |
| `backend/db.py` | SQLite schema, connection helpers, and migrations |
| `backend/voice_tts.py` | Isolated Sarvam Bulbul provider, speaker mapping, and Edge TTS fallback |
| `backend/number_words.py` | Hindi number-word parsing |
| `backend/seed_demo.py` | Seeds demo customers and transactions |
| `backend/tests/test_tools.py` | Backend tests for ledger and chat-tool behavior |
| `backend/tests/test_voice_tts.py` | TTS request, fallback, and `/api/tts` response tests |
| `frontend/lib/voice-stt.ts` | Browser speech-recognition adapter |
| `frontend/lib/voice-tts.ts` | Calls `/api/tts` and falls back to browser speech |
| `frontend/components/VoiceButton.tsx` | Microphone control and listening/thinking/speaking states |
| `frontend/components/ChatPanel.tsx` | Chat UI, language selector, and backend status |
| `frontend/components/KhataPanel.tsx` | Today's totals, recent transactions, and customers |
| `frontend/app/customer/[name]/page.tsx` | Customer balance and transaction history |
| `README.md` | Setup and project information |

## 3. Voice pipeline audit

### Speech recognition (STT)

- Uses the browser's Web Speech API; it does not call Deepgram, Whisper, Google Cloud STT, or another project-configured STT API.
- Recognition is isolated in `frontend/lib/voice-stt.ts`.
- Hindi/Hinglish is the default selection. Marathi, English-India, Tamil, Telugu, Bengali, Gujarati, Kannada, and Malayalam are selectable.
- Recognition language is selected explicitly. The app does not automatically identify the spoken language.
- Hinglish can be spoken with Hindi selected, but recognition quality depends on the browser and device.

### Speech synthesis (TTS)

- Uses Sarvam's official `POST /text-to-speech` REST API through `backend/voice_tts.py` and the `/api/tts` endpoint. The API key is read from `backend/.env` as `SARVAM_API_KEY`.
- Uses `bulbul:v4-flash` with documented speakers for Hindi/Hinglish, English, Marathi, and the other currently offered v4 languages. Malayalam uses `bulbul:v3`, whose documented language support includes Malayalam.
- Requests `mp3`; Sarvam's JSON/base64 audio response is decoded by the backend. Missing credentials, API failures, or text beyond the REST limit trigger Edge TTS fallback; if both backend providers fail, the frontend can use browser speech synthesis.
- This implementation uses Sarvam's non-streaming REST API. Sarvam documents HTTP-stream and WebSocket options, but neither is implemented here.
- The frontend TTS adapter is `frontend/lib/voice-tts.ts`.
- Sarvam model support, language codes, speaker names, MP3 REST response format, and the separately documented streaming APIs were checked against the [official API reference](https://docs.sarvam.ai/api-reference/text-to-speech/convert) and [voice catalog](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices).
- If the TTS request fails, the frontend falls back to `window.speechSynthesis`.
- This is generated audio playback, not a low-latency streaming voice connection.

Selected Sarvam models and speakers:

| UI language | Model | Speaker |
|---|---|---|
| Hindi / Hinglish (`hi-IN`) | `bulbul:v4-flash` | `shubh_enhi_companion` |
| English-India (`en-IN`) | `bulbul:v4-flash` | `simran_en_customer` |
| Marathi (`mr-IN`) | `bulbul:v4-flash` | `ritu_mr_narration` |
| Bengali (`bn-IN`) | `bulbul:v4-flash` | `roopa_bn_conversational` |
| Gujarati (`gu-IN`) | `bulbul:v4-flash` | `pooja_gu_conversational` |
| Kannada (`kn-IN`) | `bulbul:v4-flash` | `chaitra_kn_conversation` |
| Tamil (`ta-IN`) | `bulbul:v4-flash` | `gokul_ta_narration` |
| Telugu (`te-IN`) | `bulbul:v4-flash` | `kavitha_te_narration` |
| Malayalam (`ml-IN`) | `bulbul:v3` | `shubh` |

### Parsing and actions

- Groq's tool loop calls backend ledger functions; it is not just free-form text pretending to save data.
- Hindi number words such as “paanch sau”, “pachas”, and “doshe” have focused parsing tests.
- Credit and payment operations, customer balances/history, daily totals, recent transactions, undo, and balance-limit operations are connected to SQLite.
- Total positive outstanding balances, top debtor, distinct customer payment counts, this-month totals, and previous-calendar-week totals now use read-only queries over the existing SQLite tables.
- Sales are already stored separately in `sales`; credits and repayments are in `credit_transactions`. Reports keep these totals distinct, so no database schema change is needed for the requested sales/credit/payment reports.
- Unknown customer balance/history queries return "not found" instead of presenting a fabricated zero balance.
- Similar customer matches are surfaced for clarification instead of silently choosing a customer.
- Missing amounts are not guessed; large amounts require confirmation. Undo also requires confirmation.

## 4. Feature checklist

| Feature | Status | Notes |
|---|---|---|
| Large main microphone button and voice states | DONE | Listening, thinking, speaking, and errors are represented in the voice UI. |
| Spoken credit/sale entry and payment received | DONE | Uses the `/api/chat` tool loop and ledger operations. |
| Spoken response and on-screen confirmation | DONE | Voice replies and successful typed ledger actions are spoken; the written result remains if audio fails. |
| Natural conversation and shop suggestions | DONE | Greetings/advice use Groq without ledger tools; unrelated requests are politely redirected. |
| Intent separation and write safety | DONE | Business queries are read-only; write tools require a clear action intent and current or explicit clarification details. |
| Language selector for STT and TTS | DONE | Selection is passed through the voice pipeline. |
| Automatic language identification | MISSING | Language is user-selected, not inferred automatically. |
| Today's totals and last five transactions | DONE | Displayed on the khata panel. |
| Total outstanding / top debtor | DONE | Calculated from positive customer balances in SQLite. |
| Today's credit, payments, sales, and payment-customer count | DONE | Each metric uses its own actual sales or credit/payment records. |
| Monthly and previous-week reports | DONE | Reports use this calendar month and the previous Monday-through-Sunday week; sales/credit/payments stay separate. |
| Customer balance and history page | DONE | Customer route handles encoded/Unicode names. |
| Contextual customer follow-ups | DONE | Recent chat context supports follow-ups such as "Aur Mohan ka?"; write details are reused only when answering a pending clarification. |
| Per-customer balance limit and warning | DONE | Default limit is 2000; change and warning are available through ledger tools. |
| Undo last credit | DONE | Confirmation is required before deletion. |
| Similar-name clarification | DONE | Candidate matches are returned for clarification. |
| Confirm amounts above 1000 | DONE | Confirmation gate is implemented for high-value entries. |
| Ask again when amount is missing | DONE | The amount is not guessed. |
| Manual text entry after voice failures | DONE | Manual chat input is available; microphone errors are surfaced. |
| Noise/accent robustness | PARTIAL | Recognition is delegated to the browser; no custom noise suppression or accent model exists. |
| Demo customers and entries | DONE | Available through `backend/seed_demo.py`; the running app showed seeded data. |
| LiveKit, VAD, continuous streaming, barge-in while generating | MISSING | These capabilities are not part of the current architecture. |

## 5. Problems found and improvements made

- **Requested provider mismatch:** Murf, LiveKit, Deepgram, and Gemini code/dependencies are absent. The app keeps Groq and Web Speech; Sarvam Bulbul is now the primary TTS, with Edge TTS fallback.
- **Unbounded chat context:** The frontend previously sent the full growing history. Context is capped to the latest 20 messages on the client and server.
- **Unclear intent/tool use:** The assistant prompt did not explicitly separate ordinary conversation from ledger operations. Greetings/advice and unclear/unrelated messages now run without ledger tools; business queries receive read-only tools, and business facts require a database-tool result.
- **Missing business reports:** Monthly/previous-week summaries, total positive outstanding, largest debtor, and today's distinct payment-customer count did not have dedicated queries; these are now backed by SQLite reads.
- **Ambiguous contextual writes:** Older message history could supply an amount or customer to a new write. New writes require current details, except a value directly answering the immediately preceding clarification.
- **Unknown customer lookups:** Read queries could return a zero balance for a name with no record. Balance/history/limit lookups now report not-found instead.
- **Blocking provider call:** Synchronous Groq SDK work could block FastAPI's event loop; it now runs in a worker thread.
- **Unbounded provider waits and fragile fallback:** Groq, Sarvam, Edge TTS, and frontend requests now have deadlines; temporary provider failures receive limited retries. Edge TTS is imported lazily so an unavailable optional fallback does not prevent chat startup.
- **Misleading post-write failure:** A database write could succeed before a later model response failed, leaving the user unsure whether it saved. Successful writes now return the verified SQLite result directly, and TTS runs independently of the write.
- **Duplicate writes on retries:** Ledger operations and chat responses now use request/idempotency keys; replays of the same logical request do not create another credit, payment, sale, or undo.
- **SQLite concurrency and read consistency:** Connections use WAL, a busy timeout, foreign-key enforcement, immediate write transactions, and snapshot reads for multi-query summaries.
- **Unreliable dashboard refresh:** Refresh is triggered by successful chat actions, including repeated identical actions; periodic five-second polling was removed.
- **Voice/resource lifecycle:** Recognition and audio requests have bounded lifetimes and clean up listeners, object URLs, and playback when interrupted or unmounted.
- **Input safety:** Chat roles and request sizes/history are validated and bounded; the client cannot supply arbitrary system-role history.
- **Language consistency:** The selected response language is included in chat instructions and propagated to TTS.
- **Ledger safety:** Missing amounts and ambiguous customer matches do not create writes; high-value writes and undo require confirmation. Hindi/Hinglish number words, including Devanagari digits/words, are parsed.
- **Destructive action safety:** Undo is confirmation-gated and idempotent.
- **Voice UX:** Microphone permission/recognition errors are explicit, spoken output can be interrupted, and backend connection status is visible.
- **Unicode names:** Customer route names are decoded correctly; exact names are prioritized before alias matching.
- **Misleading UI claims:** Unsupported stock/supplier, automatic-language, and “live” claims were corrected.
- **Dependency security:** Next.js was upgraded to 16.5.1; the final npm audit reported zero vulnerabilities.

## 6. Security, privacy, and remaining limitations

- The API has **no authentication**. Localhost-oriented CORS is not authentication; add access control before exposing the service publicly.
- `GROQ_API_KEY` is required for Groq chat; `SARVAM_API_KEY` is read by the backend from `backend/.env`; `NEXT_PUBLIC_API_URL` is optional and defaults to `http://localhost:8000`. Only variable names are listed here; secret values are intentionally omitted.
- Chat text is sent to Groq. Speech text is sent to Sarvam when configured, or to Edge TTS during fallback; browser speech recognition behavior depends on the browser provider. Review these providers' privacy terms before production use.
- Real microphone accuracy, accents, and permission behavior vary by browser/device. No physical microphone test was performed.
- Provider behavior tests use mocks. The frontend has no configured unit-test runner; it was validated with a production build. No live Groq or Sarvam request was made, so model availability, account quota, real network behavior, and generated audio quality remain unverified.
- There is no continuous streaming, VAD, automatic language detection, or full-duplex interruption while the model is generating.
- The app has no Murf/LiveKit/Deepgram/Gemini SDK versions to compatibility-check because those dependencies are not installed.

## 7. Validation results

- Backend unit tests: **56 passed**.
- Python compilation: **passed**.
- Next.js production build (including TypeScript): **passed**.
- A mocked browser API check did not complete successfully, so dashboard refresh after a transaction has not been independently verified in a browser. No real ledger write was made during browser checks.
- Sarvam model, language codes, speaker names, MP3 REST format, and documented streaming options checked against the official Sarvam API docs.
- Mocked Sarvam request tests cover Hindi, Hinglish, English, and Marathi payloads/speakers; fallback tests cover missing credentials, HTTP 429, invalid audio, text-length limits, retry recovery, and both providers failing.
- Groq tests cover authentication, quota/rate-limit, model-not-found, connection failure, request recovery, and tool-loop exhaustion.
- Ledger tests cover credit, payment, balance, daily totals, customer history, confirmation-protected undo, total balances, top debtor, payment-customer counts, date-bounded reports, sales/credit separation, intent gating, contextual follow-ups, Hindi number parsing, ambiguity/missing amounts, and duplicate/concurrent request protection.
- Not covered: live provider integration, physical microphone capture, real-world STT accuracy, or successful browser-driven dashboard refresh.

## 8. Run locally

Backend, in PowerShell:

```powershell
Set-Location .\backend
& ..\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Frontend, in a second PowerShell window:

```powershell
Set-Location .\frontend
npm run dev
```

Open `http://localhost:3000/app`. Configure `GROQ_API_KEY` and `SARVAM_API_KEY` in `backend/.env` without sharing their values. If Sarvam is not configured, Edge TTS remains available as a fallback. To run backend tests:

```powershell
Set-Location .\backend
& ..\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

## 9. Manual test checklist

Use a **disposable test ledger or a backup**, not the shop's only copy of `backend/dukaan.db`; the database path is currently fixed in `backend/db.py`. Start the backend and frontend with the commands above, then:

1. Open `/app`, allow microphone access, then test denied permission separately.
2. Select Hindi/Hinglish, Marathi, and English-India. Try one spoken and one typed action; both should use the same backend workflow.
3. Using a test customer named Rahul with a known starting balance, submit `Rahul ko 500 rupaye udhaar de do.` Verify the customer balance and recent transactions update without a manual refresh, and the typed confirmation is spoken when TTS is available.
4. Submit `Rahul ne 200 rupaye de diye.` Verify a payment entry and the reduced outstanding balance.
5. Ask `Rahul ka kitna udhaar baaki hai?`, `Aaj ka total hisaab batao`, and `Rahul ki purani entries dikhao.` Compare the responses with the dashboard and customer history.
6. Submit a similar-name command and a command with no amount; verify the app asks for clarification and creates no transaction.
7. Test a credit above ₹1,000 and `Last entry hata do.` Verify each requires confirmation before changing the ledger.
8. For a simulated timeout, do not blindly submit the same intent as a new message. Check the ledger first; only replay the exact same request ID when testing API-level idempotency.
9. Interrupt typed or voice TTS with the microphone button. If TTS fails, confirm the written action result remains visible.
10. Stop the backend and verify the UI reports the connection/request error rather than showing a successful save.

**Current local URLs:** frontend `http://localhost:3000/app`; backend `http://localhost:8000`.
