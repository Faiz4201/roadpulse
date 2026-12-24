export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '')
).replace(/\/$/, '');

export const DEFAULT_CENTER = [
  Number(import.meta.env.VITE_DEFAULT_LAT) || 26.8467,
  Number(import.meta.env.VITE_DEFAULT_LNG) || 80.9462,
];

export const DEFAULT_CITY = import.meta.env.VITE_DEFAULT_CITY || 'Lucknow';

export const HAZARD_TYPES = [
  {
    id: 'pothole',
    label: 'Pothole',
    shortLabel: 'Pothole',
    description: 'Craters, cracks & broken asphalt',
    color: '#ef4444',
    bgClass: 'bg-red-500/15 text-red-300 border-red-500/35',
    activeClass: 'bg-red-500 text-white border-red-400 shadow-lg shadow-red-500/25',
  },
  {
    id: 'waterlogging',
    label: 'Waterlogging',
    shortLabel: 'Water',
    description: 'Flooded lanes & deep puddles',
    color: '#3b82f6',
    bgClass: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
    activeClass: 'bg-blue-500 text-white border-blue-400 shadow-lg shadow-blue-500/25',
  },
  {
    id: 'speedbreaker',
    label: 'Speedbreaker',
    shortLabel: 'Hump',
    description: 'Unmarked or steep road humps',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/25',
  },
  {
    id: 'blockage',
    label: 'Blockage',
    shortLabel: 'Blockage',
    description: 'Debris, trees & road work',
    color: '#f97316',
    bgClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    activeClass: 'bg-orange-500 text-white border-orange-400 shadow-lg shadow-orange-500/25',
  },
];

export const HAZARD_TYPE_MAP = Object.fromEntries(
  HAZARD_TYPES.map((item) => [item.id, item])
);

export const PRIORITY_CONFIG = {
  HIGH: {
    label: 'HIGH',
    color: '#ef4444',
    dotClass: 'bg-red-500',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/40',
    barClass: 'bg-gradient-to-r from-orange-500 to-red-500',
  },
  MEDIUM: {
    label: 'MEDIUM',
    color: '#f59e0b',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    barClass: 'bg-gradient-to-r from-yellow-400 to-amber-500',
  },
  LOW: {
    label: 'LOW',
    color: '#10b981',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    barClass: 'bg-gradient-to-r from-sky-400 to-emerald-400',
  },
};

export function getPriorityMeta(priority) {
  return PRIORITY_CONFIG[(priority || 'LOW').toUpperCase()] || PRIORITY_CONFIG.LOW;
}

export function getMarkerColor(hazard) {
  if (hazard.status === 'resolved') return '#64748b';
  if (hazard.severity_score >= 70 || hazard.priority === 'HIGH') return '#ef4444';
  if (hazard.severity_score >= 40 || hazard.priority === 'MEDIUM') return '#f59e0b';
  return '#10b981';
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function buildGrievanceEmailDraft(hazards, city = DEFAULT_CITY) {
  const open = hazards.filter((h) => h.status !== 'resolved');
  const high = open.filter((h) => h.priority === 'HIGH');
  const totalConf = open.reduce((sum, h) => sum + (h.confirmations_count || 1), 0);
  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const topList = high
    .slice(0, 6)
    .map(
      (h, idx) =>
        `${idx + 1}. [${h.hazard_type.toUpperCase()} | Score ${h.severity_score}/100 | ${h.confirmations_count}x confirmed] ${h.ward_or_area || h.city} — https://www.google.com/maps?q=${h.latitude},${h.longitude}`
    )
    .join('\n');

  return `Subject: Urgent Civic Grievance: ${high.length} High-Priority Road Hazards in ${city} (${dateStr})

To:
The Municipal Commissioner / Executive Engineer (Roads & PWD)
${city} Municipal Corporation

Respected Sir/Madam,

I am submitting an AI-verified, crowdsourced road safety dossier compiled via RoadPulse covering ${open.length} active ground-level road hazards in ${city} (${totalConf} total citizen confirmations, deduplicated within a 20m radius).

Priority Breakdown:
- HIGH Priority (Score >= 70): ${high.length}
- MEDIUM Priority (Score 40-69): ${open.filter((h) => h.priority === 'MEDIUM').length}
- LOW Priority (Score < 40): ${open.filter((h) => h.priority === 'LOW').length}

Most Urgent Locations Requiring Immediate Repair:
${topList || 'See attached CSV/PDF dossier for full coordinates.'}

Attached: RoadPulse Municipal Grievance Dossier (PDF with AI bounding-box evidence photos) and structured CSV register with exact GPS links.

Requesting inspection, repair timeline, and grievance tracking reference number.

Sincerely,
Concerned Citizens — RoadPulse Civic Monitoring Network`;
}
