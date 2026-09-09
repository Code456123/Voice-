/**
 * lib/agora-rtc.ts
 * Client-side Agora RTC helper — dynamic-imported only in browser context
 * to avoid Next.js SSR crashes (agora-rtc-sdk-ng uses browser APIs).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AgoraRTCType = any;

let _AgoraRTC: AgoraRTCType | null = null;
const playedAudioUsers = new Set<number>();

export function resetAgentAudioPlaybackState(): void {
  playedAudioUsers.clear();
}

/** Lazily import and return the AgoraRTC module (browser-only). */
async function getAgoraRTC(): Promise<AgoraRTCType> {
  if (_AgoraRTC) return _AgoraRTC;
  const mod = await import("agora-rtc-sdk-ng");
  _AgoraRTC = mod.default ?? mod;
  _AgoraRTC.setLogLevel(4); // ERROR only
  return _AgoraRTC;
}

/** Create a fresh RTC client in rtc mode. */
export async function createRTCClient() {
  const AgoraRTC = await getAgoraRTC();
  return AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
}

/**
 * Join a channel and publish the local microphone track.
 * Returns the local mic track so the caller can stop it later.
 */
export async function joinChannel(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  appId: string,
  token: string,
  channel: string,
  uid: number
// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const AgoraRTC = await getAgoraRTC();
  console.log("[Agora] Joining RTC channel", { appId, channel, uid });
  await client.join(appId, channel, token, uid);
  console.log("[Agora] RTC join resolved", { appId, channel, uid });

  const micTrack = await AgoraRTC.createMicrophoneAudioTrack({
    encoderConfig: "speech_low_quality",
    AEC: true,
    ANS: true,
    AGC: true,
  });

  await client.publish([micTrack]);
  return micTrack;
}

/** Unpublish, stop mic track, and leave the channel. */
export async function leaveChannel(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  micTrack: any
): Promise<void> {
  try {
    if (micTrack) {
      await client.unpublish([micTrack]);
      micTrack.stop();
      micTrack.close();
    }
  } catch {
    // ignore unpublish errors on cleanup
  }
  await client.leave();
}

/**
 * Subscribe to stream-message events from the Agora agent.
 * Agora Conversational AI sends transcript/text updates as stream messages.
 */
export function subscribeToTranscript(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  onMessage: (uid: number, payload: string) => void
): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client.on("stream-message", (uid: number, data: Uint8Array | any) => {
    try {
      const text =
        typeof data === "string"
          ? data
          : new TextDecoder().decode(
              data instanceof Uint8Array ? data : new Uint8Array(data)
            );
      onMessage(uid, text);
    } catch {
      // non-text message — ignore
    }
  });
}

/**
 * Auto-subscribe to agent audio when the agent publishes its track.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function subscribeToAgentAudio(client: any): void {
  client.on("user-published", async (user: any, mediaType: string) => {
    console.log(`[Agora] Remote user published ${mediaType}`, user.uid);

    try {
      await client.subscribe(user, mediaType);
      console.log(`[Agora] Subscribed to ${mediaType}`, user.uid);

      if (mediaType === "audio") {
        if (!user.audioTrack) {
          console.warn("[Agora] Audio published without an audio track", user.uid);
          return;
        }

        if (playedAudioUsers.has(user.uid)) {
          console.log("[Agora] Skipping duplicate remote audio playback", user.uid);
          return;
        }

        playedAudioUsers.add(user.uid);
        setTimeout(() => {
          try {
            user.audioTrack.play();
            console.log("[Agora] Playing remote audio", user.uid);
          } catch (error) {
            console.warn("[Agora] Remote audio play failed", user.uid, error);
          }
        }, 150);
      }
    } catch (error) {
      console.error(`[Agora] Failed to subscribe to ${mediaType}`, user.uid, error);
    }
  });
}
