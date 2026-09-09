"use client";

import { useState } from "react";
import { ChatPanel } from "@/components/ChatPanel";
import { KhataPanel } from "@/components/KhataPanel";
import type { ActionType } from "@/types";

/**
 * Dukaan Saathi — App page (chat + khata, accessible at /app)
 * Two-panel layout: Chat (left) | Khata ledger (right)
 */
export default function AppPage() {
  const [lastAction, setLastAction] = useState<ActionType>(null);

  return (
    <div
      className="flex flex-col"
      style={{ height: "100dvh", overflow: "hidden", background: "var(--khata-paper)" }}
    >
      {/* Mobile top bar */}
      <header
        className="flex-shrink-0 flex items-center justify-between px-4 py-2 md:hidden"
        style={{ background: "var(--khata-ink)" }}
      >
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold"
            style={{
              background: "var(--khata-marigold)",
              color: "var(--khata-dark)",
              fontFamily: "var(--font-playfair), serif",
            }}
          >
            DS
          </div>
          <span
            className="text-sm font-bold"
            style={{ fontFamily: "var(--font-playfair), serif", color: "var(--khata-paper)" }}
          >
            Dukaan Saathi
          </span>
        </div>
        <a
          href="/"
          className="text-xs px-3 py-1 rounded-full"
          style={{
            background: "rgba(245,240,232,0.1)",
            color: "rgba(245,240,232,0.6)",
            border: "1px solid rgba(245,240,232,0.15)",
          }}
        >
          ← Home
        </a>
      </header>

      {/* Two-panel layout */}
      <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        {/* LEFT: Chat */}
        <div
          className="flex flex-col overflow-hidden md:w-[58%]"
          style={{ height: "60dvh", borderBottom: "1px solid var(--khata-border)" }}
        >
          {/* Desktop header */}
          <div
            className="hidden md:flex flex-shrink-0 items-center gap-3 px-5 py-3"
            style={{ background: "var(--khata-ink)" }}
          >
            <div
              className="w-8 h-8 rounded-lg flex-shrink-0 flex items-center justify-center text-sm font-bold"
              style={{
                background: "var(--khata-marigold)",
                color: "var(--khata-dark)",
                fontFamily: "var(--font-playfair), serif",
              }}
            >
              DS
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className="text-base font-bold"
                style={{ fontFamily: "var(--font-playfair), serif", color: "var(--khata-paper)" }}
              >
                Dukaan Saathi
              </span>
              <span
                className="text-xs px-1.5 py-0.5 rounded-full"
                style={{ background: "rgba(232,160,32,0.2)", color: "var(--khata-marigold)" }}
              >
                Beta
              </span>
            </div>
            <a
              href="/"
              className="ml-auto text-xs transition-opacity hover:opacity-100 opacity-50"
              style={{ color: "var(--khata-paper)" }}
            >
              ← Back to Home
            </a>
          </div>
          <div className="flex-1 overflow-hidden">
            <ChatPanel onAction={setLastAction} />
          </div>
        </div>

        {/* RIGHT: Khata */}
        <div
          className="flex flex-col flex-1 overflow-hidden md:w-[42%]"
          style={{ borderLeft: "1px solid var(--khata-border)" }}
        >
          <KhataPanel lastAction={lastAction} />
        </div>
      </div>

      <style>{`
        @media (min-width: 768px) {
          .flex-col.overflow-hidden.md\\:w-\\[58\\%\\] { height: 100% !important; border-bottom: none !important; }
        }
      `}</style>
    </div>
  );
}
