export const VOICE_LANGUAGES = [
  { code: "hi-IN", label: "Hindi / Hinglish" },
  { code: "mr-IN", label: "Marathi" },
  { code: "en-IN", label: "English (India)" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
] as const;

export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]["code"];

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}

interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}

interface RecognitionErrorEvent {
  readonly error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function startSpeechRecognition(
  language: VoiceLanguage
): { result: Promise<string>; abort: () => void } {
  const browserWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const Recognition =
    browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
  if (!Recognition) {
    throw new Error(
      "Speech recognition is not supported here. Try Chrome or Edge and allow microphone access."
    );
  }

  const recognition = new Recognition();
  recognition.lang = language;
  recognition.interimResults = true;
  recognition.continuous = false;

  let finalTranscript = "";
  let settled = false;
  let rejectResult: (error: Error) => void = () => {};
  let recognitionTimeout: number | null = null;
  const cleanup = () => {
    if (recognitionTimeout !== null) {
      window.clearTimeout(recognitionTimeout);
      recognitionTimeout = null;
    }
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
  };
  const result = new Promise<string>((resolve, reject) => {
    rejectResult = reject;
    recognition.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const speechResult = event.results[index];
        if (speechResult?.isFinal) {
          finalTranscript += speechResult[0].transcript;
        }
      }
    };
    recognition.onerror = (event) => {
      settled = true;
      cleanup();
      const messages: Record<string, string> = {
        "not-allowed":
          "Microphone access is blocked. Allow microphone permission in your browser settings.",
        "service-not-allowed":
          "Speech recognition is blocked by the browser. Check microphone and site permissions.",
        "audio-capture": "No microphone was found. Connect a microphone and try again.",
        network: "Speech recognition needs an internet connection. Check your network and retry.",
        "no-speech": "I couldn't hear anything. Please speak clearly and try again.",
        aborted: "Speech recognition was stopped.",
      };
      reject(
        new Error(
          messages[event.error] ?? `Speech recognition failed (${event.error}). Please try again.`
        )
      );
    };
    recognition.onend = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (finalTranscript.trim()) {
        resolve(finalTranscript.trim());
      } else {
        reject(new Error("No speech was recognized. Please try again."));
      }
    };
  });

  try {
    recognitionTimeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      recognition.abort();
      cleanup();
      rejectResult(new Error("Speech recognition timed out. Please try again."));
    }, 30_000);
    recognition.start();
  } catch (error) {
    settled = true;
    cleanup();
    rejectResult(
      error instanceof Error ? error : new Error("Could not start speech recognition.")
    );
  }

  return {
    result,
    abort: () => {
      if (!settled) {
        settled = true;
        recognition.abort();
        cleanup();
        rejectResult(new Error("Speech recognition was stopped."));
      }
    },
  };
}
