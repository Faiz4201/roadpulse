import React from 'react';
import { getPriorityMeta } from '../lib/constants';

export default function SeverityBadge({ priority = 'LOW', score, compact = false }) {
  const meta = getPriorityMeta(priority);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-wide ${
        meta.badgeClass
      } ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
      {typeof score === 'number' && (
        <span className="border-l border-current/25 pl-1.5 font-mono font-bold">
          {score}
        </span>
      )}
    </span>
  );
}
