import { watchHazards } from '../lib/live';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Flame,
  MapPin,
  Layers,
  Crosshair,
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  RefreshCw,
} from 'lucide-react';
import HazardMap from '../components/HazardMap';
import HazardDrawer from '../components/HazardDrawer';
import ReportModal from '../components/ReportModal';
import { fetchHazards, confirmHazard, resolveHazard } from '../lib/api';
import { DEFAULT_CENTER, HAZARD_TYPES } from '../lib/constants';

export default function MapPage({admin}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [hazards, setHazards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeType, setActiveType] = useState('all');
  const [viewMode, setViewMode] = useState('pins'); // 'pins' | 'heatmap'
  const [tileStyle, setTileStyle] = useState('dark'); // 'dark' | 'osm'
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [tracking, setTracking] = useState(false);
  const [accuracy, setAccuracy] = useState(0);
  const [pin, setPin] = useState(null);
  const [live, setLive] = useState(false);
  const [offline, setOffline] = useState(false);
  const request = React.useRef(0);
  const [userCoords, setUserCoords] = useState(null);
  const [selectedHazard, setSelectedHazard] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, variant = 'info') => {
    setToast({ message, variant });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const loadHazards = useCallback(async (typeFilter = activeType) => {
    const seq = ++request.current;
    try {
      setLoading(true);
      const data = await fetchHazards({
        hazard_type: typeFilter === 'all' ? undefined : typeFilter,
      });
      if (seq !== request.current) return [];
      setOffline(false);
      const list = data.hazards || [];
      setHazards(list);

      // Sync open drawer item if still present
      setSelectedHazard((prev) => {
        if (!prev) return null;
        return list.find((h) => h.id === prev.id) || null;
      });

      return list;
    } catch (err) {
      if (seq !== request.current) return [];
      setOffline(true);
      showToast(`Could not load hazards: ${err.message}`, 'error');
      return [];
    } finally {
      if (seq === request.current) setLoading(false);
    }
  }, [activeType, showToast]);

  // Initial fetch & optional ?focus=<id> deep-link support
  useEffect(() => {
    let mounted = true;
    loadHazards(activeType).then((list) => {
      if (!mounted) return;
      const focusId = searchParams.get('focus');
      if (focusId && list.length) {
        const match = list.find((h) => h.id === focusId);
        if (match) {
          setSelectedHazard(match);
          setSearchParams({}, { replace: true });
        }
      }
    });
    return () => {
      mounted = false;
    };
  }, [activeType]);

  useEffect(() => watchHazards(() => loadHazards(), setLive), [loadHazards]);

  useEffect(() => {
    if (!tracking) {
      setUserCoords(null);
      return;
    }
    if (!navigator.geolocation) {
      showToast('GPS unavailable. Tap the map to place a pin.', 'error');
      setTracking(false);
      return;
    }
    let active = true;
    let first = true;
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (!active) return;
      const point = [coords.latitude, coords.longitude];
      setUserCoords(point);
      setAccuracy(Math.round(coords.accuracy));
      if (first) setCenter(point);
      first = false;
    }, error => {
      if (!active) return;
      setTracking(false);
      showToast(error.code === 1 ? 'Location blocked. Allow location or tap the map.' : 'GPS unavailable. Tap the map instead.', 'error');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
    return () => { active = false; navigator.geolocation.clearWatch(watch); };
  }, [tracking, showToast]);

  const stats = useMemo(() => {
    const open = hazards.filter((h) => h.status !== 'resolved');
    const high = open.filter((h) => h.priority === 'HIGH');
    return { open: open.length, high: high.length };
  }, [hazards]);

  const handleConfirm = async (id) => {
    try {
      setActionLoading('confirm');
      const res = await confirmHazard(id);
      const updated = res.hazard;
      setHazards((prev) => prev.map((h) => (h.id === id ? updated : h)));
      setSelectedHazard(updated);
      showToast(
        `Confirmed (${updated.confirmations_count}x).`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleResolve = async (id) => {
    try {
      setActionLoading('resolve');
      const res = await resolveHazard(id);
      const updated = res.hazard;
      setHazards((prev) => prev.map((h) => (h.id === id ? updated : h)));
      setSelectedHazard(updated);
      showToast('Hazard marked as fixed. Thank you for verifying!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleSubmitted = async (result) => {
    if (result.pending) {
      setPin(null);
      showToast(result.message, 'success');
      return;
    }
    setPin(null);
    setActiveType('all');
    setViewMode('pins');
    const updatedList = await loadHazards('all');
    const pinned = result?.hazard;
    if (pinned) {
      const match = updatedList.find((h) => h.id === pinned.id) || pinned;
      setSelectedHazard(match);
      showToast(
        result.merged
          ? `Merged with existing pin within 20m (${pinned.confirmations_count}x confirmed).`
          : `New ${pinned.hazard_type} pinned (Score ${pinned.severity_score}/100)!`,
        result.merged ? 'merge' : 'success'
      );
    }
  };

  return (
    <div className={`relative h-[calc(100dvh-3.5rem)] w-full overflow-hidden bg-slate-950 ${tileStyle === "dark" ? "rp-dark-tiles" : ""}`}>
      {/* Live Interactive Leaflet Map */}
      <HazardMap
        hazards={hazards}
        center={center}
        selectedHazard={selectedHazard}
        location={userCoords}
        accuracy={accuracy}
        pin={pin}
        onPin={point => { setSelectedHazard(null); setPin(point); }}
        onSelectHazard={h => { setPin(null); setSelectedHazard(h); }}
        viewMode={viewMode}
      />

      {/* Floating Filter & Control Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[800] flex flex-col gap-2 px-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        {/* Hazard Type Filter Pills */}
        <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-700/70 bg-slate-950/95 p-1.5 shadow-2xl backdrop-blur-xl no-scrollbar">
          <button
            onClick={() => setActiveType('all')}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeType === 'all'
                ? 'bg-sky-500 text-slate-950 shadow-sm shadow-sky-500/30'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            All
          </button>
          {HAZARD_TYPES.map((t) => {
            const active = activeType === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveType(t.id)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? t.activeClass
                    : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Map View & Utility Toggles */}
        <div className="pointer-events-auto flex items-center gap-1.5 self-start sm:self-auto">
          <div className="flex items-center rounded-xl border border-slate-700/70 bg-slate-950/95 p-1 shadow-xl backdrop-blur-xl">
            <button
              onClick={() => setViewMode('pins')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'pins'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              Pins
            </button>
            <button
              onClick={() => setViewMode('heatmap')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'heatmap'
                  ? 'bg-orange-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Heatmap
            </button>
          </div>

          <button
            onClick={() => setTileStyle((prev) => (prev === 'dark' ? 'osm' : 'dark'))}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-950/95 text-slate-300 shadow-xl backdrop-blur-xl transition hover:bg-slate-800 hover:text-sky-300"
            title={`Switch to ${tileStyle === 'dark' ? 'OpenStreetMap Street' : 'Dark Civic'} tiles`}
          >
            <Layers className="h-4 w-4" />
          </button>

          <button
            onClick={() => { setSelectedHazard(null); setTracking(!tracking); }}
            aria-pressed={tracking}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-950/95 text-slate-300 shadow-xl backdrop-blur-xl transition hover:bg-slate-800 hover:text-sky-300"
            title={tracking ? 'Stop live location' : 'Show my live location'}
          >
            <Crosshair className={tracking ? "h-5 w-5 text-sky-400" : "h-4 w-4"} />
          </button>

          <button
            onClick={() => loadHazards(activeType)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-950/95 text-slate-300 shadow-xl backdrop-blur-xl transition hover:bg-slate-800 hover:text-sky-300"
            title="Refresh live pins"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        </div>
      </div>

      <div className="absolute left-3 top-[112px] z-[710] flex flex-wrap gap-2 text-xs sm:top-20">
        <div className="rounded-full bg-slate-950/95 px-3 py-2 text-slate-100 shadow-lg">
          <span className={offline ? 'text-amber-400' : 'text-emerald-400'}>● </span>
          {offline ? 'Offline' : live ? 'Live' : 'Refreshes every 15s'}
        </div>
        <button className="rounded-full bg-sky-700 px-3 py-2 font-bold text-white shadow-lg"
          onClick={() => { setSelectedHazard(null); if (userCoords) setCenter([...userCoords]); else setTracking(true); }}>
          {userCoords ? 'Recenter ±' + accuracy + ' m' : tracking ? 'Locating…' : 'My location'}
        </button>
        {tracking && <button className="rounded-full bg-slate-950 px-3 text-white" onClick={() => setTracking(false)}>Stop GPS</button>}
      </div>

      {!selectedHazard && <div className="absolute bottom-24 right-4 z-[750] rounded-2xl border border-slate-700 bg-slate-950/95 px-4 py-3 text-xs text-white shadow-xl">
        {pin ? <>
          <div className="mb-1 font-semibold text-sky-300">Drag pin or tap to move</div>
          {pin.map(n => n.toFixed(5)).join(', ')}
          <button className="ml-3 text-sky-300 underline" onClick={() => setPin(null)}>Clear</button>
        </> : 'Tap the map to drop a pin'}
      </div>}

      {/* Bottom-left Compact Legend & Live Counters */}
      <div className="pointer-events-auto absolute bottom-5 left-3 z-[750] hidden flex-col gap-2 rounded-2xl border border-slate-800/90 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-xl sm:flex">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-2 text-xs">
          <div>
            <span className="font-mono text-base font-extrabold text-white">{stats.open}</span>
            <span className="ml-1 text-[11px] text-slate-400">Open</span>
          </div>
          <div className="h-4 w-px bg-slate-800" />
          <div>
            <span className="font-mono text-base font-extrabold text-red-400">{stats.high}</span>
            <span className="ml-1 text-[11px] text-slate-400">High</span>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> HIGH (70–100)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> MED (40–69)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> LOW (0–39)
          </span>
        </div>
      </div>

      {/* Floating Action Button (+ Report Hazard) */}
      <button
        onClick={() => setReportOpen(true)}
        className={`fixed bottom-5 right-4 z-[850] flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-2xl shadow-sky-500/35 transition hover:scale-[1.03] hover:from-sky-400 hover:to-blue-500 active:scale-[0.98] ${
          selectedHazard ? 'sm:right-[26.5rem]' : ''
        }`}
      >
        <Plus className="h-5 w-5" strokeWidth={2.75} />
        <span>{pin ? 'Add photo to pin' : 'Report Hazard'}</span>
      </button>

      {/* Hazard Detail Drawer / Bottom Sheet */}
      <HazardDrawer
        hazard={selectedHazard}
        onClose={() => setSelectedHazard(null)}
        onConfirm={handleConfirm}
        onResolve={admin ? handleResolve : null}
        actionLoading={actionLoading}
      />

      {/* Quick Report Modal */}
      <ReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        initialCoords={pin || userCoords || center}
        onSubmitted={handleSubmitted}
      />

      {/* Status Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[1200] -translate-x-1/2 sm:bottom-6">
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-xl ${
              toast.variant === 'error'
                ? 'border-red-500/40 bg-red-950/95 text-red-200'
                : toast.variant === 'merge'
                ? 'border-amber-500/40 bg-amber-950/95 text-amber-200'
                : toast.variant === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
                : 'border-slate-700 bg-slate-900/95 text-slate-200'
            }`}
          >
            {toast.variant === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : toast.variant === 'merge' ? (
              <GitMerge className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
