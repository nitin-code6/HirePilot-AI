import React from 'react';
import { formatLabel } from '../utils/formatters';

interface StatusBadgeProps {
  status: string;
  label?: string;
}

const GREEN = new Set(['published', 'approved', 'hired', 'completed', 'offer_extended']);
const AMBER = new Set(['pending', 'pending_approval', 'screened', 'draft', 'applied', 'rescheduled']);
const RED = new Set(['rejected', 'closed', 'failed', 'cancelled']);
const INDIGO = new Set(['shortlisted', 'interview_scheduled', 'scheduled']);

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const s = (status || '').toLowerCase();
  let colorStyles = 'bg-stone-100 text-stone-700 border-stone-300';

  if (GREEN.has(s)) colorStyles = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  else if (AMBER.has(s)) colorStyles = 'bg-amber-50 text-amber-700 border-amber-200';
  else if (RED.has(s)) colorStyles = 'bg-rose-50 text-rose-700 border-rose-200';
  else if (INDIGO.has(s)) colorStyles = 'bg-brand-50 text-brand-700 border-brand-200';

  return (
    <span className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${colorStyles}`}>
      {label ?? formatLabel(status)}
    </span>
  );
};
