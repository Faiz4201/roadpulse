import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  FileSpreadsheet,
  FileText,
  Copy,
  Check,
  AlertTriangle,
  Users,
  Layers,
  Activity,
  ExternalLink,
  MapPin,
  Search,
  RefreshCw,
} from 'lucide-react';
import SeverityBadge from '../components/SeverityBadge';
import {
  fetchHazards,
  fetchStats,
  getCsvExportUrl,
  getPdfExportUrl,
} from '../lib/api';
import {
  DEFAULT_CITY,
  HAZARD_TYPES,
  HAZARD_TYPE_MAP,
  PRIORITY_CONFIG,
  buildGrievanceEmailDraft,
  formatRelativeTime,
} from '../lib/constants';

export default function MunicipalPage() {
  const [hazards, setHazards] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [hRes, sRes] = await Promise.all([
        fetchHazards({
          hazard_type: typeFilter,
          priority: priorityFilter,
          status: statusFilter,
        }),
        fetchStats(),
      ]);
      setHazards(hRes.hazards || []);
      setStats(sRes);
    } catch (err) {
      console.error('Failed loading municipal data:', err);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, priorityFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredHazards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return hazards;
    return hazards.filter(
      (h) =>
        (h.ward_or_area || '').toLowerCase().includes(q) ||
        (h.city || '').toLowerCase().includes(q) ||
        (h.hazard_type || '').toLowerCase().includes(q) ||
        (h.ai_summary || '').toLowerCase().includes(q)
    );
  }, [hazards, searchQuery]);

  const typeChartData = useMemo(() => {
    const counts = Object.fromEntries(HAZARD_TYPES.map((t) => [t.id, 0]));
    (stats?.by_type || []).forEach((item) => {
      counts[item.type] = item.count;
    });
    return HAZARD_TYPES.map((t) => ({
      name: t.label,
      count: counts[t.id] || 0,
      color: t.color,
    }));
  }, [stats]);

  const priorityChartData = useMemo(() => {
    return (stats?.by_priority || []).map((item) => ({
      name: item.priority,
      value: item.count,
      color: PRIORITY_CONFIG[item.priority]?.color || '#64748b',
    }));
  }, [stats]);

  const handleCopyEmail = async () => {
    const draft = buildGrievanceEmailDraft(filteredHazards, DEFAULT_CITY);
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      window.prompt('Copy the grievance email draft below:', draft);
    }
  };

  const exportFilters = {
    hazard_type: typeFilter,
    priority: priorityFilter,
    status: statusFilter,
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Export Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
            Municipal Dossier &amp; Analytics
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Civic Reporting Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Structured road quality intelligence ready for Municipal Corporation / PWD submission.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={getCsvExportUrl(exportFilters)}
            download="roadpulse_hazards_report.csv"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            Export CSV
          </a>
          <a
            href={getPdfExportUrl(exportFilters)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-sky-500/25 transition hover:from-sky-400 hover:to-blue-500"
          >
            <FileText className="h-4 w-4" />
            Generate PDF Dossier
          </a>
          <a className="rounded-xl bg-sky-700 px-4 py-3 text-sm font-semibold"
            href={'mailto:?subject='+encodeURIComponent('Road hazard report')+'&body='+encodeURIComponent(buildGrievanceEmailDraft(filteredHazards, DEFAULT_CITY))}>
            Open government email draft
          </a>
          <p className="text-xs text-slate-300">Enter the authority’s verified address and attach the downloaded files before sending.</p>
          <button
            onClick={handleCopyEmail}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-300 transition hover:bg-sky-500/20"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Draft Copied!' : 'Copy Grievance Email Draft'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Open Hazards</span>
            <Activity className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-white">
            {stats?.total_open ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats?.resolved_count ?? 0} resolved to date
          </p>
        </div>

        <div className="rounded-2xl border border-red-500/25 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">High Priority</span>
            <AlertTriangle className="h-4 w-4 text-red-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-red-400">
            {stats?.high_priority_count ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Severity score &gt;= 70</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Confirmations</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-white">
            {stats?.total_confirmations ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Deduplicated citizen votes</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Most Affected</span>
            <Layers className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold capitalize text-white">
            {stats?.most_affected_type || '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Avg severity {stats?.avg_severity ?? 0}/100
          </p>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-white">Open Hazards by Category</h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {typeChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <h2 className="mb-3 text-sm font-bold text-white">Priority Distribution</h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={priorityChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={76}
                  paddingAngle={4}
                >
                  {priorityChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f8fafc',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center justify-center gap-4 text-[11px] font-semibold">
            {priorityChartData.map((item) => (
              <span key={item.name} className="inline-flex items-center gap-1.5 text-slate-300">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.name}: <span className="font-mono text-white">{item.value}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Filterable Hazard Register Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75">
        <div className="flex flex-col gap-3 border-b border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Types</option>
              {HAZARD_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Priorities</option>
              <option value="HIGH">HIGH (70+)</option>
              <option value="MEDIUM">MEDIUM (40-69)</option>
              <option value="LOW">LOW (0-39)</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="verified">Verified</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ward, city..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <button
              onClick={loadData}
              className="rounded-xl border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:text-sky-300"
              title="Refresh register"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Evidence</th>
                <th className="px-4 py-3">Hazard &amp; Location</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Conf.</th>
                <th className="px-4 py-3">Review summary</th>
                <th className="px-4 py-3 text-right">Links</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredHazards.map((h) => {
                const tMeta = HAZARD_TYPE_MAP[h.hazard_type] || HAZARD_TYPE_MAP.pothole;
                return (
                  <tr key={h.id} className="transition hover:bg-slate-800/35">
                    <td className="px-4 py-3">
                      <img
                        src={h.annotated_image_url || h.raw_image_url}
                        alt={h.hazard_type}
                        className="h-11 w-16 rounded-lg border border-slate-700 object-cover"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tMeta.bgClass}`}
                      >
                        {tMeta.label}
                      </span>
                      <div className="mt-1 font-semibold text-white">
                        {h.ward_or_area || h.city || 'Pinned Location'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {formatRelativeTime(h.created_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <SeverityBadge priority={h.priority} score={h.severity_score} compact />
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          h.status === 'resolved'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : h.status === 'verified'
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-white">
                      {h.confirmations_count}x
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[11px] leading-relaxed text-slate-300">
                      {h.ai_summary}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/?focus=${h.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-500 hover:text-sky-300"
                        >
                          <MapPin className="h-3 w-3" /> Map
                        </Link>
                        <a
                          href={
                            h.google_maps_url ||
                            `https://www.google.com/maps?q=${h.latitude},${h.longitude}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold text-sky-300 hover:border-sky-500"
                        >
                          GPS <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && filteredHazards.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                    No road hazards match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
