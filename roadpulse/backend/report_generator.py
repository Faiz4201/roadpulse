"""CSV & Municipal Grievance Dossier PDF generator using ReportLab."""

from __future__ import annotations

import csv
import io
import logging
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Image as RLImage,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from config import settings
from scoring import HAZARD_LABELS

logger = logging.getLogger("roadpulse.reports")

# Civic-tech slate palette
SLATE_DARK = colors.HexColor("#0F172A")
SLATE_CARD = colors.HexColor("#1E293B")
SLATE_BORDER = colors.HexColor("#CBD5E1")
SLATE_MUTED = colors.HexColor("#475569")
SLATE_BG = colors.HexColor("#F8FAFC")
ACCENT_BLUE = colors.HexColor("#0EA5E9")
RED_HIGH = colors.HexColor("#DC2626")
AMBER_MED = colors.HexColor("#D97706")
GREEN_LOW = colors.HexColor("#059669")


def _priority_color(priority: str):
    p = (priority or "").upper()
    if p == "HIGH":
        return RED_HIGH
    if p == "MEDIUM":
        return AMBER_MED
    return GREEN_LOW


def _load_image_bytes(url: str | None) -> Optional[bytes]:
    if not url:
        return None
    # Fast path for local DEMO_MODE URLs served by /media/...
    parsed = urlparse(url)
    if "/media/" in parsed.path:
        rel = parsed.path.split("/media/", 1)[1].lstrip("/")
        local_path: Path = settings.local_storage_dir / rel
        if local_path.exists():
            try:
                return local_path.read_bytes()
            except Exception as exc:
                logger.warning("Could not read local image %s: %s", local_path, exc)
    # Remote Supabase Storage URL
    if url.startswith(("http://", "https://")):
        try:
            with httpx.Client(timeout=6.0, follow_redirects=True) as client:
                resp = client.get(url)
                if resp.status_code == 200:
                    return resp.content
        except Exception as exc:
            logger.warning("Could not fetch image %s for PDF: %s", url, exc)
    return None


