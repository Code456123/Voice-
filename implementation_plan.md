# Agora Conversational AI Integration — Phase 2

## Overview
Wire real-time voice into Dukaan Saathi using Agora RTC + Conversational AI Engine.
The existing text-chat tool-calling flow (sales, udhaar, summary) stays intact — voice is a second
input path that calls the **same** underlying DB functions.

---

## Architecture

```
Browser (agora-rtc-sdk-ng)
  ├── publishes mic audio → Agora RTC channel
  └── subscribes to agent audio ← Agora RTC channel

Agora Cloud
  ├── STT (Hindi+English)
  ├── LLM via Groq (same key)
  └── TTS back to user

Agora agent → POST /api/agora/tool-call (webhook) → FastAPI → tools.py → SQLite
```

> [!IMPORTANT]
> Agora's Conversational AI Engine calls our backend via a **webhook** when the LLM wants to execute a function.
> We expose `POST /api/agora/tool-call` that dispatches via the **same** `TOOL_DISPATCH` dict — zero code duplication.

---

## Open Questions

> [!IMPORTANT]
> **Customer ID / Customer Secret** — the `.env` has placeholder values `your_customer_id` / `your_customer_secret`.
> These are required to call Agora's Conversational AI REST API. Get them from:
> Agora Console → Project → RESTful API → Generate Customer ID & Secret.
> Token generation and RTC work without them, but **agent start/stop will fail** until they're filled in.

> [!IMPORTANT]
> **Webhook URL** — Agora needs a publicly reachable URL to call `POST /api/agora/tool-call`.
> For hackathon/local demo: run `ngrok http 8000`, then add `TOOL_WEBHOOK_URL=https://xxxx.ngrok.io` to `.env`.
> Without this, function-calling (sales log, udhaar) won't work over voice.

---

## Proposed Changes

### Backend

#### [MODIFY] [main.py](file:///c:/Prashant%20Work/SIH%20proj/VOICEAGENT/backend/main.py)
Add after existing endpoints:

1. **`POST /api/agora/token`** — `RtcTokenBuilder.build_token_with_uid()`, 3600s expiry, returns `{token, app_id, channel_name, uid}`
2. **`POST /api/agora/agent/start`** — calls Agora REST API with Basic Auth, passes LLM config (Groq), tool definitions, webhook URL, system prompt. Returns `{agent_id, status}`. Stores session in memory dict.
3. **`POST /api/agora/agent/stop`** — calls Agora REST API to stop agent. Returns `{status: "stopped"}`.
4. **`POST /api/agora/tool-call`** — webhook Agora calls mid-conversation. Receives `{tool_name, parameters}`, dispatches via `TOOL_DISPATCH`, returns result JSON.

---

### Frontend

#### [NEW] `frontend/lib/agora.ts`
Client-side RTC helpers (dynamic import to avoid SSR):
- `joinChannel(appId, channel, token, uid)` → join + publish mic
- `leaveChannel()` → unpublish + leave
- `onStreamMessage(cb)` → subscribe to transcript data events

#### [NEW] `frontend/components/VoiceButton.tsx`
Full state machine mic button:
```
idle → connecting → listening → stopping → idle
```
- Pulsing green ring while `listening`
- On transcript events → calls `onTranscript(role, text)` to add to chat

#### [MODIFY] [ChatPanel.tsx](file:///c:/Prashant%20Work/SIH%20proj/VOICEAGENT/frontend/components/ChatPanel.tsx)
- Replace disabled mic `<button>` with `<VoiceButton onAction={onAction} onTranscript={...} />`
- Transcript messages from voice appear in chat list as normal bubbles
- Text input remains fully functional alongside voice

---

## Verification Plan

### Automated
- `pip show agora-token-builder` ✅ (already installed)
- `POST /api/agora/token` returns a valid token string

### Manual (after Customer ID + ngrok setup)
- Say "sugar becha 50 rupaye mein" → sale appears in khata within 3s
- Say "Ramesh ko 100 udhaar diya" → credit entry confirmed
- Say "aaj ka summary batao" → agent reads back correct numbers
- End call → restart → works without leftover state

---

## Files Summary

| File | Action |
|------|--------|
| `backend/main.py` | MODIFY — add 4 Agora endpoints |
| `frontend/lib/agora.ts` | NEW |
| `frontend/components/VoiceButton.tsx` | NEW |
| `frontend/components/ChatPanel.tsx` | MODIFY — enable mic, wire transcript |
