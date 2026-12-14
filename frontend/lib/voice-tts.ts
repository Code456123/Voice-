import type { VoiceLanguage } from "@/lib/voice-stt";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

function abortError(): DOMException {
  return new DOMException("Speech playback was interrupted.", "AbortError");
}

function speakWithBrowser(
  text: string,
  language: VoiceLanguage,
  signal?: AbortSignal
): Promise<void> {
  if (!("speechSynthesis" in window)) {
    return Promise.reject(new Error("Browser speech synthesis is not supported."));
  }
  if (signal?.aborted) return Promise.reject(abortError());

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  const voice = window.speechSynthesis
    .getVoices()
    .find((candidate) => candidate.lang.toLowerCase() === language.toLowerCase());
  if (voice) utterance.voice = voice;

  return new Promise((resolve, reject) => {
    const cleanup = () => signal?.removeEventListener("abort", stop);
    const stop = () => {
      window.speechSynthesis.cancel();
      cleanup();
      reject(abortError());
    };
    utterance.onend = () => {
      cleanup();
      resolve();
    };
    utterance.onerror = (event) => {
      cleanup();
      reject(new Error(`Speech playback failed: ${event.error}`));
    };
    signal?.addEventListener("abort", stop, { once: true });
    window.speechSynthesis.speak(utterance);
  });
}

function playAudio(audio: HTMLAudioElement, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      signal?.removeEventListener("abort", stop);
      audio.onended = null;
      audio.onerror = null;
    };
    const stop = () => {
      audio.pause();
      cleanup();
      reject(abortError());
    };
    audio.onended = () => {
      cleanup();
      resolve();
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error("Could not play generated audio."));
    };
    signal?.addEventListener("abort", stop, { once: true });
    void audio.play().catch((error: unknown) => {
      cleanup();
      reject(error);
    });
  });
}

export async function speakText(
  text: string,
  language: VoiceLanguage,
  signal?: AbortSignal
): Promise<void> {
  let audioUrl: string | null = null;
  let audio: HTMLAudioElement | null = null;
  const requestController = new AbortController();
  const abortRequest = () => requestController.abort();
  signal?.addEventListener("abort", abortRequest, { once: true });
  const timeout = window.setTimeout(abortRequest, 60_000);
  try {
    const response = await fetch(`${API_BASE}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language }),
      signal: requestController.signal,
    });
    if (!response.ok) {
      throw new Error(`TTS API error ${response.status}`);
    }

    audioUrl = URL.createObjectURL(await response.blob());
    audio = new Audio(audioUrl);
    await playAudio(audio, signal);
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
      throw error;
    }
    console.warn("Server TTS failed; using browser speech synthesis.", error);
    await speakWithBrowser(text, language, signal);
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abortRequest);
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }
}
