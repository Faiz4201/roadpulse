-- ============================================================================
-- RoadPulse Database Schema (Supabase PostgreSQL + PostGIS)
-- ============================================================================
-- Run this entire script in the Supabase SQL Editor (Dashboard -> SQL Editor).
-- It enables PostGIS, creates the hazards & hazard_reports tables, adds a
-- spatial GIST index, configures auto-sync triggers, defines the 20m
-- deduplication RPC function, and provisions Storage buckets + RLS policies.
-- ============================================================================

-- 1. Enable required extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Main hazards table (canonical road hazard pins)
CREATE TABLE IF NOT EXISTS public.hazards (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hazard_type         TEXT NOT NULL CHECK (hazard_type IN ('pothole', 'waterlogging', 'speedbreaker', 'blockage')),
    status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'verified', 'resolved')),
    latitude            DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude           DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    location            GEOGRAPHY(POINT, 4326) NOT NULL,
    severity_score      INTEGER NOT NULL DEFAULT 0 CHECK (severity_score BETWEEN 0 AND 100),
    priority            TEXT NOT NULL DEFAULT 'LOW' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
    ai_confidence       DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (ai_confidence BETWEEN 0.0 AND 1.0),
    bbox_area_ratio     DOUBLE PRECISION NOT NULL DEFAULT 0.0 CHECK (bbox_area_ratio BETWEEN 0.0 AND 1.0),
    ai_summary          TEXT NOT NULL DEFAULT '',
    confirmations_count INTEGER NOT NULL DEFAULT 1 CHECK (confirmations_count >= 1),
    raw_image_url       TEXT,
    annotated_image_url TEXT,
    city                TEXT DEFAULT '',
    ward_or_area        TEXT DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Individual citizen reports table (tracks initial submissions & merged duplicates)
CREATE TABLE IF NOT EXISTS public.hazard_reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hazard_id           UUID NOT NULL REFERENCES public.hazards(id) ON DELETE CASCADE,
    raw_image_url       TEXT,
    annotated_image_url TEXT,
    note                TEXT DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Spatial & query indexes
CREATE INDEX IF NOT EXISTS idx_hazards_location_gist
    ON public.hazards USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_hazards_type_status
    ON public.hazards (hazard_type, status);

CREATE INDEX IF NOT EXISTS idx_hazards_priority
    ON public.hazards (priority);

CREATE INDEX IF NOT EXISTS idx_hazards_created_at
    ON public.hazards (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hazard_reports_hazard_id
    ON public.hazard_reports (hazard_id);

-- 5. Trigger to auto-populate GEOGRAPHY(POINT, 4326) and updated_at
CREATE OR REPLACE FUNCTION public.sync_hazard_geometry_and_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hazards_sync_geo ON public.hazards;
CREATE TRIGGER trg_hazards_sync_geo
    BEFORE INSERT OR UPDATE OF latitude, longitude, status, severity_score, priority, confirmations_count, ai_summary
    ON public.hazards
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_hazard_geometry_and_timestamp();

-- 6. PostGIS RPC function for 20-meter geospatial deduplication
CREATE OR REPLACE FUNCTION public.find_nearby_hazard(
    lat DOUBLE PRECISION,
    lon DOUBLE PRECISION,
    h_type TEXT,
    radius_meters DOUBLE PRECISION DEFAULT 20
)
RETURNS SETOF public.hazards
LANGUAGE sql
STABLE
AS $$
    SELECT h.*
    FROM public.hazards h
    WHERE h.hazard_type = h_type
      AND h.status IN ('open', 'verified')
      AND ST_DWithin(
          h.location,
          ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography,
          radius_meters
      )
    ORDER BY ST_Distance(
        h.location,
        ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography
    ) ASC
    LIMIT 1;
$$;

-- 7. Helper RPC to compute distance (optional utility for analytics)
CREATE OR REPLACE FUNCTION public.hazards_in_bbox(
    min_lat DOUBLE PRECISION,
    min_lon DOUBLE PRECISION,
    max_lat DOUBLE PRECISION,
    max_lon DOUBLE PRECISION
)
RETURNS SETOF public.hazards
LANGUAGE sql
STABLE
AS $$
    SELECT *
    FROM public.hazards
    WHERE latitude BETWEEN min_lat AND max_lat
      AND longitude BETWEEN min_lon AND max_lon
    ORDER BY severity_score DESC, created_at DESC;
$$;

-- 8. Row Level Security (RLS)
-- Public can read hazards for the live civic map. Writes go through FastAPI
-- using the Supabase service_role key (which bypasses RLS).
ALTER TABLE public.hazards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hazard_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read hazards" ON public.hazards;
CREATE POLICY "Public read hazards"
    ON public.hazards FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Public read hazard reports" ON public.hazard_reports;
CREATE POLICY "Public read hazard reports"
    ON public.hazard_reports FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Service role manage hazards" ON public.hazards;
CREATE POLICY "Service role manage hazards"
    ON public.hazards FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manage hazard reports" ON public.hazard_reports;
CREATE POLICY "Service role manage hazard reports"
    ON public.hazard_reports FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- 9. Storage buckets for raw and annotated hazard images
INSERT INTO storage.buckets (id, name, public)
VALUES ('hazards-raw', 'hazards-raw', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('hazards-annotated', 'hazards-annotated', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read raw hazard images" ON storage.objects;
CREATE POLICY "Public read raw hazard images"
    ON storage.objects FOR SELECT
    USING (bucket_id IN ('hazards-raw', 'hazards-annotated'));

DROP POLICY IF EXISTS "Service role upload hazard images" ON storage.objects;
CREATE POLICY "Service role upload hazard images"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id IN ('hazards-raw', 'hazards-annotated') AND auth.role() = 'service_role');

-- ============================================================================
-- Done! Enable Realtime on `hazards` in Dashboard -> Database -> Replication
-- if you want live push updates across connected clients.
-- ============================================================================
