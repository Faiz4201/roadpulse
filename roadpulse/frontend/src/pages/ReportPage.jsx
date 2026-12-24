import StreetTiles from '../components/StreetTiles';
import React, { useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Camera,
  Upload,
  MapPin,
  Crosshair,
  Sparkles,
  Loader2,
  CheckCircle2,
  GitMerge,
  AlertTriangle,
  ScanSearch,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import SeverityBadge from '../components/SeverityBadge';
import { previewHazardAnalysis, submitHazard } from '../lib/api';
import {
  DEFAULT_CENTER,
  DEFAULT_CITY,
  HAZARD_TYPES,
  getPriorityMeta,
} from '../lib/constants';

const pinIcon = L.divIcon({
  className: 'rp-draggable-pin',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  html: `<div style="width:28px;height:28px;border-radius:999px;background:#0ea5e9;border:3px solid #fff;box-shadow:0 4px 16px rgba(14,165,233,0.7);"></div>`,
});

function DraggableLocationPicker({ position, onChange }) {
  const map = useMapEvents({
    click(e) {
      onChange([e.latlng.lat, e.latlng.lng]);
    },
  });

  React.useEffect(() => { map.panTo(position); }, [map, position]);

  const eventHandlers = useMemo(
    () => ({
      dragend(e) {
        const { lat, lng } = e.target.getLatLng();
        onChange([lat, lng]);
      },
    }),
    [onChange]
  );

  return (
    <Marker
      draggable
      eventHandlers={eventHandlers}
      position={position}
      icon={pinIcon}
    />
  );
}

export default function ReportPage({ embedded = false, initialCoords, onSuccess }) {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [hazardType, setHazardType] = useState('pothole');
  const [coords, setCoords] = useState(initialCoords || DEFAULT_CENTER);
  const [city, setCity] = useState(DEFAULT_CITY);
  const [wardOrArea, setWardOrArea] = useState('');
  const [note, setNote] = useState('');

  const [phase, setPhase] = useState('input'); // 'input' | 'analyzing' | 'preview' | 'submitting' | 'done'
  const [previewResult, setPreviewResult] = useState(null);
  const [submitResult, setSubmitResult] = useState(null);
  const [error, setError] = useState('');
  const [gpsStatus, setGpsStatus] = useState('');

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    if (selected.size > 4 * 1024 * 1024 && import.meta.env.VITE_VERCEL_DEMO === 'true') {
      event.target.value = '';
      setFile(null);
      setLocalPreviewUrl('');
      setPreviewResult(null);
      setError('Choose a photo of 4 MB or less for upload.');
      return;
    }
    setFile(selected);
    setLocalPreviewUrl(URL.createObjectURL(selected));
    setPreviewResult(null);
    setPhase('input');
    setError('');
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unavailable in browser.');
      return;
    }
    setGpsStatus('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords([pos.coords.latitude, pos.coords.longitude]);
        setGpsStatus('GPS locked accurately.');
      },
      () => {
        setGpsStatus('Permission denied — drag pin manually.');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleAnalyze = async (e) => {
    e?.preventDefault();
    if (!file) {
      setError('Please capture or upload a road hazard photo first.');
      return;
    }
    try {
      setError('');
      setPhase('analyzing');
      const result = await previewHazardAnalysis({
        file,
        hazardType,
        city,
        wardOrArea,
      });
      setPreviewResult(result);
      setPhase('preview');
    } catch (err) {
      setError(err.message);
      setPhase('input');
    }
  };

  const handleConfirmPin = async () => {
    if (!file) return;
    try {
      setError('');
      setPhase('submitting');
      const result = await submitHazard({
        file,
        hazardType,
        latitude: coords[0],
        longitude: coords[1],
        note,
        city,
        wardOrArea,
      });
      setSubmitResult(result);
      setPhase('done');
      if (onSuccess) {
        window.setTimeout(() => onSuccess(result), 900);
      }
    } catch (err) {
      setError(err.message);
      setPhase('preview');
    }
  };

  const handleReset = () => {
    setFile(null);
    setLocalPreviewUrl('');
    setPreviewResult(null);
    setSubmitResult(null);
    setNote('');
    setError('');
    setPhase('input');
  };

  const bd = previewResult?.score_breakdown;
  const prioMeta = getPriorityMeta(bd?.priority);

  return (
    <div className={embedded ? 'p-5 sm:p-6' : 'mx-auto max-w-2xl px-4 py-6 sm:py-8'}>
      {/* Header */}
      <div className="mb-5 pr-10">
        <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
          <Sparkles className="h-3 w-3" />
          AI Vision Analysis &amp; 20m Dedup
        </div>
        <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
          Report a Road Hazard
        </h1>
        <p className="mt-1 text-xs text-slate-400 sm:text-sm">
          Your photo and pin will be public after submission. Avoid faces, number plates and private details.
        </p>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Done state */}
      {phase === 'done' && submitResult && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
            {submitResult.merged ? (
              <GitMerge className="h-6 w-6" />
            ) : (
              <CheckCircle2 className="h-6 w-6" />
            )}
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">
              {submitResult.merged ? 'Merged with Existing Pin!' : 'Hazard Pinned on Live Map!'}
            </h2>
            <p className="mt-1 text-xs text-emerald-200/90">{submitResult.message}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Report Another
            </button>
            {!embedded && (
              <button
                onClick={() => navigate(`/?focus=${submitResult.hazard.id}`)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                View on Map <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Analyzing Loading State */}
      {phase === 'analyzing' && (
        <div className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
            <Loader2 className="h-7 w-7 animate-spin" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Analyzing Road Hazard...</h2>
            <p className="mt-1 text-xs text-slate-400">
              Running object detection, calculating road-frame coverage, and building your explainable severity score.
            </p>
          </div>
        </div>
      )}

      {/* AI Preview Step */}
      {(phase === 'preview' || phase === 'submitting') && previewResult && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-sky-500/35 bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300">
                <ScanSearch className="h-4 w-4" />
                AI Annotated Detection ({previewResult.analysis.box_count} region
                {previewResult.analysis.box_count !== 1 ? 's' : ''})
              </span>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-300">
                {previewResult.analysis.engine}
              </span>
            </div>
            <div className="relative aspect-[16/10] w-full bg-slate-950">
              <img
                src={previewResult.annotated_image_base64}
                alt="AI detected bounding box preview"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Estimated Severity Score
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-3xl font-extrabold text-white">
                    {bd.severity_score}
                  </span>
                  <span className="text-sm text-slate-400">/100</span>
                  <SeverityBadge priority={bd.priority} compact />
                </div>
              </div>
              <div className="text-right text-xs text-slate-400">
                <div>Road Coverage</div>
                <div className="font-mono text-base font-bold text-white">
                  {(bd.bbox_area_ratio * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${prioMeta.barClass}`}
                style={{ width: `${bd.severity_score}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
                <p className="text-[10px] text-slate-400">Visual (max 55)</p>
                <p className="font-mono text-sm font-bold text-white">{bd.visual_score}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
                <p className="text-[10px] text-slate-400">Confidence (max 25)</p>
                <p className="font-mono text-sm font-bold text-sky-300">{bd.conf_score}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
                <p className="text-[10px] text-slate-400">Crowd (max 20)</p>
                <p className="font-mono text-sm font-bold text-emerald-300">{bd.crowd_score}</p>
              </div>
            </div>

            <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-xs leading-relaxed text-slate-300">
              {previewResult.analysis.ai_summary}
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
            <button
              onClick={() => setPhase('input')}
              disabled={phase === 'submitting'}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
            >
              Adjust Photo / Pin
            </button>
            <button
              onClick={handleConfirmPin}
              disabled={phase === 'submitting'}
              className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-sky-500/25 transition hover:from-sky-400 hover:to-blue-500 disabled:opacity-60"
            >
              {phase === 'submitting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Pinning Hazard...
                </>
              ) : (
                <>
                  <MapPin className="h-4 w-4" />
                  Drop Pin on Live Map
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Main Input Form */}
      {phase === 'input' && (
        <form onSubmit={handleAnalyze} className="space-y-5">
          {/* 1. Photo Capture / Upload */}
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
              1. Hazard Photo
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            {localPreviewUrl ? (
              <div className="relative overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
                <img
                  src={localPreviewUrl}
                  alt="Selected road hazard"
                  className="h-52 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" /> Change Photo
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/60 px-4 py-9 text-center transition hover:border-sky-500/70 hover:bg-slate-900"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                  <Camera className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-white">Tap to Snap or Upload Photo</p>
                  <p className="text-xs text-slate-400">
                    Supports rear mobile camera capture &amp; gallery images (JPG/PNG)
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* 2. Hazard Type Selector Chips */}
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-400">
              2. Hazard Type
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {HAZARD_TYPES.map((t) => {
                const active = hazardType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHazardType(t.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? t.activeClass
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="text-xs font-bold">{t.label}</div>
                    <div
                      className={`mt-0.5 text-[10px] ${
                        active ? 'opacity-90' : 'text-slate-400'
                      }`}
                    >
                      {t.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. GPS Pin Adjuster Mini-Map */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                3. Exact Location (Drag Pin or Click Map)
              </label>
              <button
                type="button"
                onClick={handleDetectGps}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
              >
                <Crosshair className="h-3 w-3" /> Auto GPS
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-800">
              <div className="h-44 w-full">
                <MapContainer
                  center={coords}
                  zoom={15}
                  scrollWheelZoom={false}
                  className="h-full w-full z-0 rp-dark-tiles"
                >
                  <StreetTiles />
                  <DraggableLocationPicker position={coords} onChange={setCoords} />
                </MapContainer>
              </div>
              <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-[11px] text-slate-300">
                <span className="font-mono">
                  {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
                </span>
                <span className="text-slate-400">{gpsStatus || 'Drag marker to fine-tune'}</span>
              </div>
            </div>
          </div>

          {/* 4. Optional Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                Ward / Landmark
              </label>
              <input
                type="text"
                value={wardOrArea}
                onChange={(e) => setWardOrArea(e.target.value)}
                placeholder="e.g. Hazratganj Crossing"
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Lucknow"
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              Additional Note (Optional)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Deep crater on left lane near traffic light, dangerous at night..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-3.5 text-sm font-bold text-white shadow-xl shadow-sky-500/25 transition hover:from-sky-400 hover:to-blue-500 active:scale-[0.99]"
          >
            <ScanSearch className="h-4 w-4" />
            Analyze Road Hazard with AI
          </button>
        </form>
      )}
    </div>
  );
}
