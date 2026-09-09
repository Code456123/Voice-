"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  KeyboardEvent,
} from "react";
import { sendChatMessage } from "@/lib/api";
import type { ChatMessage, ActionType } from "@/types";
import { MessageBubble, TypingIndicator } from "./MessageBubble";
import { VoiceButton } from "./VoiceButton";

interface ChatPanelProps {
  onAction: (action: ActionType) => void;
}

const WELCOME_CONTENT =
  "Namaste! 🙏 Main Dukaan Saathi hoon.\n\nAap mujhse baat kar sakte hain:\n• Sale log karne ke liye — \"500g sugar becha 40 rupaye mein\"\n• Udhaar ke liye — \"Ramesh ko 200 rupaye udhaar diya\"\n• Balance check karne ke liye — \"Ramesh ka kitna baaki hai?\"\n• Summary ke liye — \"Aaj ka summary batao\"";

const EXAMPLE_PROMPTS = [
  "500g sugar becha ₹40 mein",
  "Ramesh ko ₹200 udhaar diya",
  "Ramesh ne ₹100 wapas diye",
  "Aaj ka summary batao",
];

/**
 * Chat panel — message list + input row.
 * Calls POST /api/chat, streams replies, signals ledger updates to parent.
 */
export function ChatPanel({ onAction }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => ([
    {
      id: "welcome",
      role: "assistant" as const,
      content: WELCOME_CONTENT,
      timestamp: new Date(),
    },
  ]));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /** Add a transcript line from the voice session into the chat list. */
  const addTranscriptMessage = useCallback(
    (role: "user" | "assistant", text: string) => {
      const msg: ChatMessage = {
        id: `voice-${Date.now()}-${Math.random()}`,
        role,
        content: text,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, msg]);
    },
    []
  );

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Auto-grow textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  }, [input]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || loading) return;

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: trimmed,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        // History: all messages except welcome and the one just sent
        const history = messages.filter((m) => m.id !== "welcome");
        const { reply, action } = await sendChatMessage(trimmed, history);

        const asstMsg: ChatMessage = {
          id: `asst-${Date.now()}`,
          role: "assistant",
          content: reply,
          timestamp: new Date(),
        };

        setMessages((prev) => [...prev, asstMsg]);

        if (action) {
          onAction(action);
        }
      } catch (err) {
        const errMsg: ChatMessage = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            "Kuch problem ho gayi. Backend chal raha hai? (localhost:8000)",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, errMsg]);
        console.error(err);
      } finally {
        setLoading(false);
        // Refocus textarea
        requestAnimationFrame(() => textareaRef.current?.focus());
      }
    },
    [loading, messages, onAction]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  return (
    <section
      className="flex flex-col h-full overflow-hidden"
      style={{ background: "var(--khata-paper)" }}
      aria-label="Chat with Dukaan Saathi"
    >
      {/* ── Header ─────────────────────────────────────────────── */}
      <header
        className="flex-shrink-0 px-5 py-4 border-b"
        style={{ borderColor: "var(--khata-border)" }}
      >
        <div className="flex items-center gap-3">
          {/* Logo mark */}
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-base font-bold flex-shrink-0 shadow-sm"
            style={{
              background: "var(--khata-ink)",
              color: "var(--khata-paper)",
              fontFamily: "var(--font-playfair), serif",
            }}
          >
            DS
          </div>
          <div>
            <h1
              className="text-lg font-bold leading-none"
              style={{
                fontFamily: "var(--font-playfair), serif",
                color: "var(--khata-ink)",
              }}
            >
              Dukaan Saathi
            </h1>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--khata-green)" }}
            >
              ● Online — aapka dukaan saathi hazir hai
            </p>
          </div>
        </div>
      </header>

      {/* ── Message list ───────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        {loading && <TypingIndicator />}
        <div ref={messagesEndRef} />
      </div>

      {/* ── Quick prompt chips ──────────────────────────────────── */}
      {messages.length <= 1 && !loading && (
        <div className="flex-shrink-0 px-4 pb-2">
          <p
            className="text-xs mb-2 font-medium"
            style={{ color: "var(--khata-muted)" }}
          >
            Kuch ideas:
          </p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => send(prompt)}
                className="text-xs px-3 py-1.5 rounded-full transition-all duration-150"
                style={{
                  background: "var(--khata-card)",
                  border: "1px solid var(--khata-border)",
                  color: "var(--khata-ink)",
                }}
                onMouseEnter={(e) => {
                  (e.target as HTMLElement).style.background =
                    "var(--khata-ink)";
                  (e.target as HTMLElement).style.color = "var(--khata-paper)";
                  (e.target as HTMLElement).style.borderColor =
                    "var(--khata-ink)";
                }}
                onMouseLeave={(e) => {
                  (e.target as HTMLElement).style.background =
                    "var(--khata-card)";
                  (e.target as HTMLElement).style.color = "var(--khata-ink)";
                  (e.target as HTMLElement).style.borderColor =
                    "var(--khata-border)";
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Input row ──────────────────────────────────────────── */}
      <div
        className="flex-shrink-0 px-4 py-3 border-t"
        style={{ borderColor: "var(--khata-border)" }}
      >
        <div
          className="flex items-end gap-2 rounded-2xl px-4 py-2 shadow-sm"
          style={{
            background: "var(--khata-card)",
            border: "1px solid var(--khata-border)",
          }}
        >
          {/* Mic button — Agora voice call */}
          <VoiceButton
            onAction={onAction}
            onTranscript={addTranscriptMessage}
          />

          {/* Text input */}
          <textarea
            ref={textareaRef}
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type karo ya mic se bolo… (Enter to send)"
            rows={1}
            disabled={loading}
            className="flex-1 resize-none bg-transparent outline-none text-sm leading-relaxed py-1.5 placeholder:opacity-50"
            style={{
              color: "var(--khata-ink)",
              fontFamily: "var(--font-inter), sans-serif",
              maxHeight: "120px",
            }}
          />

          {/* Send button */}
          <button
            onClick={() => send(input)}
            disabled={!input.trim() || loading}
            id="send-button"
            aria-label="Send message"
            className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-all duration-150 disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              background:
                input.trim() && !loading
                  ? "var(--khata-ink)"
                  : "var(--khata-rule)",
              color:
                input.trim() && !loading
                  ? "var(--khata-paper)"
                  : "var(--khata-muted)",
            }}
          >
            <SendIcon />
          </button>
        </div>

        <p
          className="text-xs text-center mt-2 opacity-50"
          style={{ color: "var(--khata-muted)" }}
        >
          🎙️ Mic = voice · Enter ↵ = text · Shift+Enter = new line
        </p>
      </div>
    </section>
  );
}

// ── Icon components ──────────────────────────────────────────────────────────


function SendIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}
