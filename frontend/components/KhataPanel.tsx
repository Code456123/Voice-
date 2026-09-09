"use client";

import { useEffect, useState, useCallback } from "react";
import { fetchSummary, fetchCredit, formatRupee } from "@/lib/api";
import type { SummaryData, CreditEntry, ActionType } from "@/types";

interface KhataPanelProps {
  /** Every time this changes, the panel re-fetches data */
  lastAction: ActionType;
}

/**
 * Khata (ledger) panel — shows today's sales summary and outstanding credit list.
 * Styled to evoke a real ruled-paper khata notebook.
 */
export function KhataPanel({ lastAction }: KhataPanelProps) {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [credits, setCredits] = useState<CreditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const [sum, cred] = await Promise.all([fetchSummary(), fetchCredit()]);
      setSummary(sum);
      setCredits(cred);
    } catch (e) {
      setError("Backend se data nahi mila. Backend chal raha hai?");
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Re-fetch whenever a mutating action happens
  useEffect(() => {
    if (lastAction && lastAction !== "balance_checked") {
      refresh();
    }
  }, [lastAction, refresh]);

  // MCP voice tools update the database without emitting a frontend action.
  useEffect(() => {
    const interval = window.setInterval(refresh, 3000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <aside
      className="flex flex-col h-full overflow-hidden"
      style={{ background: "var(--khata-paper)" }}
      aria-label="Khata — Ledger Panel"
    >
      {/* Panel header */}
      <header
        className="flex-shrink-0 px-5 py-4 border-b"
        style={{ borderColor: "var(--khata-border)" }}
      >
        <div className="flex items-baseline justify-between">
          <h2
            className="text-xl font-bold tracking-tight"
            style={{
              fontFamily: "var(--font-playfair), serif",
              color: "var(--khata-ink)",
            }}
          >
            खाता / Khata
          </h2>
          <button
            onClick={refresh}
            aria-label="Refresh khata"
            className="text-xs px-2 py-1 rounded transition-colors"
            style={{
              color: "var(--khata-muted)",
              border: "1px solid var(--khata-rule)",
            }}
            onMouseEnter={(e) =>
              ((e.target as HTMLElement).style.color = "var(--khata-ink)")
            }
            onMouseLeave={(e) =>
              ((e.target as HTMLElement).style.color = "var(--khata-muted)")
            }
          >
            ↻ Refresh
          </button>
        </div>
        <p
          className="text-xs mt-0.5"
          style={{ color: "var(--khata-muted)" }}
        >
          {today}
        </p>
      </header>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {error && (
          <div
            className="rounded-lg p-3 text-sm"
            style={{
              background: "#FEF2E8",
              border: "1px solid #F4C28A",
              color: "#9A4A00",
            }}
          >
            {error}
          </div>
        )}

        {/* ── Today's Summary Card ─────────────────────────────── */}
        <section aria-label="Today's Sales Summary">
          <h3
            className="text-xs font-semibold uppercase tracking-widest mb-2"
            style={{ color: "var(--khata-muted)" }}
          >
            Aaj ki Bikri
          </h3>
          <div
            className="rounded-xl p-4"
            style={{
              background: "var(--khata-card)",
              border: "1px solid var(--khata-border)",
            }}
          >
            {loading ? (
              <SummarySkeletons />
            ) : summary ? (
              <div className="space-y-3">
                {/* Total sales amount */}
                <div className="flex items-baseline justify-between">
                  <span
                    className="text-sm"
                    style={{ color: "var(--khata-muted)" }}
                  >
                    Kul Vikri
                  </span>
                  <span
                    className="text-2xl amount-display"
                    style={{ color: "var(--khata-ink)" }}
                  >
                    {formatRupee(summary.total_sales)}
                  </span>
                </div>
                {/* Divider rule */}
                <div
                  className="h-px w-full"
                  style={{ background: "var(--khata-rule)" }}
                />
                {/* Sale count */}
                <div className="flex items-center justify-between">
                  <span
                    className="text-sm"
                    style={{ color: "var(--khata-muted)" }}
                  >
                    Transactions
                  </span>
                  <span
                    className="text-lg font-bold amount-display"
                    style={{ color: "var(--khata-green)" }}
                  >
                    {summary.sale_count}
                  </span>
                </div>
                {/* Outstanding */}
                <div className="flex items-center justify-between">
                  <span
                    className="text-sm"
                    style={{ color: "var(--khata-muted)" }}
                  >
                    Total Udhaar
                  </span>
                  <span
                    className="text-lg amount-display"
                    style={{ color: "var(--khata-marigold)" }}
                  >
                    {formatRupee(summary.total_outstanding)}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* ── Udhaar List ───────────────────────────────────────── */}
        <section aria-label="Outstanding Credit List">
          <h3
            className="text-xs font-semibold uppercase tracking-widest mb-2"
            style={{ color: "var(--khata-muted)" }}
          >
            Udhaar Baaki
          </h3>

          {loading ? (
            <CreditSkeletons />
          ) : credits.length === 0 ? (
            <div
              className="rounded-xl p-5 text-center"
              style={{
                background: "var(--khata-card)",
                border: "1px solid var(--khata-border)",
              }}
            >
              <p className="text-2xl mb-1">🙏</p>
              <p
                className="text-sm"
                style={{ color: "var(--khata-muted)" }}
              >
                Koi udhaar baaki nahi!
              </p>
            </div>
          ) : (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: "var(--khata-card)",
                border: "1px solid var(--khata-border)",
              }}
            >
              {credits.map((entry, i) => (
                <CreditRow key={entry.customer_name} entry={entry} index={i} total={credits.length} />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Footer note */}
      <footer
        className="flex-shrink-0 px-5 py-3 text-center text-xs border-t"
        style={{
          borderColor: "var(--khata-rule)",
          color: "var(--khata-muted)",
        }}
      >
        Phase 2 mein voice aayegi 🎙️
      </footer>
    </aside>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function CreditRow({
  entry,
  index,
  total,
}: {
  entry: CreditEntry;
  index: number;
  total: number;
}) {
  // Derive initials for avatar
  const initials = entry.customer_name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // Colour intensity based on rank (first = most owed)
  const intensity = Math.max(0.3, 1 - index / Math.max(total - 1, 1));

  return (
    <div
      className="ledger-row flex items-center gap-3 px-4 py-3 animate-fade-slide"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      {/* Rank number */}
      <span
        className="text-xs w-4 text-right flex-shrink-0"
        style={{ color: "var(--khata-muted)" }}
      >
        {index + 1}
      </span>

      {/* Customer avatar */}
      <div
        className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold"
        style={{
          background: `rgba(30, 43, 94, ${intensity * 0.15 + 0.08})`,
          color: "var(--khata-ink)",
        }}
      >
        {initials}
      </div>

      {/* Name */}
      <div className="flex-1 min-w-0">
        <p
          className="text-sm font-semibold truncate"
          style={{ color: "var(--khata-ink)" }}
        >
          {entry.customer_name}
        </p>
        <p
          className="text-xs"
          style={{ color: "var(--khata-muted)" }}
        >
          {entry.balance > 0 ? "Udhaar baaki" : "Aage diya"}
        </p>
      </div>

      {/* Amount */}
      <span
        className="flex-shrink-0 text-base amount-display font-bold"
        style={{
          color:
            entry.balance > 0
              ? "var(--khata-marigold)"
              : "var(--khata-green)",
        }}
      >
        {formatRupee(entry.balance)}
      </span>
    </div>
  );
}

function SummarySkeletons() {
  return (
    <div className="space-y-3 animate-pulse">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-5 rounded"
          style={{ background: "var(--khata-rule)", opacity: 0.6 }}
        />
      ))}
    </div>
  );
}

function CreditSkeletons() {
  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        background: "var(--khata-card)",
        border: "1px solid var(--khata-border)",
      }}
    >
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="ledger-row flex items-center gap-3 px-4 py-3 animate-pulse"
        >
          <div
            className="w-8 h-8 rounded-full flex-shrink-0"
            style={{ background: "var(--khata-rule)" }}
          />
          <div className="flex-1 space-y-1">
            <div
              className="h-3 rounded w-24"
              style={{ background: "var(--khata-rule)" }}
            />
            <div
              className="h-2 rounded w-16"
              style={{ background: "var(--khata-rule)", opacity: 0.5 }}
            />
          </div>
          <div
            className="h-4 rounded w-12"
            style={{ background: "var(--khata-rule)" }}
          />
        </div>
      ))}
    </div>
  );
}
