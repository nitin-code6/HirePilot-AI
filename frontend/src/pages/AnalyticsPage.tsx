import React from 'react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import api from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';

interface Overview {
  total_jobs: number;
  active_jobs: number;
  total_applications: number;
  shortlisted_applications: number;
  shortlisted_rate: number | null;
  hired_count: number;
  avg_time_to_hire_days: number | null;
}

interface TrendPoint { month: string; year: number; applications: number; interviews: number; hires: number }
interface FunnelStage { stage: string; count: number }

const tooltipStyle = { backgroundColor: '#ffffff', borderColor: '#e7e5e4', borderRadius: '12px', color: '#292524', boxShadow: '0 4px 12px rgba(41,37,36,0.08)' };

const StatCard: React.FC<{ label: string; value: string; note: string; color: string }> = ({ label, value, note, color }) => (
  <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5">
    <span className="text-sm font-semibold text-stone-500">{label}</span>
    <div className={`text-3xl font-extrabold mt-2 ${color}`}>{value}</div>
    <p className="text-xs text-stone-500 mt-1">{note}</p>
  </div>
);

export const AnalyticsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [ov, tr, fn] = await Promise.all([
      api.get<Overview>('/analytics/overview'),
      api.get<TrendPoint[]>('/analytics/trends'),
      api.get<FunnelStage[]>('/analytics/funnel'),
    ]);
    return { overview: ov.data, trends: tr.data, funnel: fn.data };
  }, []);

  const header = (
    <div>
      <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Insights</h1>
      <p className="text-sm text-stone-500 mt-1">How your hiring is trending, worked out from your own data.</p>
    </div>
  );

  if (loading && !data) return <div className="space-y-8">{header}<LoadingSpinner message="Crunching the numbers…" /></div>;
  if (error || !data) return <div className="space-y-8">{header}<ErrorState message={error ?? 'No data'} onRetry={reload} /></div>;

  const { overview, trends, funnel } = data;
  const hasTrendData = trends.some((t) => t.applications || t.interviews || t.hires);

  return (
    <div className="space-y-8">
      {header}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <StatCard
          label="Shortlist rate"
          color="text-emerald-700"
          value={overview.shortlisted_rate === null ? '—' : `${overview.shortlisted_rate}%`}
          note={overview.total_applications
            ? `${overview.shortlisted_applications} of ${overview.total_applications} applications reached shortlist or later`
            : 'No applications yet'}
        />
        <StatCard
          label="Average time to hire"
          color="text-brand-700"
          value={overview.avg_time_to_hire_days === null ? '—' : `${overview.avg_time_to_hire_days} days`}
          note={overview.hired_count ? `Across ${overview.hired_count} hire(s), application to hire` : 'No hires recorded yet'}
        />
        <StatCard
          label="Jobs posted"
          color="text-amber-700"
          value={String(overview.total_jobs)}
          note={`${overview.active_jobs} currently published`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 sm:p-6 min-w-0">
          <h2 className="text-base font-bold text-stone-900 mb-6">The last 6 months</h2>
          {hasTrendData ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trends}>
                  <defs>
                    <linearGradient id="colorApps" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1e7a6b" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#1e7a6b" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="month" stroke="#78716c" fontSize={12} />
                  <YAxis stroke="#78716c" fontSize={12} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" name="Applications" dataKey="applications" stroke="#1e7a6b" fillOpacity={1} fill="url(#colorApps)" />
                  <Area type="monotone" name="Interviews" dataKey="interviews" stroke="#f2643a" fillOpacity={0} />
                  <Area type="monotone" name="Hires" dataKey="hires" stroke="#d97706" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-stone-500">No applications, interviews or hires in the last 6 months.</p>
          )}
        </div>

        <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 sm:p-6 min-w-0">
          <h2 className="text-base font-bold text-stone-900 mb-6">Where candidates are</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnel} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false} />
                <XAxis type="number" stroke="#78716c" fontSize={12} allowDecimals={false} />
                <YAxis type="category" dataKey="stage" stroke="#78716c" fontSize={12} width={80} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#f5f5f4' }} />
                <Bar dataKey="count" name="Count" fill="#1e7a6b" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
