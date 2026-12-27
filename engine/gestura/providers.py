"""Sign-language model providers.

Both tables are empty on purpose: no trained model with suitable data rights was available when
this was written, so Gestura cannot recognise signing yet. To add one, implement the interfaces
in `sign_recognition/base.py` and `sign_to_text/base.py`, register the factories here, and name
the provider in the language pack. docs/ADDING_MODELS.md has the full checklist.
"""

from __future__ import annotations

from .sign_recognition.base import RecognizerFactory
from .sign_to_text.base import TranslatorFactory

SIGN_RECOGNIZERS: dict[str, RecognizerFactory] = {}
SIGN_TO_TEXT_TRANSLATORS: dict[str, TranslatorFactory] = {}
