# RoadPulse — Crowdsourced Ground-Level Road Hazard Map & Municipal Reporting System

**RoadPulse** fills the gap traditional navigation maps leave open: ground-level road quality hazards. Citizens can capture and pin real-time photos of **potholes**, **waterlogging/puddles**, **unmarked speedbreakers**, and **road blockages**. Every submission is analyzed by AI, scored on an explainable **0–100 Severity Scale**, deduplicated within **20 meters** using PostGIS geospatial queries, rendered on a live interactive map, and compiled into a formal **Municipal Grievance Dossier (CSV & PDF)**.

---

## Architecture Overview

```text
Citizen Mobile / Web Client (React + Vite + Tailwind + Leaflet + Recharts)
        │
        ├── Live Map View (/)          ── Filterable pins, Heatmap mode, Before/After AI drawer
        ├── Report Flow (/report)      ── Rear camera upload, drag-to-adjust GPS, live AI preview
        └── Municipal Dashboard (/municipal) ── KPIs, Recharts analytics, CSV / PDF / Email Draft
        │
        ▼  REST / Multipart Form-Data
FastAPI Backend (Python 3.12 + Uvicorn + OpenCV + ReportLab)
        │
        ├── detector.py          ── YOLOv8s pothole model -> Gemini Vision -> OpenCV fallback
        ├── scoring.py           ── Explainable 0–100 formula (Visual 55 + Conf 25 + Crowd 20)
        ├── db.py                ── Supabase PostGIS RPC OR local JSON DemoRepository (20m Haversine)
        └── report_generator.py  ── UTF-8 CSV register & ReportLab Municipal Grievance PDF Dossier
        │
        ▼
Supabase Cloud (PostgreSQL + PostGIS + Storage)
        ├── hazards              ── Canonical pins with GEOGRAPHY(POINT, 4326) + GIST spatial index
        ├── hazard_reports       ── Individual citizen submissions & merged duplicate photos
        ├── find_nearby_hazard() ── PostGIS ST_DWithin 20-meter deduplication RPC
        └── Storage buckets      ── hazards-raw & hazards-annotated (public read)
```

---

## Explainable Severity Scoring & Civic Metrics

Every hazard receives a transparent **0–100 Severity Score**:

```text
visual_score = min(bbox_area_ratio * 250, 55)          # max 55 pts (visible road impact)
conf_score   = ai_confidence * 25                      # max 25 pts (model certainty)
crowd_score  = min((confirmations_count - 1) * 5, 20)  # max 20 pts (citizen confirmations)

severity_score = round(clamp(visual_score + conf_score + crowd_score, 0, 100))
```

| Priority Tier | Score Range | Map Marker | Recommended SLA |
| :--- | :---: | :--- | :--- |
| **HIGH** | `70 – 100` | Red (pulsing ring) | Immediate inspection (24–48 hrs) |
| **MEDIUM** | `40 – 69` | Amber | Scheduled patch (3–7 days) |
| **LOW** | `0 – 39` | Emerald | Routine maintenance cycle |

### Key Platform Metrics Tracked
- **Deduplication Efficiency:** Reports of the same hazard type within **20m** automatically merge into a single canonical pin (`ST_DWithin` in PostGIS / Haversine in `DEMO_MODE`), preserving every citizen photo in `hazard_reports`.
- **Verification Rate:** Hazards reaching **3+ citizen confirmations** automatically promote from `open` → `verified`.
- **Municipal Actionability:** Exports include clickable Google Maps links, UTC timestamps, severity breakdowns, formal grievance cover letter text, and embedded AI bounding-box photos.

---

## Folder Structure

```text
roadpulse/
├── supabase/
│   └── schema.sql
├── backend/
│   ├── main.py
│   ├── config.py
│   ├── db.py
│   ├── detector.py
│   ├── scoring.py
│   ├── report_generator.py
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/ (HazardMap, HazardDrawer, ReportModal, Navbar, SeverityBadge)
│   │   ├── pages/ (MapPage, ReportPage, MunicipalPage)
│   │   ├── lib/ (api.js, constants.js)
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── .env.example
└── README.md
```

---

## Local Setup (Runs Immediately in `DEMO_MODE=true`)

No Supabase keys, paid map tokens, or GPU weights are required to test the complete workflow locally.

### 1. Start the Backend (FastAPI)

```powershell
cd roadpulse/backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn main:app --reload --port 8000
```

- API docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/health`
- First boot automatically seeds **8 realistic hazards** around Lucknow with before/after AI bounding-box photos under `backend/local_storage/`.

### 2. Start the Frontend (React + Vite + Leaflet)

```powershell
cd roadpulse/frontend
npm install
copy .env.example .env
npm run dev
```

- Web app: `http://localhost:5173`

---

## Enabling Production Services

### Supabase (PostgreSQL + PostGIS + Storage)
1. Create a Supabase project and open **SQL Editor**.
2. Paste and execute [`supabase/schema.sql`](supabase/schema.sql).
3. In `backend/.env`, set:
   ```env
   DEMO_MODE=false
   SUPABASE_URL=https://<your-project>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
   ```

### YOLOv8 Pothole Detection & Gemini Flash Verification
- Place your trained `best.pt` in `backend/best.pt` (or set `YOLO_MODEL_PATH`) and install `ultralytics`.
- Or enable `YOLO_AUTO_DOWNLOAD=true` with `huggingface-hub` installed to pull `vinothvikas1987/pothole-detection-yolov8`.
- Add `GEMINI_API_KEY=<your-key>` in `backend/.env` to enable Gemini Vision verification for waterlogging, speedbreakers, road blockages, and zero-detection frames.

---

## Deployment Targets

- **Frontend (Vercel):** Set root directory to `roadpulse/frontend` from the repository root, build command `npm run build`, output directory `dist`, and environment variable `VITE_API_BASE_URL=https://<your-backend-url>`.
- **Backend (Render / Railway):** Deploy `roadpulse/backend/` using the included `Dockerfile`. Set `CORS_ORIGINS` to your Vercel domain and `PUBLIC_BASE_URL` to your deployed backend URL.
- **Database (Supabase):** Managed PostgreSQL with PostGIS + Storage buckets `hazards-raw` and `hazards-annotated`.

### Map troubleshooting

The live map and report picker use OpenStreetMap tiles without an API key. Dark mode uses a CSS filter. If you see a CARTO key warning, check that the production domain points to the latest build from `Faiz4201/roadpulse` on `main`. Rebuild from `roadpulse/frontend` and reload with the browser cache disabled. In the Network tab, verify that map images come from `tile.openstreetmap.org`.

Review the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before scaling traffic.