def generate_csv(hazards: List[Dict[str, Any]]) -> bytes:
    """Export matching hazards as a structured UTF-8 CSV file."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "ID",
            "Hazard Type",
            "Status",
            "Severity Score (0-100)",
            "Priority",
            "Confirmations",
            "AI Confidence",
            "BBox Area Ratio",
            "Latitude",
            "Longitude",
            "Google Maps Link",
            "City",
            "Ward / Area",
            "Created At (UTC)",
            "Updated At (UTC)",
            "Raw Image URL",
            "Annotated Image URL",
            "AI Municipal Summary",
        ]
    )
    for h in hazards:
        lat = h.get("latitude", "")
        lon = h.get("longitude", "")
        writer.writerow(
            [
                h.get("id", ""),
                h.get("hazard_type", ""),
                h.get("status", ""),
                h.get("severity_score", 0),
                h.get("priority", "LOW"),
                h.get("confirmations_count", 1),
                h.get("ai_confidence", 0),
                h.get("bbox_area_ratio", 0),
                lat,
                lon,
                h.get("google_maps_url", f"https://www.google.com/maps?q={lat},{lon}"),
                h.get("city", ""),
                h.get("ward_or_area", ""),
                h.get("created_at", ""),
                h.get("updated_at", ""),
                h.get("raw_image_url", ""),
                h.get("annotated_image_url", ""),
                h.get("ai_summary", ""),
            ]
        )
    return buf.getvalue().encode("utf-8-sig")


def generate_pdf(
    hazards: List[Dict[str, Any]],
    city_filter: Optional[str] = None,
    type_filter: Optional[str] = None,
    priority_filter: Optional[str] = None,
    status_filter: Optional[str] = None,
) -> bytes:
    """Generate a formatted Municipal Grievance Dossier PDF with embedded photos."""
    buffer = io.BytesIO()
    now = datetime.now(timezone.utc)
    dossier_ref = f"RP-{now.strftime('%Y%m%d-%H%M')}"
    city_label = city_filter or settings.default_city

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=16 * mm,
        title=f"RoadPulse Municipal Grievance Dossier - {dossier_ref}",
        author="RoadPulse Civic Intelligence Platform",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "RPTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=19,
        textColor=colors.white,
        leading=23,
    )
    subtitle_style = ParagraphStyle(
        "RPSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        textColor=colors.HexColor("#CBD5E1"),
        leading=13,
    )
    h2_style = ParagraphStyle(
        "RPH2",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12,
        textColor=SLATE_DARK,
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "RPBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        textColor=colors.HexColor("#1E293B"),
        leading=13.5,
    )
    small_style = ParagraphStyle(
        "RPSmall",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        textColor=SLATE_MUTED,
        leading=10,
    )
    cell_style = ParagraphStyle(
        "RPCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        textColor=SLATE_DARK,
        leading=9.5,
    )
    link_style = ParagraphStyle(
        "RPLink",
        parent=cell_style,
        textColor=colors.HexColor("#0284C7"),
    )

    story: List[Any] = []

    # 1. Header Banner
    banner_data = [
        [
            Paragraph("<b>ROADPULSE</b> &nbsp;|&nbsp; MUNICIPAL ROAD HAZARD DOSSIER", title_style),
            Paragraph(
                f"<b>Ref:</b> {dossier_ref}<br/>"
                f"<b>Generated:</b> {now.strftime('%d %b %Y, %H:%M UTC')}<br/>"
                f"<b>Jurisdiction:</b> {city_label}",
                ParagraphStyle(
                    "BannerMeta",
                    parent=subtitle_style,
                    alignment=2,
                ),
            ),
        ],
        [
            Paragraph(
                "Crowdsourced, AI-Verified Ground-Level Road Quality Report &amp; Formal Grievance Package",
                subtitle_style,
            ),
            Paragraph("", subtitle_style),
        ],
    ]
    banner = Table(banner_data, colWidths=[122 * mm, 60 * mm])
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SLATE_DARK),
                ("SPAN", (0, 1), (1, 1)),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 12),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 10),
                ("LINEBELOW", (0, 1), (-1, 1), 3, ACCENT_BLUE),
            ]
        )
    )
    story.append(banner)
    story.append(Spacer(1, 10))

    # 2. Summary Statistics
    total = len(hazards)
    open_count = sum(1 for h in hazards if h.get("status") != "resolved")
    high_count = sum(1 for h in hazards if h.get("priority") == "HIGH")
    total_conf = sum(int(h.get("confirmations_count", 1)) for h in hazards)
    avg_sev = round(sum(float(h.get("severity_score", 0)) for h in hazards) / total, 1) if total else 0.0

    kpi_cells = [
        [
            Paragraph(f"<font size='7' color='#64748B'>TOTAL RECORDS</font><br/><font size='16'><b>{total}</b></font><br/><font size='7' color='#475569'>{open_count} active / open</font>", body_style),
            Paragraph(f"<font size='7' color='#64748B'>HIGH PRIORITY</font><br/><font size='16' color='#DC2626'><b>{high_count}</b></font><br/><font size='7' color='#475569'>Severity score &gt;= 70</font>", body_style),
            Paragraph(f"<font size='7' color='#64748B'>CITIZEN CONFIRMATIONS</font><br/><font size='16' color='#0284C7'><b>{total_conf}</b></font><br/><font size='7' color='#475569'>Deduplicated (20m radius)</font>", body_style),
            Paragraph(f"<font size='7' color='#64748B'>AVG SEVERITY INDEX</font><br/><font size='16' color='#0F172A'><b>{avg_sev}/100</b></font><br/><font size='7' color='#475569'>Explainable AI formula</font>", body_style),
        ]
    ]
    kpi_table = Table(kpi_cells, colWidths=[45.5 * mm] * 4)
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), SLATE_BG),
                ("BOX", (0, 0), (0, 0), 0.7, SLATE_BORDER),
                ("BOX", (1, 0), (1, 0), 0.7, SLATE_BORDER),
                ("BOX", (2, 0), (2, 0), 0.7, SLATE_BORDER),
                ("BOX", (3, 0), (3, 0), 0.7, SLATE_BORDER),
                ("ALIGN", (0, 0), (-1, -1), "LEFT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 8))

    # 3. Formal Complaint Cover Text
    story.append(Paragraph("Formal Grievance Memorandum", h2_style))
    filter_desc = ", ".join(
        f"{k}={v}"
        for k, v in [
            ("Type", type_filter),
            ("Priority", priority_filter),
            ("Status", status_filter),
            ("City", city_filter),
        ]
        if v and v != "all"
    ) or "All active & recorded hazards"

    type_counts = Counter(h.get("hazard_type", "pothole") for h in hazards)
    type_summary = ", ".join(f"{cnt} {t}" for t, cnt in type_counts.most_common()) or "none"

    cover_text = (
        f"<b>To:</b> The Municipal Commissioner / Executive Engineer (Roads &amp; PWD), "
        f"{settings.default_authority}<br/>"
        f"<b>Subject:</b> Urgent Remediation Request — {high_count} High-Priority &amp; {total} Total "
        f"AI-Verified Road Hazards ({city_label}) [Ref: {dossier_ref}]<br/><br/>"
        "Respected Sir/Madam,<br/>"
        f"This dossier compiles <b>{total} crowdsourced ground-level road hazards</b> ({type_summary}) "
        f"recorded within <b>{city_label}</b> via the RoadPulse civic monitoring system (scope: {filter_desc}). "
        "Each report has been analyzed with computer vision to measure visible road-surface impact, "
        "deduplicated geospatially within a 20-meter radius using PostGIS, and ranked with an explainable "
        "0–100 Severity Score combining visual extent (55 pts), AI confidence (25 pts), and citizen confirmations (20 pts). "
        "We respectfully request prioritized inspection and repair—beginning with all HIGH-priority locations "
        "flagged in red below—and status updates upon remediation."
    )
    cover_box = Table([[Paragraph(cover_text, body_style)]], colWidths=[182 * mm])
    cover_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                ("BOX", (0, 0), (-1, -1), 0.7, SLATE_BORDER),
                ("LINEBEFORE", (0, 0), (0, 0), 3, ACCENT_BLUE),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(cover_box)
    story.append(Spacer(1, 10))

    # 4. Hazard Summary Table
    story.append(Paragraph("Prioritized Hazard Register", h2_style))
    table_rows = [
        [
            Paragraph("<b>#</b>", small_style),
            Paragraph("<b>Type / Status</b>", small_style),
            Paragraph("<b>Severity</b>", small_style),
            Paragraph("<b>Ward / GPS Link</b>", small_style),
            Paragraph("<b>Conf.</b>", small_style),
            Paragraph("<b>AI Municipal Summary</b>", small_style),
        ]
    ]
    row_styles = [
        ("BACKGROUND", (0, 0), (-1, 0), SLATE_CARD),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("LINEBELOW", (0, 0), (-1, 0), 1.2, ACCENT_BLUE),
        ("GRID", (0, 0), (-1, -1), 0.35, SLATE_BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
    ]

    for idx, h in enumerate(hazards, start=1):
        p_color = _priority_color(h.get("priority", "LOW"))
        p_hex = p_color.hexval()
        lat = float(h.get("latitude", 0.0))
        lon = float(h.get("longitude", 0.0))
        maps_url = h.get("google_maps_url", f"https://www.google.com/maps?q={lat},{lon}")
        ward = h.get("ward_or_area") or h.get("city") or "Pinned Location"

        table_rows.append(
            [
                Paragraph(f"<b>{idx}</b>", cell_style),
                Paragraph(
                    f"<b>{h.get('hazard_type', '').title()}</b><br/>"
                    f"<font color='#64748B'>{h.get('status', 'open').upper()}</font>",
                    cell_style,
                ),
                Paragraph(
                    f"<font color='{p_hex}'><b>{h.get('severity_score', 0)}/100</b></font><br/>"
                    f"<font color='{p_hex}'><b>{h.get('priority', 'LOW')}</b></font>",
                    cell_style,
                ),
                Paragraph(
                    f"<b>{ward}</b><br/>"
                    f"<link href='{maps_url}' color='#0284C7'><u>{lat:.5f}, {lon:.5f}</u></link>",
                    link_style,
                ),
                Paragraph(f"<b>{h.get('confirmations_count', 1)}x</b>", cell_style),
                Paragraph(h.get("ai_summary", ""), cell_style),
            ]
        )
        if idx % 2 == 0:
            row_styles.append(("BACKGROUND", (0, idx), (-1, idx), SLATE_BG))

    if len(hazards) == 0:
        table_rows.append(
            [
                Paragraph("-", cell_style),
                Paragraph("No hazards match the selected filters.", cell_style),
                Paragraph("", cell_style),
                Paragraph("", cell_style),
                Paragraph("", cell_style),
                Paragraph("", cell_style),
            ]
        )

    register_table = Table(
        table_rows,
        colWidths=[8 * mm, 24 * mm, 19 * mm, 40 * mm, 13 * mm, 78 * mm],
        repeatRows=1,
    )
    register_table.setStyle(TableStyle(row_styles))
    story.append(register_table)

    # 5. Visual Evidence Annex (AI-Annotated Photos)
    evidence_items = hazards[:10]
    if evidence_items:
        story.append(PageBreak())
        story.append(Paragraph("Photographic Evidence Annex (AI Bounding-Box Detections)", h2_style))
        story.append(
            Paragraph(
                "Annotated images highlight the detected road hazard region(s) and road-frame coverage "
                f"used in the RoadPulse severity formula. Showing top {len(evidence_items)} of {total} hazard(s) by priority.",
                small_style,
            )
        )
        story.append(Spacer(1, 8))

        for idx, h in enumerate(evidence_items, start=1):
            img_bytes = _load_image_bytes(h.get("annotated_image_url")) or _load_image_bytes(
                h.get("raw_image_url")
            )
            if img_bytes:
                try:
                    img_flowable: Any = RLImage(io.BytesIO(img_bytes), width=78 * mm, height=50 * mm)
                except Exception:
                    img_flowable = Paragraph("<i>Image unavailable</i>", small_style)
            else:
                img_flowable = Paragraph("<i>Image unavailable</i>", small_style)

            p_hex = _priority_color(h.get("priority", "LOW")).hexval()
            lat = float(h.get("latitude", 0.0))
            lon = float(h.get("longitude", 0.0))
            maps_url = h.get("google_maps_url", f"https://www.google.com/maps?q={lat},{lon}")
            bd = h.get("score_breakdown", {})

            meta_html = (
                f"<b>#{idx} &nbsp; {HAZARD_LABELS.get(h.get('hazard_type', ''), h.get('hazard_type', '').title())}</b><br/>"
                f"<font color='{p_hex}'><b>Severity: {h.get('severity_score', 0)}/100 ({h.get('priority', 'LOW')})</b></font>"
                f" &nbsp;|&nbsp; Status: <b>{h.get('status', 'open').upper()}</b><br/>"
                f"<b>Location:</b> {h.get('ward_or_area') or 'Pinned Location'}, {h.get('city') or city_label}<br/>"
                f"<b>GPS:</b> <link href='{maps_url}' color='#0284C7'><u>{lat:.6f}, {lon:.6f} (Open in Google Maps)</u></link><br/>"
                f"<b>Breakdown:</b> Visual {bd.get('visual_score', 0)}/55 + Conf {bd.get('conf_score', 0)}/25 + Crowd {bd.get('crowd_score', 0)}/20<br/>"
                f"<b>Confirmations:</b> {h.get('confirmations_count', 1)} citizen report(s) &nbsp;|&nbsp; "
                f"<b>ID:</b> {str(h.get('id', ''))[:8]}<br/>"
                f"<b>Assessment:</b> {h.get('ai_summary', '')}"
            )
            card = Table(
                [[img_flowable, Paragraph(meta_html, cell_style)]],
                colWidths=[82 * mm, 100 * mm],
            )
            card.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), SLATE_BG),
                        ("BOX", (0, 0), (-1, -1), 0.6, SLATE_BORDER),
                        ("LINEBEFORE", (0, 0), (0, 0), 3, _priority_color(h.get("priority", "LOW"))),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 6),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                        ("TOPPADDING", (0, 0), (-1, -1), 6),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ]
                )
            )
            story.append(card)
            story.append(Spacer(1, 6))

    story.append(Spacer(1, 8))
    story.append(HRFlowable(width="100%", thickness=0.5, color=SLATE_BORDER))
    story.append(
        Paragraph(
            f"Generated automatically by RoadPulse ({dossier_ref}). Severity scores are computed deterministically "
            "from visual impact, AI confidence, and deduplicated citizen confirmations.",
            small_style,
        )
    )

    def _draw_footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawString(14 * mm, 8 * mm, f"RoadPulse Municipal Dossier  |  Ref {dossier_ref}")
        canvas.drawRightString(A4[0] - 14 * mm, 8 * mm, f"Page {canvas.getPageNumber()}")
        canvas.restoreState()

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return buffer.getvalue()
