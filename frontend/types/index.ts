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
  credit_given_today: number;
  payments_received_today: number;
}

export interface CreditEntry {
  customer_name: string;
  balance: number;
  balance_limit: number;
}

export interface LedgerTransaction {
  id: number;
  type: "sale" | "credit_given" | "payment_received";
  customer_name: string | null;
  item: string | null;
  quantity: string | null;
  amount: number;
  transaction_type: "given" | "repaid" | null;
  created_at: string;
  note: string | null;
}

export interface CustomerHistory {
  status: "ok";
  customer_name: string;
  balance: number;
  balance_limit: number;
  transactions: Array<{
    id: number;
    customer_name: string;
    type: "credit_given" | "payment_received";
    amount: number;
    transaction_type: "given" | "repaid";
    note: string | null;
    created_at: string;
  }>;
}
