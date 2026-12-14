"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { fetchCustomerHistory, formatRupee } from "@/lib/api";
import type { CustomerHistory } from "@/types";

export default function CustomerPage() {
  const { name } = useParams<{ name: string }>();
  const customerName = useMemo(() => {
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  }, [name]);
  const [history, setHistory] = useState<CustomerHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setHistory(null);
    setError(null);
    fetchCustomerHistory(customerName)
      .then((result) => {
        if (active) setHistory(result);
      })
      .catch((reason: unknown) => {
        console.error(reason);
        if (active) {
          setError(
            reason instanceof Error && reason.message.includes("409")
              ? "Is naam se multiple customers match hote hain. Khata panel se exact customer choose karein."
              : "Customer history load nahi hui. Backend connection check karein."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [customerName]);

  return (
    <main className="min-h-full px-4 py-6 md:px-10" style={{ background: "var(--khata-paper)" }}>
      <div className="mx-auto max-w-3xl">
        <Link
          href="/app"
          className="text-sm font-semibold"
          style={{ color: "var(--khata-ink)" }}
        >
          ← Khata par wapas
        </Link>

        {error && <p role="alert" className="mt-6 text-sm text-red-800">{error}</p>}
        {!history && !error && <p className="mt-6">Loading customer history…</p>}
        {history && (
          <>
            <header
              className="mt-5 rounded-2xl p-6"
              style={{ background: "var(--khata-card)", border: "1px solid var(--khata-border)" }}
            >
              <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--khata-muted)" }}>
                Customer khata
              </p>
              <h1 className="mt-1 text-3xl font-bold" style={{ color: "var(--khata-ink)" }}>
                {history.customer_name}
              </h1>
              <p className="mt-4 text-sm" style={{ color: "var(--khata-muted)" }}>Kul baaki</p>
              <p className="amount-display text-4xl" style={{ color: "var(--khata-ink)" }}>
                {formatRupee(history.balance)}
              </p>
              <p className="mt-2 text-sm" style={{ color: "var(--khata-muted)" }}>
                Balance limit: {formatRupee(history.balance_limit)}
              </p>
            </header>

            <section className="mt-6">
              <h2 className="mb-3 text-lg font-bold" style={{ color: "var(--khata-ink)" }}>
                Transaction history
              </h2>
              <div
                className="overflow-hidden rounded-xl"
                style={{ background: "var(--khata-card)", border: "1px solid var(--khata-border)" }}
              >
                {history.transactions.length ? history.transactions.map((transaction, index) => (
                  <article
                    key={transaction.id}
                    className="flex items-center justify-between gap-4 px-4 py-4"
                    style={{
                      borderBottom: index === history.transactions.length - 1
                        ? undefined
                        : "1px solid var(--khata-rule)",
                    }}
                  >
                    <div>
                      <p className="font-semibold" style={{ color: "var(--khata-ink)" }}>
                        {transaction.type === "credit_given" ? "Udhaar diya" : "Payment received"}
                      </p>
                      <p className="text-xs" style={{ color: "var(--khata-muted)" }}>
                        {new Date(transaction.created_at.replace(" ", "T")).toLocaleString("en-IN")}
                      </p>
                      {transaction.note && (
                        <p className="mt-1 text-sm" style={{ color: "var(--khata-muted)" }}>{transaction.note}</p>
                      )}
                    </div>
                    <span className="amount-display text-xl" style={{ color: "var(--khata-ink)" }}>
                      {formatRupee(transaction.amount)}
                    </span>
                  </article>
                )) : (
                  <p className="p-5 text-sm" style={{ color: "var(--khata-muted)" }}>
                    Is customer ki abhi koi transaction history nahi hai.
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
