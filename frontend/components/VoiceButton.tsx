"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActionType, ChatMessage } from "@/types";
import { sendChatMessage } from "@/lib/api";
import {
  startSpeechRecognition,
  type VoiceLanguage,
} from "@/lib/voice-stt";
import { speakText } from "@/lib/voice-tts";

type VoiceState = "idle" | "listening" | "thinking" | "speaking";

interface VoiceButtonProps {
  history: ChatMessage[];
  language: VoiceLanguage;
  conversationId: string;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  onVoiceStart: () => void;
  onAction: (action: ActionType) => void;
  onTranscript: (role: "user" | "assistant", text: string) => void;
  onManualFallback: () => void;
}

export function VoiceButton({
  history,
  language,
  conversationId,
  disabled = false,
  onBusyChange,
  onVoiceStart,
  onAction,
  onTranscript,
  onManualFallback,
}: VoiceButtonProps) {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<{ abort: () => void } | null>(null);
  const speechAbortRef = useRef<AbortController | null>(null);
  const operationRef = useRef(0);
  const mountedRef = useRef(true);
  const failedAttemptsRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      recognitionRef.current?.abort();
      speechAbortRef.current?.abort();
    };
  }, []);

  const startVoiceEntry = useCallback(async () => {
    const operation = ++operationRef.current;
    onVoiceStart();
    onBusyChange(true);
    setError(null);
    setState("listening");

    try {
      const recognition = startSpeechRecognition(language);
      recognitionRef.current = recognition;
      const text = await recognition.result;
      recognitionRef.current = null;
      if (!mountedRef.current) return;

      onTranscript("user", text);
      setState("thinking");
      const response = await sendChatMessage(
        text,
        history.filter((message) => message.id !== "welcome"),
        conversationId,
        language
      );
      if (!mountedRef.current) return;

      onTranscript("assistant", response.reply);
      if (response.action) onAction(response.action);

      failedAttemptsRef.current = 0;
      setState("speaking");
      const speechController = new AbortController();
      speechAbortRef.current = speechController;
      try {
        await speakText(response.reply, language, speechController.signal);
      } catch (speechError) {
        if (
          mountedRef.current &&
          !(speechError instanceof DOMException && speechError.name === "AbortError")
        ) {
          setError("Reply audio could not be played.");
          console.error("Could not speak chat reply:", speechError);
        }
      } finally {
        if (speechAbortRef.current === speechController) {
          speechAbortRef.current = null;
        }
      }
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : "Voice request failed.";
      if (mountedRef.current && message !== "Speech recognition was stopped.") {
        setError(message);
        failedAttemptsRef.current += 1;
        if (failedAttemptsRef.current >= 2) {
          onManualFallback();
          void speakText("Maaf kijiye, dobara boliye", "hi-IN").catch(
            (speechError: unknown) => console.error("Could not speak voice fallback prompt:", speechError)
          );
        }
      }
    } finally {
      if (operationRef.current === operation) {
        recognitionRef.current = null;
        if (mountedRef.current) setState("idle");
        onBusyChange(false);
      }
    }
  }, [conversationId, history, language, onAction, onBusyChange, onManualFallback, onTranscript, onVoiceStart]);

  const handleClick = useCallback(() => {
    if (state === "listening") {
      recognitionRef.current?.abort();
      return;
    }
    if (state === "speaking") {
      speechAbortRef.current?.abort();
      void startVoiceEntry();
      return;
    }
    if (state === "idle" && !disabled) {
      void startVoiceEntry();
    }
  }, [disabled, startVoiceEntry, state]);

  const statusText = {
    idle: "Tap to speak",
    listening: "Listening — tap to stop",
    thinking: "Thinking…",
    speaking: "Speaking — tap to interrupt",
  }[state];

  return (
    <div className="flex flex-col items-center gap-2" aria-live="polite">
      <button
        type="button"
        onClick={handleClick}
        disabled={(disabled && state === "idle") || state === "thinking"}
        aria-label={statusText}
        aria-pressed={state === "listening"}
        className="relative flex h-20 w-20 items-center justify-center rounded-full shadow-md transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-70"
        style={{
          background:
            state === "listening" ? "var(--khata-green)" : "var(--khata-ink)",
          color: "var(--khata-paper)",
          boxShadow:
            state === "listening"
              ? "0 0 0 8px rgba(45,122,79,0.18)"
              : "0 4px 14px rgba(30,43,94,0.24)",
        }}
      >
        {state === "thinking" ? <SpinnerIcon /> : <MicIcon />}
      </button>
      <span className="text-xs font-medium" style={{ color: "var(--khata-muted)" }}>
        {statusText}
      </span>
      {error && (
        <p
          role="alert"
          className="max-w-xs text-center text-xs"
          style={{ color: "#9A2D20" }}
        >
          {error}
        </p>
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
      className="animate-spin"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
