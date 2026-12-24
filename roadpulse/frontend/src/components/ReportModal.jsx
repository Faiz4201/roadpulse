import React from 'react';
import { X } from 'lucide-react';
import ReportPage from '../pages/ReportPage';

export default function ReportModal({ isOpen, onClose, initialCoords, onSubmitted }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Report road hazard"
    >
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-700/80 bg-slate-950 shadow-2xl sm:rounded-3xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-20 rounded-xl border border-slate-700/80 bg-slate-900/90 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          title="Close"
        >
          <X className="h-4 w-4" />
        </button>
        <ReportPage
          embedded
          initialCoords={initialCoords}
          onSuccess={(result) => {
            onSubmitted?.(result);
            onClose?.();
          }}
        />
      </div>
    </div>
  );
}
