"""Sarvam Bulbul TTS with an Edge TTS fallback."""

import asyncio
import base64
import binascii
import json
import logging
import os
import time
from dataclasses import dataclass
from http.client import HTTPException as HttpClientError
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
SARVAM_MODEL = "bulbul:v4-flash"
SARVAM_MAX_TEXT_LENGTH = 2500
REQUEST_TIMEOUT_SECONDS = 15
EDGE_TIMEOUT_SECONDS = 20

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class VoiceConfig:
    model: str
    speaker: str
    edge_voice: str


SUPPORTED_VOICES = {
    "hi-IN": VoiceConfig(SARVAM_MODEL, "shubh_enhi_companion", "hi-IN-SwaraNeural"),
    "mr-IN": VoiceConfig(SARVAM_MODEL, "ritu_mr_narration", "mr-IN-AarohiNeural"),
    "en-IN": VoiceConfig(SARVAM_MODEL, "simran_en_customer", "en-IN-NeerjaNeural"),
    "ta-IN": VoiceConfig(SARVAM_MODEL, "gokul_ta_narration", "ta-IN-PallaviNeural"),
    "te-IN": VoiceConfig(SARVAM_MODEL, "kavitha_te_narration", "te-IN-ShrutiNeural"),
    "bn-IN": VoiceConfig(SARVAM_MODEL, "roopa_bn_conversational", "bn-IN-TanishaaNeural"),
    "gu-IN": VoiceConfig(SARVAM_MODEL, "pooja_gu_conversational", "gu-IN-DhwaniNeural"),
    "kn-IN": VoiceConfig(SARVAM_MODEL, "chaitra_kn_conversation", "kn-IN-SapnaNeural"),
    "ml-IN": VoiceConfig("bulbul:v3", "shubh", "ml-IN-SobhanaNeural"),
}


class SarvamTtsError(RuntimeError):
    """Raised when the Sarvam API cannot provide a valid audio response."""


class TTSProviderError(RuntimeError):
    """Raised when both the primary and fallback TTS providers fail."""


def _request_sarvam(text: str, language: str, api_key: str) -> bytes:
    if len(text) > SARVAM_MAX_TEXT_LENGTH:
        raise SarvamTtsError(
            f"Text exceeds Sarvam REST's {SARVAM_MAX_TEXT_LENGTH}-character limit."
        )

    voice = SUPPORTED_VOICES[language]
    request_body = json.dumps(
        {
            "text": text,
            "language_code": language,
            "model": voice.model,
            "speaker": voice.speaker,
            "output_audio_codec": "mp3",
        }
    ).encode("utf-8")
    request = Request(
        SARVAM_TTS_URL,
        data=request_body,
        headers={
            "api-subscription-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    for attempt in range(2):
        try:
            with urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
                response_body = response.read().decode("utf-8")
            break
        except HTTPError as exc:
            if attempt == 0 and exc.code in {408, 429, 500, 502, 503, 504}:
                time.sleep(0.25)
                continue
            raise SarvamTtsError(f"Sarvam TTS returned HTTP {exc.code}.") from exc
        except (URLError, TimeoutError, OSError, HttpClientError) as exc:
            if attempt == 0:
                time.sleep(0.25)
                continue
            raise SarvamTtsError("Sarvam TTS request could not be completed.") from exc
        except UnicodeDecodeError as exc:
            raise SarvamTtsError("Sarvam TTS returned a non-JSON response.") from exc
    else:
        raise SarvamTtsError("Sarvam TTS request could not be completed.")

    try:
        result = json.loads(response_body)
    except json.JSONDecodeError as exc:
        raise SarvamTtsError("Sarvam TTS returned invalid JSON.") from exc

    encoded_audios = result.get("audios") if isinstance(result, dict) else None
    if (
        not isinstance(encoded_audios, list)
        or not encoded_audios
        or any(not isinstance(encoded_audio, str) for encoded_audio in encoded_audios)
    ):
        raise SarvamTtsError("Sarvam TTS response did not contain audio.")

    try:
        audio = b"".join(
            base64.b64decode(encoded_audio, validate=True)
            for encoded_audio in encoded_audios
        )
    except (binascii.Error, ValueError) as exc:
        raise SarvamTtsError("Sarvam TTS returned invalid base64 audio.") from exc

    if not audio:
        raise SarvamTtsError("Sarvam TTS returned empty audio.")
    return audio


async def _synthesize_edge(text: str, language: str) -> bytes:
    import edge_tts

    communicate = edge_tts.Communicate(text, SUPPORTED_VOICES[language].edge_voice)
    audio = bytearray()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
    if not audio:
        raise RuntimeError("Edge TTS returned no audio.")
    return bytes(audio)


async def synthesize_speech(text: str, language: str) -> bytes:
    if language not in SUPPORTED_VOICES:
        raise ValueError(f"Unsupported TTS language: {language}")
    if not text.strip():
        raise ValueError("Text must not be empty.")

    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not api_key:
        logger.warning("SARVAM_API_KEY is not configured; using Edge TTS fallback.")
    else:
        try:
            return await asyncio.to_thread(_request_sarvam, text, language, api_key)
        except SarvamTtsError as exc:
            logger.warning("Sarvam TTS failed; using Edge TTS fallback: %s", exc)

    try:
        return await asyncio.wait_for(
            _synthesize_edge(text, language),
            timeout=EDGE_TIMEOUT_SECONDS,
        )
    except Exception as exc:
        logger.exception("Edge TTS fallback failed.")
        raise TTSProviderError(
            "Sarvam TTS and the Edge TTS fallback both failed."
        ) from exc
