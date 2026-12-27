"""Types shared by every engine module.

The engine deliberately has no "demo" outcome. Sample data lives only in the desktop
renderer, so nothing the engine returns can be a scripted result.
"""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict


class Model(BaseModel):
    """Base for all API and configuration models: unknown fields are errors."""

    model_config = ConfigDict(extra="forbid")


class SupportStatus(StrEnum):
    """How mature a capability is, independent of whether it is installed."""

    PRODUCTION_READY = "production_ready"
    EXPERIMENTAL = "experimental"
    PLANNED = "planned"
    UNAVAILABLE = "unavailable"


class Readiness(StrEnum):
    """Whether a capability can run on this computer right now."""

    READY = "ready"
    NEEDS_MODEL = "needs_model"
    NEEDS_RECORDINGS = "needs_recordings"
    NO_PROVIDER = "no_provider"


class Capability(StrEnum):
    SPEECH_RECOGNITION = "speech_recognition"
    SPEECH_SYNTHESIS = "speech_synthesis"
    SIGN_RECOGNITION = "sign_recognition"
    SIGN_TO_TEXT = "sign_to_text"
    TEXT_TO_SIGN = "text_to_sign"
    SIGN_GENERATION = "sign_generation"


class OutcomeStatus(StrEnum):
    OK = "ok"
    UNCERTAIN = "uncertain"
    UNAVAILABLE = "unavailable"


class Reason(StrEnum):
    """Machine-readable explanation for any outcome that is not plainly OK."""

    # Nothing can run
    UNKNOWN_LANGUAGE = "unknown_language"
    NO_PROVIDER = "no_provider"
    MODEL_NOT_INSTALLED = "model_not_installed"
    NO_RECORDINGS = "no_recordings"
    NO_PHRASE_MATCH = "no_phrase_match"
    PROVIDER_FAILED = "provider_failed"
    EMPTY_INPUT = "empty_input"
    # Something ran, but a person should confirm it
    LOW_CONFIDENCE = "low_confidence"
    TOO_SHORT = "too_short"
    REPETITIVE_OUTPUT = "repetitive_output"
    IMPLAUSIBLE_RATE = "implausible_rate"
    LANGUAGE_NOT_SUPPORTED = "language_not_supported"
    LANGUAGE_MISMATCH = "language_mismatch"
    SIMILAR_PHRASES_ONLY = "similar_phrases_only"
    SOURCE_NOT_CONFIRMED = "source_not_confirmed"
    POOR_TRACKING = "poor_tracking"
    NOT_IN_LIST = "not_in_list"
    NO_TEXT_IN_LANGUAGE = "no_text_in_language"


class EngineError(Exception):
    """An expected failure that the API reports with a stable code."""

    def __init__(self, code: str, message: str, http_status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status
