import React from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  icon?: React.ReactNode;
}

export const MetricCard: React.FC<MetricCardProps> = ({ label, value, subtext, badge, icon }) => {
  return (
    <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 shadow-lg shadow-stone-900/5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-stone-600 uppercase tracking-wider">{label}</span>
        {icon && <div className="text-stone-600">{icon}</div>}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl font-bold text-stone-900">{value}</span>
        {badge && (
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            {badge}
          </span>
        )}
      </div>
      {subtext && <p className="text-xs text-stone-500 mt-1">{subtext}</p>}
    </div>
  );
};
