import React, { useState, useEffect } from 'react';
import {
  X,
  MapPin,
  ExternalLink,
  ThumbsUp,
  CheckCircle2,
  Eye,
  ScanSearch,
  Users,
  Clock,
  Sparkles,
  Loader2,
} from 'lucide-react';
import SeverityBadge from './SeverityBadge';
import {
  HAZARD_TYPE_MAP,
  formatRelativeTime,
  getPriorityMeta,
} from '../lib/constants';

export default function HazardDrawer({
  hazard,
  onClose,
  onConfirm,
  onResolve,
  actionLoading,
}) {
  const [showAnnotated, setShowAnnotated] = useState(true);

  useEffect(() => {
    setShowAnnotated(true);
  }, [hazard?.id]);

  if (!hazard) return null;

  const typeMeta = HAZARD_TYPE_MAP[hazard.hazard_type] || HAZARD_TYPE_MAP.pothole;
  const prioMeta = getPriorityMeta(hazard.priority);
  const bd = hazard.score_breakdown || {
    visual_score: Math.min((hazard.bbox_area_ratio || 0) * 250, 55).toFixed(1),
    conf_score: ((hazard.ai_confidence || 0) * 25).toFixed(1),
    crowd_score: Math.min(Math.max((hazard.confirmations_count || 1) - 1, 0) * 5, 20).toFixed(1),
  };

  const activeImage = showAnnotated
    ? hazard.annotated_image_url || hazard.raw_image_url
    : hazard.raw_image_url || hazard.annotated_image_url;

  const mapsUrl =
    hazard.google_maps_url ||
    `https://www.google.com/maps?q=${hazard.latitude},${hazard.longitude}`;

  const isResolved = hazard.status === 'resolved';

  return (
    <aside
      className="fixed inset-x-0 bottom-0 z-[950] max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-slate-700/80 bg-slate-950/95 shadow-2xl backdrop-blur-2xl transition-all sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-[4.5rem] sm:max-h-none sm:w-[400px] sm:rounded-2xl sm:border"
      aria-label="Hazard details"
    >
      {/* Mobile drag handle */}
      <div className="flex justify-center pt-2.5 sm:hidden">
        <div className="h-1.5 w-12 rounded-full bg-slate-700" />
      </div>

      {/* Header */}
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-800/90 bg-slate-950/95 px-4 py-3.5 backdrop-blur">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${typeMeta.bgClass}`}
            >
              {typeMeta.label}
            </span>
            <SeverityBadge priority={hazard.priority} score={hazard.severity_score} compact />
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isResolved
                  ? 'bg-slate-800 text-slate-300'
                  : hazard.status === 'verified'
                  ? 'bg-sky-500/15 text-sky-300'
                  : 'bg-slate-800/90 text-slate-300'
              }`}
            >
              {hazard.status}
            </span>
          </div>
          <h2 className="text-sm font-bold text-white">
            {hazard.ward_or_area || hazard.city || 'Pinned Road Hazard'}
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-sky-400" />
              {Number(hazard.latitude).toFixed(5)}, {Number(hazard.longitude).toFixed(5)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(hazard.created_at)}
            </span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          title="Close details"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 p-4">
        {/* Before / After Toggle & Photo */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
              {showAnnotated ? (
                <ScanSearch className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-slate-400" />
              )}
              {showAnnotated ? 'AI Bounding-Box View' : 'Original Raw Capture'}
            </span>
            <div className="flex rounded-lg border border-slate-700/80 bg-slate-950 p-0.5 text-[11px]">
              <button
                onClick={() => setShowAnnotated(false)}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  !showAnnotated
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Raw
              </button>
              <button
                onClick={() => setShowAnnotated(true)}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  showAnnotated
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                AI Boxes
              </button>
            </div>
          </div>

          <div className="relative aspect-[16/10] w-full bg-slate-950">
            {activeImage ? (
              <img
                src={activeImage}
                alt={`${hazard.hazard_type} hazard evidence`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                No image attached
              </div>
            )}
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-950/85 px-2.5 py-1 text-[11px] font-semibold text-sky-300 backdrop-blur hover:bg-slate-900 hover:text-sky-200"
            >
              Google Maps <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Severity Score Progress + Explainable Breakdown */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Explainable Severity Score
              </p>
              <p className="text-xs text-slate-400">
                Road area affected: <span className="font-semibold text-slate-200">{((hazard.bbox_area_ratio || 0) * 100).toFixed(1)}%</span>
              </p>
            </div>
            <div className="text-right">
              <span className="font-mono text-2xl font-extrabold text-white">
                {hazard.severity_score}
              </span>
              <span className="text-xs text-slate-400">/100</span>
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${prioMeta.barClass}`}
              style={{ width: `${Math.min(100, Math.max(0, hazard.severity_score || 0))}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2 text-center">
              <p className="text-[10px] font-medium text-slate-400">Visual</p>
              <p className="font-mono text-sm font-bold text-white">
                {Number(bd.visual_score).toFixed(1)}
                <span className="text-[10px] font-normal text-slate-500">/55</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2 text-center">
              <p className="text-[10px] font-medium text-slate-400">AI Conf.</p>
              <p className="font-mono text-sm font-bold text-sky-300">
                {Number(bd.conf_score).toFixed(1)}
                <span className="text-[10px] font-normal text-slate-500">/25</span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2 text-center">
              <p className="text-[10px] font-medium text-slate-400">Crowd</p>
              <p className="font-mono text-sm font-bold text-emerald-300">
                {Number(bd.crowd_score).toFixed(1)}
                <span className="text-[10px] font-normal text-slate-500">/20</span>
              </p>
            </div>
          </div>
        </div>

        {/* AI Summary */}
        {hazard.ai_summary && (
          <div className="rounded-2xl border border-sky-500/20 bg-sky-500/5 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
              <Sparkles className="h-3.5 w-3.5" />
              Municipal Grievance Assessment
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{hazard.ai_summary}</p>
          </div>
        )}

        {/* Confirmations counter */}
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Users className="h-4 w-4 text-sky-400" />
            <span>Citizen confirmations (20m merged)</span>
          </div>
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold text-white">
            {hazard.confirmations_count}x
          </span>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            onClick={() => onConfirm?.(hazard.id)}
            disabled={isResolved || actionLoading}
            className="flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-3 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {actionLoading === 'confirm' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ThumbsUp className="h-4 w-4" />
            )}
            Still There (+1)
          </button>

          <button
            onClick={() => onResolve?.(hazard.id)}
            disabled={isResolved || actionLoading}
            className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {actionLoading === 'resolve' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {isResolved ? 'Fixed' : 'Mark Fixed'}
          </button>
        </div>
      </div>
    </aside>
  );
}
