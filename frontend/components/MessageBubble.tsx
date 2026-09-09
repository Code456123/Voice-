"use client";

import type { ChatMessage } from "@/types";

interface MessageBubbleProps {
  message: ChatMessage;
}

/**
 * Renders a single chat message bubble in the khata ledger style.
 * User messages: deep indigo ink bg, cream text (right-aligned).
 * Assistant messages: cream card bg, indigo text (left-aligned).
 */
export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div
      className={`flex w-full animate-fade-slide ${
        isUser ? "justify-end" : "justify-start"
      }`}
    >
      {/* Avatar — only for assistant */}
      {!isUser && (
        <div
          aria-hidden="true"
          className="flex-shrink-0 w-8 h-8 rounded-full mr-2 flex items-center justify-center text-sm font-bold"
          style={{
            background: "var(--khata-ink)",
            color: "var(--khata-paper)",
            fontFamily: "var(--font-playfair), serif",
          }}
        >
          DS
        </div>
      )}

      <div
        className="max-w-[78%] rounded-2xl px-4 py-3 shadow-sm"
        style={
          isUser
            ? {
                background: "var(--khata-user-bg)",
                color: "var(--khata-user-fg)",
                borderBottomRightRadius: "4px",
              }
            : {
                background: "var(--khata-asst-bg)",
                color: "var(--khata-asst-fg)",
                border: "1px solid var(--khata-border)",
                borderBottomLeftRadius: "4px",
              }
        }
      >
        <p
          className="text-sm leading-relaxed whitespace-pre-wrap break-words"
          style={{ fontFamily: "var(--font-inter), sans-serif" }}
        >
          {message.content}
        </p>
        <p
          className="text-xs mt-1 opacity-50 select-none"
          style={{ color: isUser ? "var(--khata-paper)" : "var(--khata-muted)" }}
        >
          {message.timestamp.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>

      {/* Avatar — only for user */}
      {isUser && (
        <div
          aria-hidden="true"
          className="flex-shrink-0 w-8 h-8 rounded-full ml-2 flex items-center justify-center text-sm font-bold"
          style={{
            background: "var(--khata-marigold)",
            color: "var(--khata-dark)",
          }}
        >
          आप
        </div>
      )}
    </div>
  );
}

/** Animated typing indicator shown while waiting for assistant response */
export function TypingIndicator() {
  return (
    <div className="flex justify-start w-full animate-fade-slide">
      <div
        aria-hidden="true"
        className="flex-shrink-0 w-8 h-8 rounded-full mr-2 flex items-center justify-center text-sm font-bold"
        style={{
          background: "var(--khata-ink)",
          color: "var(--khata-paper)",
          fontFamily: "var(--font-playfair), serif",
        }}
      >
        DS
      </div>
      <div
        className="flex items-center gap-1 px-4 py-3 rounded-2xl shadow-sm"
        style={{
          background: "var(--khata-asst-bg)",
          border: "1px solid var(--khata-border)",
          borderBottomLeftRadius: "4px",
        }}
      >
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    </div>
  );
}
