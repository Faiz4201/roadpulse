"""Explainable 0-100 Severity Scoring engine for RoadPulse."""

from __future__ import annotations

from typing import Dict, Any

VALID_HAZARD_TYPES = ("pothole", "waterlogging", "speedbreaker", "blockage")

HAZARD_LABELS: Dict[str, str] = {
    "pothole": "Pothole / Road Surface Damage",
    "waterlogging": "Waterlogging / Standing Water",
    "speedbreaker": "Unmarked / Problematic Speedbreaker",
    "blockage": "Road Blockage / Debris",
}


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def compute_priority(severity_score: int) -> str:
    """Map numeric 0-100 severity score to municipal priority tier."""
    if severity_score >= 70:
        return "HIGH"
    if severity_score >= 40:
        return "MEDIUM"
    return "LOW"


def calculate_severity(
    bbox_area_ratio: float,
    ai_confidence: float,
    confirmations_count: int = 1,
) -> Dict[str, Any]:
    """Compute the explainable RoadPulse Severity Score (0-100).

    Formula:
        visual_score = min(bbox_area_ratio * 250, 55)          # max 55 pts
        conf_score   = ai_confidence * 25                       # max 25 pts
        crowd_score  = min((confirmations_count - 1) * 5, 20)   # max 20 pts
        severity_score = round(clamp(visual_score + conf_score + crowd_score, 0, 100))
    """
    safe_ratio = float(clamp(bbox_area_ratio, 0.0, 1.0))
    safe_conf = float(clamp(ai_confidence, 0.0, 1.0))
    safe_confirmations = max(1, int(confirmations_count))

    visual_score = min(safe_ratio * 250.0, 55.0)
    conf_score = safe_conf * 25.0
    crowd_score = min((safe_confirmations - 1) * 5.0, 20.0)

    severity_score = int(round(clamp(visual_score + conf_score + crowd_score, 0.0, 100.0)))
    priority = compute_priority(severity_score)

    return {
        "visual_score": round(visual_score, 1),
        "conf_score": round(conf_score, 1),
        "crowd_score": round(crowd_score, 1),
        "severity_score": severity_score,
        "priority": priority,
        "bbox_area_ratio": round(safe_ratio, 4),
        "ai_confidence": round(safe_conf, 3),
        "confirmations_count": safe_confirmations,
        "explanation": (
            f"Visual impact {visual_score:.1f}/55 "
            f"({safe_ratio * 100:.1f}% road frame) + "
            f"AI confidence {conf_score:.1f}/25 "
            f"({safe_conf * 100:.0f}%) + "
            f"Crowd validation {crowd_score:.1f}/20 "
            f"({safe_confirmations} report{'s' if safe_confirmations != 1 else ''})"
        ),
    }


def build_fallback_summary(
    hazard_type: str,
    bbox_area_ratio: float,
    ai_confidence: float,
    city: str = "",
    ward_or_area: str = "",
) -> str:
    """Create a concise, objective 1-sentence municipal grievance summary."""
    coverage_pct = round(bbox_area_ratio * 100.0, 1)
    location_phrase = ""
    if ward_or_area and city:
        location_phrase = f" near {ward_or_area}, {city}"
    elif ward_or_area:
        location_phrase = f" near {ward_or_area}"
    elif city:
        location_phrase = f" in {city}"

    if coverage_pct >= 18:
        extent = "Severe"
    elif coverage_pct >= 10:
        extent = "Moderate-to-severe"
    else:
        extent = "Localized"

    templates = {
        "pothole": (
            f"{extent} pothole/surface distress detected{location_phrase}, affecting approximately "
            f"{coverage_pct}% of the visible carriageway (AI confidence {ai_confidence * 100:.0f}%)."
        ),
        "waterlogging": (
            f"{extent} waterlogging/standing water observed{location_phrase}, covering roughly "
            f"{coverage_pct}% of the lane surface and reducing vehicle traction (confidence {ai_confidence * 100:.0f}%)."
        ),
        "speedbreaker": (
            f"{extent} unmarked or uneven speedbreaker identified{location_phrase}, spanning "
            f"{coverage_pct}% of the road frame without clear reflective signage (confidence {ai_confidence * 100:.0f}%)."
        ),
        "blockage": (
            f"{extent} road blockage/debris obstruction detected{location_phrase}, occupying "
            f"{coverage_pct}% of the travel lane and impeding traffic flow (confidence {ai_confidence * 100:.0f}%)."
        ),
    }
    return templates.get(hazard_type, templates["pothole"])
