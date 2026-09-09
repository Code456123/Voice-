"use client";

/**
 * VoiceButton.tsx
 * Mic button that manages the full Agora voice call lifecycle:
 *   idle → connecting → listening → stopping → idle
 *
 * - Joins Agora RTC channel with user's mic
 * - Starts AI agent via backend
 * - Streams transcript lines back via onTranscript callback
 * - Stops agent and leaves channel on second click
 */

import { useState, useRef, useCallback, useEffect } from "react";
import type { ActionType } from "@/types";
import { getAgoraToken, startAgoraAgent, stopAgoraAgent } from "@/lib/agora-api";
import {
  createRTCClient,
  joinChannel,
  leaveChannel,
  subscribeToTranscript,
  subscribeToAgentAudio,
  resetAgentAudioPlaybackState,
} from "@/lib/agora-rtc";

type VoiceState = "idle" | "connecting" | "listening" | "stopping";

interface StreamChunkBuffer {
  total: number;
  parts: Map<number, string>;
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function decodeStreamEvent(
  raw: string,
  chunkBuffers: Map<string, StreamChunkBuffer>
): Record<string, unknown> | null {
  try {
    const directEvent = JSON.parse(raw);
    if (directEvent && typeof directEvent === "object") {
      return directEvent as Record<string, unknown>;
    }
  } catch {
    // Agora's stream protocol uses chunked base64 rather than direct JSON.
  }

  const separator = raw.indexOf("|");
  if (separator < 0) return null;

  const fields = raw.split("|");
  if (fields.length < 4) return null;

  const [messageId, chunkIndexText, totalText, ...payloadParts] = fields;
  const chunkIndex = Number.parseInt(chunkIndexText, 10);
  const total = Number.parseInt(totalText, 10);
  const payload = payloadParts.join("|");
  if (!messageId || !Number.isInteger(chunkIndex) || !Number.isInteger(total) || total < 1) {
    return null;
  }

  const buffer = chunkBuffers.get(messageId) ?? { total, parts: new Map() };
  if (buffer.total !== total) {
    chunkBuffers.delete(messageId);
    return null;
  }
  buffer.parts.set(chunkIndex, payload);
  chunkBuffers.set(messageId, buffer);
  if (buffer.parts.size !== total) return null;

  const isOneBased = Array.from({ length: total }, (_, index) => index + 1)
    .every((index) => buffer.parts.has(index));
  const startIndex = isOneBased ? 1 : 0;
  const orderedPayload = Array.from(
    { length: total },
    (_, index) => buffer.parts.get(startIndex + index)
  );
  if (orderedPayload.some((part) => part === undefined)) return null;

  chunkBuffers.delete(messageId);
  try {
    const event = JSON.parse(decodeBase64Utf8(orderedPayload.join("")));
    return event && typeof event === "object"
      ? (event as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

interface VoiceButtonProps {
  onAction: (action: ActionType) => void;
  onTranscript: (role: "user" | "assistant", text: string) => void;
}

// User's local UID — any number < 2^31, not 1000 (reserved for agent)
const AGENT_UID = 1000;
const USER_UID = (() => {
  let uid = Math.floor(Math.random() * 100000) + 1;
  while (uid === AGENT_UID) uid = Math.floor(Math.random() * 100000) + 1;
  return uid;
})();

export function VoiceButton({ onAction, onTranscript }: VoiceButtonProps) {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [agentStatus, setAgentStatus] = useState("Mic ready");

  // Refs so callbacks always see current values without re-render
  const channelRef = useRef<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clientRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const micTrackRef = useRef<any>(null);
  const chunkBuffersRef = useRef<Map<string, StreamChunkBuffer>>(new Map());

  // Clear error after 4s
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  /**
   * Decode Agora's chunked stream-message protocol and process final events.
   */
  const handleStreamMessage = useCallback(
    (uid: number, payload: string) => {
      const event = decodeStreamEvent(payload, chunkBuffersRef.current);
      if (!event) return;

      const eventType = typeof event.object === "string" ? event.object : "";
      if (eventType === "message.state") {
        const nextState = typeof event.state === "string" ? event.state : "";
        console.log("[Agora] message.state", { state: nextState, event });
        setAgentStatus(
          nextState === "listening" ? "Sun raha hoon..." :
          nextState === "thinking" ? "Soch raha hoon..." :
          nextState === "silent" ? "Chup hoon" : "Voice connected"
        );
        return;
      }

      const isUserTranscript = eventType === "user.transcription";
      const isAgentTranscript = [
        "assistant.transcription",
        "agent.transcription",
        "assistant.response",
      ].includes(eventType);
      if ((isUserTranscript || isAgentTranscript) && event.final === true) {
        const text = typeof event.text === "string" ? event.text.trim() : "";
        if (text) {
          console.log("[Agora] transcript", {
            role: isUserTranscript ? "user" : "assistant",
            text,
            event,
          });
          onTranscript(isUserTranscript ? "user" : "assistant", text);
        }
      }

      if (event.action) {
        onAction(event.action as ActionType);
      }
    },
    [onAction, onTranscript]
  );

  const startCall = useCallback(async () => {
    setState("connecting");
    setError(null);

    try {
      // Generate unique channel name for this session
      const channelName = `ds-shop-${Date.now()}`;
      channelRef.current = channelName;
      chunkBuffersRef.current.clear();
      resetAgentAudioPlaybackState();
      setAgentStatus("Connecting...");

      // Get RTC token from our backend
      const tokenData = await getAgoraToken(channelName, USER_UID);
      console.log("[Agora] Token received", {
        requestedChannel: channelName,
        tokenChannel: tokenData.channel_name,
        appId: tokenData.app_id,
        uid: USER_UID,
      });
      if (tokenData.channel_name !== channelName) {
        throw new Error(
          `Agora channel mismatch: requested ${channelName}, token ${tokenData.channel_name}`
        );
      }

      // Create Agora client and join channel
      const client = await createRTCClient();
      clientRef.current = client;

      // Wire up event handlers before joining
      subscribeToAgentAudio(client);
      subscribeToTranscript(client, handleStreamMessage);

      // Join and publish mic
      const micTrack = await joinChannel(
        client,
        tokenData.app_id,
        tokenData.token,
        channelName,
        USER_UID
      );
      micTrackRef.current = micTrack;

      // Start AI agent — non-fatal: if this fails, RTC still works
      try {
        await startAgoraAgent(channelName);
        setAgentStatus("Sun raha hoon...");
        onTranscript("assistant", "🎙️ Connected! Boliye — main sun raha hoon.");
      } catch (agentErr) {
        console.warn("Agent start failed (continuing without AI agent):", agentErr);
        onTranscript(
          "assistant",
          "⚠️ RTC connected, but AI agent start failed. Text mode use karo ya phir try karo."
        );
      }

      setState("listening");
    } catch (err) {
      console.error("Voice call start failed:", err);
      setError("Voice start nahi hua. Backend chal raha hai?");
      setState("idle");

      // Cleanup on failure
      if (clientRef.current && micTrackRef.current) {
        await leaveChannel(clientRef.current, micTrackRef.current).catch(() => {});
      }
      clientRef.current = null;
      micTrackRef.current = null;
      channelRef.current = null;
    }
  }, [handleStreamMessage, onTranscript]);

  const stopCall = useCallback(async () => {
    setState("stopping");

    try {
      if (channelRef.current) {
        await stopAgoraAgent(channelRef.current);
      }
    } catch (err) {
      console.warn("Agent stop error:", err);
    }

    try {
      await leaveChannel(clientRef.current, micTrackRef.current);
    } catch (err) {
      console.warn("Leave channel error:", err);
    }

    clientRef.current = null;
    micTrackRef.current = null;
    channelRef.current = null;
    chunkBuffersRef.current.clear();
    resetAgentAudioPlaybackState();
    setAgentStatus("Mic ready");
    setState("idle");
    onTranscript("assistant", "Call khatam hua. Text se baat jari rakh sakte ho!");
  }, [onTranscript]);

  const handleClick = useCallback(() => {
    if (state === "idle") startCall();
    else if (state === "listening") stopCall();
  }, [state, startCall, stopCall]);

  // ── Button appearance per state ──────────────────────────────────────
  const isActive = state === "listening";
  const isLoading = state === "connecting" || state === "stopping";
  const isDisabled = isLoading;

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
      <button
        onClick={handleClick}
        disabled={isDisabled}
        title={
          state === "idle" ? "Voice se baat karo (Agora AI)" :
          state === "listening" ? "Call band karo" :
          state === "connecting" ? "Connecting..." : "Band ho raha hai..."
        }
        aria-label={isActive ? "End voice call" : "Start voice call"}
        style={{
          position: "relative",
          flexShrink: 0,
          width: 36, height: 36,
          borderRadius: "50%",
          border: `2px solid ${isActive ? "var(--khata-green, #22c55e)" : "transparent"}`,
          background: isActive
            ? "rgba(34,197,94,0.15)"
            : isLoading
            ? "rgba(200,100,20,0.1)"
            : "transparent",
          color: isActive
            ? "var(--khata-green, #22c55e)"
            : isLoading
            ? "#f59e0b"
            : "var(--khata-muted, #888)",
          cursor: isDisabled ? "not-allowed" : "pointer",
          transition: "all 0.2s",
          display: "flex", alignItems: "center", justifyContent: "center",
          opacity: isDisabled ? 0.7 : 1,
        }}
      >
        {/* Pulsing ring while listening */}
        {isActive && (
          <span style={{
            position: "absolute", inset: -4,
            borderRadius: "50%",
            border: "2px solid rgba(34,197,94,0.4)",
            animation: "voicePulse 1.5s ease-out infinite",
          }} />
        )}

        {isLoading ? <SpinnerIcon /> : isActive ? <MicActiveIcon /> : <MicIcon />}
      </button>

      <span style={{ fontSize: "0.65rem", color: "var(--khata-muted, #888)", whiteSpace: "nowrap" }}>
        {agentStatus}
      </span>

      {/* Error toast */}
      {error && (
        <span style={{
          position: "absolute", bottom: "calc(100% + 6px)", left: "50%",
          transform: "translateX(-50%)",
          background: "#7f1d1d", color: "#fca5a5",
          fontSize: "0.7rem", padding: "4px 8px", borderRadius: 6,
          whiteSpace: "nowrap", pointerEvents: "none",
          zIndex: 100,
        }}>
          {error}
        </span>
      )}

      <style>{`
        @keyframes voicePulse {
          0%   { transform: scale(1);   opacity: 0.8; }
          70%  { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

// ── Icons ───────────────────────────────────────────────────────────────

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}

function MicActiveIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" fill="none" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"
      style={{ animation: "spin 1s linear infinite" }}>
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </svg>
  );
}
