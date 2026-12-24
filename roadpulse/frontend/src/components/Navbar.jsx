import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Map, PlusCircle, Building2, Activity, ShieldCheck } from 'lucide-react';

export default function Navbar({ health }) {
  const { pathname } = useLocation();

  const navItems = [
    { to: '/', label: 'Live Map', icon: Map },
    { to: '/report', label: 'Report', icon: PlusCircle },
    { to: '/municipal', label: 'Municipal', icon: Building2 },
  ];

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-3 sm:px-5">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 shadow-lg shadow-sky-500/25">
            <Activity className="h-5 w-5 text-white" strokeWidth={2.5} />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-emerald-400" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-white">
                Road<span className="text-sky-400">Pulse</span>
              </span>
              {health?.demo_mode && (
                <span className="hidden rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300 sm:inline-block">
                  Demo
                </span>
              )}
            </div>
            <p className="hidden text-[10px] font-medium text-slate-400 sm:block">
              Ground-Level Civic Hazard Map
            </p>
          </div>
        </Link>

        {/* Center Navigation */}
        <nav className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/80 p-1">
          {navItems.map(({ to, label, icon: Icon }) => {
            const active = pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all sm:px-3.5 ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-sm shadow-sky-500/30'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right status badge */}
        <div className="hidden items-center gap-2 md:flex">
          <div className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1 text-[11px] font-medium text-slate-300">
            <ShieldCheck
              className={`h-3.5 w-3.5 ${health?.status === 'ok' ? 'text-emerald-400' : 'text-slate-500'}`}
            />
            <span>
              {health?.status === 'ok'
                ? health.demo_mode
                  ? 'Local AI + 20m Dedup'
                  : 'PostGIS Live'
                : 'Connecting API...'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
