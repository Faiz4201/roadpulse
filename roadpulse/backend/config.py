"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import List

from dotenv import load_dotenv

ON_VERCEL = os.getenv("VERCEL") == "1"
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_list(value: str | None, default: List[str]) -> List[str]:
    if not value:
        return default
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    """Centralized RoadPulse backend settings."""
    serve_frontend: bool = field(default_factory=lambda: _parse_bool(os.getenv("SERVE_FRONTEND")))

    # Runtime mode
    demo_mode: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("DEMO_MODE"), default=True)
        or not (os.getenv("SUPABASE_URL") and os.getenv("SUPABASE_SERVICE_ROLE_KEY"))
    )
    public_base_url: str = field(
        default_factory=lambda: (os.getenv("PUBLIC_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL") or ("" if ON_VERCEL else "http://localhost:8000")).rstrip("/")
    )
    cors_origins: List[str] = field(
        default_factory=lambda: _parse_list(
            os.getenv("CORS_ORIGINS"),
            [
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:4173",
                "http://127.0.0.1:4173",
            ],
        )
    )
    dedup_radius_meters: float = field(
        default_factory=lambda: float(os.getenv("DEDUP_RADIUS_METERS", "20"))
    )

    # Local storage paths (used in DEMO_MODE)
    local_storage_dir: Path = field(
        default_factory=lambda: Path("/tmp/roadpulse") if ON_VERCEL else BASE_DIR / "local_storage"
    )
    raw_bucket: str = field(
        default_factory=lambda: os.getenv("SUPABASE_RAW_BUCKET", "hazards-raw")
    )
    annotated_bucket: str = field(
        default_factory=lambda: os.getenv("SUPABASE_ANNOTATED_BUCKET", "hazards-annotated")
    )

    # Supabase credentials
    supabase_url: str = field(default_factory=lambda: os.getenv("SUPABASE_URL", "").strip())
    supabase_service_role_key: str = field(
        default_factory=lambda: os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.getenv("SUPABASE_KEY", "").strip()
    )

    # YOLOv8 model settings
    yolo_model_path: str = field(default_factory=lambda: os.getenv("YOLO_MODEL_PATH", "").strip())
    yolo_hf_repo: str = field(
        default_factory=lambda: os.getenv(
            "YOLO_HF_REPO", "vinothvikas1987/pothole-detection-yolov8"
        ).strip()
    )
    yolo_auto_download: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("YOLO_AUTO_DOWNLOAD"), default=False)
    )
    yolo_conf_threshold: float = field(
        default_factory=lambda: float(os.getenv("YOLO_CONF_THRESHOLD", "0.25"))
    )

    # Gemini Vision verification settings
    gemini_api_key: str = field(default_factory=lambda: os.getenv("GEMINI_API_KEY", "").strip())
    gemini_model: str = field(
        default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    )

    # Municipal metadata
    default_city: str = field(default_factory=lambda: os.getenv("DEFAULT_CITY", "Lucknow").strip())
    default_authority: str = field(
        default_factory=lambda: os.getenv(
            "DEFAULT_AUTHORITY", "Lucknow Municipal Corporation (Nagar Nigam)"
        ).strip()
    )

    @property
    def raw_dir(self) -> Path:
        return self.local_storage_dir / self.raw_bucket

    @property
    def annotated_dir(self) -> Path:
        return self.local_storage_dir / self.annotated_bucket

    def ensure_local_dirs(self) -> None:
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self.annotated_dir.mkdir(parents=True, exist_ok=True)


settings = Settings()
settings.ensure_local_dirs()
