// API helper functions for Dukaan Saathi
// All calls go to the FastAPI backend running on localhost:8000

import type { ChatMessage, ChatResponse, SummaryData, CreditEntry } from "@/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/**
 * Send a user message to the chat endpoint.
 * history: previous messages to give the LLM context (role + content only).
 */
export async function sendChatMessage(
  message: string,
  history: ChatMessage[]
): Promise<ChatResponse> {
  const historyPayload = history.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history: historyPayload }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Chat API error ${res.status}: ${detail}`);
  }

  return res.json() as Promise<ChatResponse>;
}

/**
 * Fetch today's summary directly (no LLM).
 */
export async function fetchSummary(): Promise<SummaryData> {
  const res = await fetch(`${API_BASE}/api/summary`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Summary API error ${res.status}`);
  return res.json() as Promise<SummaryData>;
}

/**
 * Fetch all customers with non-zero outstanding balance.
 */
export async function fetchCredit(): Promise<CreditEntry[]> {
  const res = await fetch(`${API_BASE}/api/credit`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Credit API error ${res.status}`);
  return res.json() as Promise<CreditEntry[]>;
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
