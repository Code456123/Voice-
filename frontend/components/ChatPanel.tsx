"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  KeyboardEvent,
  FormEvent,
} from "react";
import { fetchBackendHealth, sendChatMessage } from "@/lib/api";
import type { ChatMessage, ActionType } from "@/types";
import { MessageBubble, TypingIndicator } from "./MessageBubble";
import { VoiceButton } from "./VoiceButton";
import { VOICE_LANGUAGES, type VoiceLanguage } from "@/lib/voice-stt";
import { speakText } from "@/lib/voice-tts";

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
 * Calls POST /api/chat, displays replies, and signals ledger updates to parent.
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
  const [connectionStatus, setConnectionStatus] = useState<
    "checking" | "connected" | "setup" | "offline"
  >("checking");
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>("hi-IN");
  const [manualFallback, setManualFallback] = useState(false);
  const [manualCustomer, setManualCustomer] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualType, setManualType] = useState<"given" | "repaid">("given");
  const [conversationId, setConversationId] = useState("default");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const typedSpeechRef = useRef<AbortController | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speakingTypedReply, setSpeakingTypedReply] = useState(false);

  useEffect(() => {
    let active = true;
    const checkConnection = async () => {
      try {
        const health = await fetchBackendHealth();
        if (active) {
          setConnectionStatus(health.chat_configured ? "connected" : "setup");
        }
      } catch {
        if (active) setConnectionStatus("offline");
      }
    };
    void checkConnection();
    const timer = window.setInterval(() => void checkConnection(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(
    () => () => {
      typedSpeechRef.current?.abort();
      typedSpeechRef.current = null;
    },
    []
  );

  const stopTypedSpeech = useCallback(() => {
    typedSpeechRef.current?.abort();
    typedSpeechRef.current = null;
    setSpeechError(null);
    setSpeakingTypedReply(false);
  }, []);

  useEffect(() => {
    const storageKey = "dukaan-saathi-conversation-id";
    const storedId = window.sessionStorage.getItem(storageKey);
    const id = storedId ?? window.crypto.randomUUID();
    if (!storedId) window.sessionStorage.setItem(storageKey, id);
    setConversationId(id);
  }, []);

  /** Add a transcript line from the voice session into the chat list. */
  const addTranscriptMessage = useCallback(
    (role: "user" | "assistant", text: string) => {
      const msg: ChatMessage = {
        id: globalThis.crypto.randomUUID(),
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
    async (text: string): Promise<boolean> => {
      const trimmed = text.trim();
      if (!trimmed || loading || sendingRef.current) return false;
      stopTypedSpeech();
      sendingRef.current = true;

      const userMsg: ChatMessage = {
        id: globalThis.crypto.randomUUID(),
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
        const { reply, action } = await sendChatMessage(
          trimmed,
          history,
          conversationId,
          voiceLanguage,
          globalThis.crypto.randomUUID()
        );

        const asstMsg: ChatMessage = {
          id: globalThis.crypto.randomUUID(),
          role: "assistant",
          content: reply,
          timestamp: new Date(),
        };

        setMessages((prev) => [...prev, asstMsg]);

        if (action) {
          onAction(action);
          setSpeechError(null);
          const speechController = new AbortController();
          typedSpeechRef.current = speechController;
          setSpeakingTypedReply(true);
          void speakText(reply, voiceLanguage, speechController.signal)
            .catch((reason: unknown) => {
              if (
                !(reason instanceof DOMException && reason.name === "AbortError")
              ) {
                setSpeechError("Saved, but the voice confirmation could not be played.");
                console.error("Could not speak saved chat result:", reason);
              }
            })
            .finally(() => {
              if (typedSpeechRef.current === speechController) {
                typedSpeechRef.current = null;
                setSpeakingTypedReply(false);
              }
            });
        }
        return true;
      } catch (err) {
        const statusCode =
          err instanceof Error
            ? Number(err.message.match(/Chat API error (\d+)/)?.[1])
            : 0;
        const errMsg: ChatMessage = {
          id: globalThis.crypto.randomUUID(),
          role: "assistant",
          content: statusCode === 503
            ? err instanceof Error && err.message.includes("GROQ_API_KEY")
              ? "Chat setup nahi hai. Backend mein GROQ_API_KEY configure karke restart karein."
              : err instanceof Error
                ? err.message.replace(/^Chat API error \d+:\s*/, "")
                : "Chat service abhi available nahi hai."
            : statusCode === 429
              ? "Groq ki rate limit ya quota poori ho gayi hai. Kuch der baad try karein."
              : err instanceof Error && err.message.includes("timed out")
                ? err.message
                : statusCode === 502
                  ? "AI service abhi jawab nahi de rahi. Thodi der baad dobara try karein."
                  : err instanceof Error && err.message.startsWith("Chat API error")
                    ? err.message.replace(/^Chat API error \d+:\s*/, "")
                    : "Chat request nahi pahunchi. Backend connection check karein.",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, errMsg]);
        console.error(err);
        return false;
      } finally {
        sendingRef.current = false;
        setLoading(false);
        // Refocus textarea
        requestAnimationFrame(() => textareaRef.current?.focus());
      }
    },
    [conversationId, loading, messages, onAction, stopTypedSpeech, voiceLanguage]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const submitManualEntry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(manualAmount);
    if (!manualCustomer.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const message =
      manualType === "given"
        ? `${manualCustomer.trim()} ko ${amount} rupaye udhaar diya`
        : `${manualCustomer.trim()} ne ${amount} rupaye wapas diye`;
    if (await send(message)) {
      setManualFallback(false);
      setManualCustomer("");
      setManualAmount("");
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
              style={{
                color: connectionStatus === "connected"
                  ? "var(--khata-green)"
                  : connectionStatus === "setup"
                    ? "var(--khata-marigold)"
                    : "#9A2D20",
              }}
            >
              {connectionStatus === "connected" && "● Backend connected — aapka dukaan saathi hazir hai"}
              {connectionStatus === "checking" && "● Backend check ho raha hai…"}
              {connectionStatus === "setup" && "● Backend connected — chat setup needed"}
              {connectionStatus === "offline" && "● Backend unavailable — connection check karein"}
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

      {/* ── Voice controls ─────────────────────────────────────── */}
      <div
        className="flex flex-shrink-0 items-center justify-center gap-5 border-t px-4 py-3"
        style={{ borderColor: "var(--khata-border)" }}
      >
        <VoiceButton
          history={messages}
          language={voiceLanguage}
          conversationId={conversationId}
          disabled={loading}
          onBusyChange={setLoading}
          onVoiceStart={stopTypedSpeech}
          onAction={onAction}
          onTranscript={addTranscriptMessage}
          onManualFallback={() => setManualFallback(true)}
        />
        <label className="flex flex-col gap-1 text-xs font-medium" style={{ color: "var(--khata-muted)" }}>
          Voice language
          <select
            value={voiceLanguage}
            onChange={(event) => setVoiceLanguage(event.target.value as VoiceLanguage)}
            className="rounded-lg px-3 py-2 text-sm outline-none"
            style={{
              background: "var(--khata-card)",
              border: "1px solid var(--khata-border)",
              color: "var(--khata-ink)",
            }}
          >
            {VOICE_LANGUAGES.map(({ code, label }) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      {speechError && (
        <p role="alert" className="px-4 pb-2 text-center text-xs text-red-800">
          {speechError}
        </p>
      )}
      {speakingTypedReply && (
        <p role="status" className="px-4 pb-2 text-center text-xs text-slate-600">
          Speaking saved confirmation… Tap the microphone to interrupt.
        </p>
      )}

      {manualFallback && (
        <form
          onSubmit={submitManualEntry}
          className="flex flex-shrink-0 flex-wrap items-end gap-2 px-4 pb-3"
          aria-label="Manual ledger entry"
        >
          <label className="flex min-w-32 flex-1 flex-col gap-1 text-xs">
            Customer
            <input
              required
              value={manualCustomer}
              onChange={(event) => setManualCustomer(event.target.value)}
              className="rounded-lg border px-3 py-2 text-sm"
              style={{ background: "var(--khata-card)", borderColor: "var(--khata-border)" }}
            />
          </label>
          <label className="flex w-28 flex-col gap-1 text-xs">
            Amount (₹)
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={manualAmount}
              onChange={(event) => setManualAmount(event.target.value)}
              className="rounded-lg border px-3 py-2 text-sm"
              style={{ background: "var(--khata-card)", borderColor: "var(--khata-border)" }}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Entry
            <select
              value={manualType}
              onChange={(event) => setManualType(event.target.value as "given" | "repaid")}
              className="rounded-lg border px-3 py-2 text-sm"
              style={{ background: "var(--khata-card)", borderColor: "var(--khata-border)" }}
            >
              <option value="given">Udhaar given</option>
              <option value="repaid">Payment received</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
            style={{ background: "var(--khata-ink)", color: "var(--khata-paper)" }}
          >
            Save entry
          </button>
        </form>
      )}

      {/* ── Text input row ──────────────────────────────────────── */}
      <div
        className="flex-shrink-0 px-4 pb-3"
      >
        <div
          className="flex items-end gap-2 rounded-2xl px-4 py-2 shadow-sm"
          style={{
            background: "var(--khata-card)",
            border: "1px solid var(--khata-border)",
          }}
        >
          {/* Text input */}
          <textarea
            ref={textareaRef}
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type your message… (Enter to send)"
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
          Enter ↵ = send · Shift+Enter = new line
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
