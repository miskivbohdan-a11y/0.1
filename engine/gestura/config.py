"""Process configuration, read once from environment variables set by the desktop shell."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True, slots=True)
class EngineConfig:
    data_dir: Path
    packs_dir: Path
    token: str
    """Bearer token for the renderer."""
    admin_token: str
    """Bearer token for the desktop main process; required by calls that take file paths."""
    allowed_origins: tuple[str, ...] = ("app://gestura",)
    num_threads: int = field(default_factory=lambda: min(4, max(1, (os.cpu_count() or 2) - 1)))

    @property
    def models_dir(self) -> Path:
        return self.data_dir / "models"

    @property
    def user_packs_dir(self) -> Path:
        return self.data_dir / "language-packs"

    @property
    def user_phrases_dir(self) -> Path:
        return self.data_dir / "phrases"

    @property
    def phrase_models_dir(self) -> Path:
        return self.data_dir / "sign-models"

    @classmethod
    def from_env(cls) -> EngineConfig:
        token = os.environ.get("GESTURA_ENGINE_TOKEN", "")
        admin = os.environ.get("GESTURA_ENGINE_ADMIN_TOKEN", "")
        if len(token) < 32 or len(admin) < 32 or token == admin:
            raise SystemExit(
                "GESTURA_ENGINE_TOKEN and GESTURA_ENGINE_ADMIN_TOKEN must be set to two "
                "different random values of at least 32 characters."
            )
        origins = os.environ.get("GESTURA_ALLOWED_ORIGINS", "app://gestura")
        return cls(
            data_dir=Path(os.environ.get("GESTURA_DATA_DIR", _REPO_ROOT / ".gestura-data")),
            packs_dir=Path(os.environ.get("GESTURA_PACKS_DIR", _REPO_ROOT / "language-packs")),
            token=token,
            admin_token=admin,
            allowed_origins=tuple(o.strip() for o in origins.split(",") if o.strip()),
        )
