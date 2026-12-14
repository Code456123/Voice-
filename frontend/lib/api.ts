// API helper functions for Dukaan Saathi
// All calls go to the FastAPI backend running on localhost:8000

import type {
  ChatMessage,
  ChatResponse,
  CustomerHistory,
  LedgerTransaction,
  SummaryData,
  CreditEntry,
} from "@/types";
import type { VoiceLanguage } from "@/lib/voice-stt";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const READ_TIMEOUT_MS = 12_000;
const CHAT_TIMEOUT_MS = 65_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  operation: string
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === "AbortError") {
      const uncertainty =
        operation === "Chat"
          ? " The request may still have completed; check the khata before sending it again."
          : "";
      throw new Error(`${operation} request timed out.${uncertainty}`);
    }
    throw new Error(`${operation} request failed. Check the backend connection.`);
  } finally {
    window.clearTimeout(timeout);
  }
}

async function throwApiError(response: Response, operation: string): Promise<never> {
  let detail = "";
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "detail" in body) {
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    }
  } catch {
    detail = "";
  }
  throw new Error(
    `${operation} API error ${response.status}${detail ? `: ${detail}` : ""}`
  );
}

export interface BackendHealth {
  status: "ok";
  chat_configured: boolean;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  const res = await fetchWithTimeout(
    `${API_BASE}/api/health`,
    { cache: "no-store" },
    READ_TIMEOUT_MS,
    "Backend health"
  );
  if (!res.ok) await throwApiError(res, "Backend health");
  return res.json() as Promise<BackendHealth>;
}

/**
 * Send a user message to the chat endpoint.
 * history: previous messages to give the LLM context (role + content only).
 */
export async function sendChatMessage(
  message: string,
  history: ChatMessage[],
  conversationId = "default",
  responseLanguage: VoiceLanguage = "hi-IN",
  requestId = globalThis.crypto.randomUUID()
): Promise<ChatResponse> {
  const historyPayload = history.slice(-20).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const res = await fetchWithTimeout(
    `${API_BASE}/api/chat`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        history: historyPayload,
        conversation_id: conversationId,
        request_id: requestId,
        response_language: responseLanguage,
      }),
    },
    CHAT_TIMEOUT_MS,
    "Chat"
  );

  if (!res.ok) await throwApiError(res, "Chat");

  return res.json() as Promise<ChatResponse>;
}

/**
 * Fetch today's summary directly (no LLM).
 */
export async function fetchSummary(): Promise<SummaryData> {
  const res = await fetchWithTimeout(`${API_BASE}/api/summary`, { cache: "no-store" }, READ_TIMEOUT_MS, "Summary");
  if (!res.ok) await throwApiError(res, "Summary");
  return res.json() as Promise<SummaryData>;
}

/**
 * Fetch all customers with non-zero outstanding balance.
 */
export async function fetchCredit(): Promise<CreditEntry[]> {
  const res = await fetchWithTimeout(`${API_BASE}/api/credit`, { cache: "no-store" }, READ_TIMEOUT_MS, "Credit");
  if (!res.ok) await throwApiError(res, "Credit");
  return res.json() as Promise<CreditEntry[]>;
}

export async function fetchCustomers(): Promise<CreditEntry[]> {
  const res = await fetchWithTimeout(`${API_BASE}/api/customers`, { cache: "no-store" }, READ_TIMEOUT_MS, "Customers");
  if (!res.ok) await throwApiError(res, "Customers");
  return res.json() as Promise<CreditEntry[]>;
}

export async function fetchTransactions(): Promise<LedgerTransaction[]> {
  const res = await fetchWithTimeout(
    `${API_BASE}/api/transactions?limit=5`,
    { cache: "no-store" },
    READ_TIMEOUT_MS,
    "Transactions"
  );
  if (!res.ok) await throwApiError(res, "Transactions");
  return res.json() as Promise<LedgerTransaction[]>;
}

export async function fetchCustomerHistory(
  customerName: string
): Promise<CustomerHistory> {
  const res = await fetchWithTimeout(
    `${API_BASE}/api/customers/${encodeURIComponent(customerName)}/history`,
    { cache: "no-store" },
    READ_TIMEOUT_MS,
    "Customer history"
  );
  if (!res.ok) await throwApiError(res, "Customer history");
  return res.json() as Promise<CustomerHistory>;
}

/**
 * Format a rupee amount for display: ₹1,234
 */
export function formatRupee(amount: number): string {
  return (
    "₹" +
    new Intl.NumberFormat("en-IN", {
      maximumFractionDigits: 0,
    }).format(Math.abs(amount))
  );
}
