"""Vercel ASGI entry point for the existing RoadPulse API."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "roadpulse" / "backend"))

from main import app
