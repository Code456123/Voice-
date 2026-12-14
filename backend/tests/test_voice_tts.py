import asyncio
import base64
import json
import os
import unittest
from unittest.mock import AsyncMock, patch
from urllib.error import HTTPError

from fastapi import HTTPException

import voice_tts
import main


class JsonResponse:
    def __init__(self, body: bytes):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def read(self):
        return self.body


class SarvamTtsTests(unittest.TestCase):
    def test_tts_endpoint_returns_mp3_audio(self):
        with patch(
            "main.synthesize_speech", new=AsyncMock(return_value=b"generated-audio")
        ) as synthesize:
            response = asyncio.run(
                main.text_to_speech(
                    main.TTSRequest(text="Namaste", language="hi-IN")
                )
            )

        self.assertEqual(response.body, b"generated-audio")
        self.assertEqual(response.media_type, "audio/mpeg")
        synthesize.assert_awaited_once_with("Namaste", "hi-IN")

    def test_tts_endpoint_reports_both_provider_failure_as_502(self):
        with (
            patch(
                "main.synthesize_speech",
                new=AsyncMock(
                    side_effect=voice_tts.TTSProviderError(
                        "Sarvam TTS and the Edge TTS fallback both failed."
                    )
                ),
            ),
            self.assertRaises(HTTPException) as raised,
        ):
            asyncio.run(
                main.text_to_speech(
                    main.TTSRequest(text="Namaste", language="hi-IN")
                )
            )

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("both failed", raised.exception.detail)

    def test_sarvam_request_supports_hindi_hinglish_english_and_marathi(self):
        cases = [
            ("hi-IN", "आपका खाता अपडेट हो गया।", "shubh_enhi_companion"),
            ("hi-IN", "Ramesh ji, aapka khata update ho gaya.", "shubh_enhi_companion"),
            ("en-IN", "Your ledger has been updated.", "simran_en_customer"),
            ("mr-IN", "तुमचे खाते अद्ययावत केले आहे.", "ritu_mr_narration"),
        ]
        encoded_audio = base64.b64encode(b"fake-mp3-audio").decode("ascii")
        response_body = json.dumps({"audios": [encoded_audio]}).encode("utf-8")

        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-only-key"}),
            patch(
                "voice_tts.urlopen",
                side_effect=lambda *args, **kwargs: JsonResponse(response_body),
            ) as urlopen,
        ):
            for language, text, speaker in cases:
                with self.subTest(language=language, text=text):
                    audio = asyncio.run(voice_tts.synthesize_speech(text, language))
                    request = urlopen.call_args.args[0]
                    payload = json.loads(request.data)
                    self.assertEqual(audio, b"fake-mp3-audio")
                    self.assertEqual(request.full_url, voice_tts.SARVAM_TTS_URL)
                    self.assertEqual(
                        request.get_header("Api-subscription-key"), "test-only-key"
                    )
                    self.assertEqual(payload["language_code"], language)
                    self.assertEqual(payload["speaker"], speaker)
                    self.assertEqual(payload["model"], "bulbul:v4-flash")
                    self.assertEqual(payload["output_audio_codec"], "mp3")
                    self.assertEqual(payload["text"], text)

    def test_malayalam_uses_v3_and_other_existing_languages_keep_v4(self):
        self.assertEqual(voice_tts.SUPPORTED_VOICES["ml-IN"].model, "bulbul:v3")
        for language in voice_tts.SUPPORTED_VOICES.keys() - {"ml-IN"}:
            with self.subTest(language=language):
                self.assertEqual(
                    voice_tts.SUPPORTED_VOICES[language].model, "bulbul:v4-flash"
                )

    def test_missing_sarvam_key_uses_edge_fallback(self):
        edge_audio = b"edge-fallback-audio"
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": ""}),
            patch(
                "voice_tts._synthesize_edge",
                new=AsyncMock(return_value=edge_audio),
            ) as edge,
        ):
            audio = asyncio.run(voice_tts.synthesize_speech("Namaste", "hi-IN"))

        self.assertEqual(audio, edge_audio)
        edge.assert_awaited_once_with("Namaste", "hi-IN")

    def test_sarvam_http_error_uses_edge_fallback(self):
        error = HTTPError(
            voice_tts.SARVAM_TTS_URL, 429, "Rate limited", hdrs=None, fp=None
        )
        edge_audio = b"edge-fallback-audio"
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-only-key"}),
            patch("voice_tts.urlopen", side_effect=error),
            patch(
                "voice_tts._synthesize_edge",
                new=AsyncMock(return_value=edge_audio),
            ) as edge,
        ):
            audio = asyncio.run(voice_tts.synthesize_speech("Namaste", "hi-IN"))

        self.assertEqual(audio, edge_audio)
        edge.assert_awaited_once_with("Namaste", "hi-IN")

    def test_temporary_sarvam_http_failure_retries_once_and_recovers(self):
        error = HTTPError(
            voice_tts.SARVAM_TTS_URL, 503, "Unavailable", hdrs=None, fp=None
        )
        response_body = json.dumps({
            "audios": [base64.b64encode(b"recovered-audio").decode("ascii")]
        }).encode("utf-8")
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-only-key"}),
            patch(
                "voice_tts.urlopen",
                side_effect=[error, JsonResponse(response_body)],
            ) as urlopen,
        ):
            audio = asyncio.run(voice_tts.synthesize_speech("Namaste", "hi-IN"))

        self.assertEqual(audio, b"recovered-audio")
        self.assertEqual(urlopen.call_count, 2)

    def test_invalid_sarvam_audio_response_uses_edge_fallback(self):
        response_body = json.dumps({"audios": [None]}).encode("utf-8")
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-only-key"}),
            patch(
                "voice_tts.urlopen",
                return_value=JsonResponse(response_body),
            ),
            patch(
                "voice_tts._synthesize_edge",
                new=AsyncMock(return_value=b"edge-audio"),
            ),
        ):
            audio = asyncio.run(voice_tts.synthesize_speech("Namaste", "hi-IN"))

        self.assertEqual(audio, b"edge-audio")

    def test_sarvam_text_over_limit_uses_edge_without_api_call(self):
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-only-key"}),
            patch("voice_tts.urlopen") as urlopen,
            patch(
                "voice_tts._synthesize_edge",
                new=AsyncMock(return_value=b"edge-audio"),
            ),
        ):
            audio = asyncio.run(
                voice_tts.synthesize_speech(
                    "a" * (voice_tts.SARVAM_MAX_TEXT_LENGTH + 1), "en-IN"
                )
            )

        self.assertEqual(audio, b"edge-audio")
        urlopen.assert_not_called()

    def test_both_providers_failing_returns_clear_provider_error(self):
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": ""}),
            patch(
                "voice_tts._synthesize_edge",
                new=AsyncMock(side_effect=RuntimeError("Edge unavailable")),
            ),
        ):
            with self.assertRaisesRegex(
                voice_tts.TTSProviderError, "both failed"
            ):
                asyncio.run(voice_tts.synthesize_speech("Namaste", "hi-IN"))


if __name__ == "__main__":
    unittest.main()
