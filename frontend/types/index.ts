// Shared TypeScript interfaces for Dukaan Saathi frontend

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

export interface ChatResponse {
  reply: string;
  action: ActionType | null;
}

export type ActionType =
  | "sale_logged"
  | "credit_logged"
  | "balance_checked"
  | "summary_fetched"
  | null;

export interface SummaryData {
  date: string;
  sale_count: number;
  total_sales: number;
  total_outstanding: number;
}

export interface CreditEntry {
  customer_name: string;
  balance: number;
}
