"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchCustomers,
  fetchSummary,
  fetchTransactions,
  formatRupee,
} from "@/lib/api";
import type { CreditEntry, LedgerTransaction, SummaryData } from "@/types";

interface KhataPanelProps {
  refreshKey: number;
}

export function KhataPanel({ refreshKey }: KhataPanelProps) {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [customers, setCustomers] = useState<CreditEntry[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refreshSequence = useRef(0);

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    try {
      setError(null);
      const [nextSummary, nextCustomers, nextTransactions] = await Promise.all([
        fetchSummary(),
        fetchCustomers(),
        fetchTransactions(),
      ]);
      if (sequence === refreshSequence.current) {
        setSummary(nextSummary);
        setCustomers(nextCustomers);
        setTransactions(nextTransactions);
      }
    } catch (reason) {
      if (sequence === refreshSequence.current) {
        setError("Backend se data nahi mila. Backend chal raha hai?");
      }
      console.error(reason);
    } finally {
      if (sequence === refreshSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (refreshKey > 0) void refresh();
  }, [refreshKey, refresh]);

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <aside
      className="flex h-full flex-col overflow-hidden"
      style={{ background: "var(--khata-paper)" }}
      aria-label="Khata — Ledger Panel"
    >
      <header
        className="flex flex-shrink-0 items-center justify-between border-b px-5 py-4"
        style={{ borderColor: "var(--khata-border)" }}
      >
        <div>
          <h2
            className="text-xl font-bold tracking-tight"
            style={{ fontFamily: "var(--font-playfair), serif", color: "var(--khata-ink)" }}
          >
            खाता / Khata
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--khata-muted)" }}>
            {today}
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          aria-label="Refresh khata"
          className="rounded border px-2 py-1 text-xs"
          style={{ color: "var(--khata-muted)", borderColor: "var(--khata-rule)" }}
        >
          Refresh
        </button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {error && (
          <p
            role="alert"
            className="rounded-lg p-3 text-sm"
            style={{ background: "#FEF2E8", border: "1px solid #F4C28A", color: "#9A4A00" }}
          >
            {error}
          </p>
        )}

        <section aria-label="Today's totals">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--khata-muted)" }}>
            Aaj ka hisaab
          </h3>
          <div
            className="grid grid-cols-2 gap-3 rounded-xl p-4"
            style={{ background: "var(--khata-card)", border: "1px solid var(--khata-border)" }}
          >
            <Total label="Bikri" amount={summary?.total_sales ?? 0} />
            <Total label="Udhaar diya" amount={summary?.credit_given_today ?? 0} />
            <Total label="Payment mila" amount={summary?.payments_received_today ?? 0} />
            <div>
              <p className="text-xs" style={{ color: "var(--khata-muted)" }}>Kul baaki</p>
              <p className="amount-display text-2xl" style={{ color: "var(--khata-ink)" }}>
                {formatRupee(summary?.total_outstanding ?? 0)}
              </p>
            </div>
          </div>
          {loading && <p className="mt-2 text-sm" style={{ color: "var(--khata-muted)" }}>Loading khata…</p>}
        </section>

        <section aria-label="Last five transactions">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--khata-muted)" }}>
            Aakhri 5 entries
          </h3>
          <div
            className="overflow-hidden rounded-xl"
            style={{ background: "var(--khata-card)", border: "1px solid var(--khata-border)" }}
          >
            {transactions.length === 0 && !loading ? (
              <p className="p-4 text-sm" style={{ color: "var(--khata-muted)" }}>Abhi koi entry nahi hai.</p>
            ) : transactions.map((transaction, index) => (
              <TransactionRow
                key={`${transaction.type}-${transaction.id}`}
                transaction={transaction}
                last={index === transactions.length - 1}
              />
            ))}
          </div>
        </section>

        <section aria-label="Customer balances">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--khata-muted)" }}>
            Customers
          </h3>
          <div
            className="overflow-hidden rounded-xl"
            style={{ background: "var(--khata-card)", border: "1px solid var(--khata-border)" }}
          >
            {customers.map((customer, index) => (
              <Link
                key={customer.customer_name}
                href={`/customer/${encodeURIComponent(customer.customer_name)}`}
                className="flex items-center justify-between px-4 py-3 text-sm"
                style={{
                  color: "var(--khata-ink)",
                  borderBottom: index === customers.length - 1 ? undefined : "1px solid var(--khata-rule)",
                }}
              >
                <span className="font-semibold">{customer.customer_name}</span>
                <span className="amount-display text-lg">{formatRupee(customer.balance)}</span>
              </Link>
            ))}
            {!customers.length && !loading && (
              <p className="p-4 text-sm" style={{ color: "var(--khata-muted)" }}>Demo customers load after running the seed script.</p>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}

function Total({ label, amount }: { label: string; amount: number }) {
  return (
    <div>
      <p className="text-xs" style={{ color: "var(--khata-muted)" }}>{label}</p>
      <p className="amount-display text-2xl" style={{ color: "var(--khata-ink)" }}>
        {formatRupee(amount)}
      </p>
    </div>
  );
}

function TransactionRow({
  transaction,
  last,
}: {
  transaction: LedgerTransaction;
  last: boolean;
}) {
  const label =
    transaction.type === "sale"
      ? `Sale · ${transaction.item ?? "Item"}${transaction.quantity ? ` · ${transaction.quantity}` : ""}`
      : transaction.type === "credit_given"
        ? `Udhaar · ${transaction.customer_name}`
        : `Payment · ${transaction.customer_name}`;
  const date = new Date(transaction.created_at.replace(" ", "T")).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-3"
      style={{ borderBottom: last ? undefined : "1px solid var(--khata-rule)" }}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium" style={{ color: "var(--khata-ink)" }}>{label}</p>
        <p className="text-xs" style={{ color: "var(--khata-muted)" }}>{date}</p>
      </div>
      <span className="amount-display flex-shrink-0 text-lg" style={{ color: "var(--khata-ink)" }}>
        {formatRupee(transaction.amount)}
      </span>
    </div>
  );
}
