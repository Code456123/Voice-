/**
 * lib/agora-api.ts
 * Backend API calls for Agora token + agent management.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface AgoraTokenResponse {
  token: string;
  app_id: string;
  channel_name: string;
  uid: number;
}

export interface AgentStartResponse {
  agent_id: string;
  status: string;
}

/** Get an Agora RTC token from our backend. */
export async function getAgoraToken(
  channel_name: string,
  uid: number
): Promise<AgoraTokenResponse> {
  console.log("[Agora] Requesting RTC token", { channel_name, uid });
  const res = await fetch(`${API_BASE}/api/agora/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel_name, uid }),
  });
  if (!res.ok) throw new Error(`Token error ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Tell the backend to start an AI agent in the given channel. */
export async function startAgoraAgent(
  channel_name: string
): Promise<AgentStartResponse> {
  const url = `${API_BASE.replace(/\/$/, "")}/api/agora/agent/start`;
  const payload = { channel_name };
  console.log("[Agora] Starting agent", { channel_name });
  console.log("[Agora] About to call agent/start", { url, payload });

  const abortController = new AbortController();
  const timeout = window.setTimeout(() => abortController.abort(), 20_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: abortController.signal,
    });
    console.log("[Agora] agent/start response status:", res.status);

    const responseText = await res.text();
    let responseBody: unknown = responseText;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      // Keep non-JSON response text available in the diagnostic log.
    }
    console.log("[Agora] agent/start response body:", responseBody);

    if (!res.ok) {
      console.error("[Agora] agent/start FAILED:", responseBody);
      throw new Error(`Agent start error ${res.status}: ${responseText}`);
    }
    return responseBody as AgentStartResponse;
  } catch (err) {
    console.error("[Agora] agent/start THREW AN ERROR:", err);
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Tell the backend to stop the AI agent in the given channel. */
export async function stopAgoraAgent(channel_name: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/agora/agent/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel_name }),
  });
  if (!res.ok) {
    console.warn(`Agent stop error ${res.status}: ${await res.text()}`);
  }
}
