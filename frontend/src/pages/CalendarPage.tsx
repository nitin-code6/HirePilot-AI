import React from 'react';
import { Calendar as CalendarIcon, Clock, Video } from 'lucide-react';
import api from '../services/api';
import { Interview } from '../types';
import { useAsync } from '../hooks/useAsync';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';

const InterviewCard: React.FC<{ iv: Interview; past?: boolean }> = ({ iv, past }) => {
  const start = new Date(iv.scheduled_start);
  // A scheduled interview whose time has passed is waiting for its outcome to be recorded
  const awaitingOutcome = past && iv.status === 'scheduled';
  return (
    <div className={`bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 space-y-4 ${past ? 'opacity-80' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-stone-900 leading-snug min-w-0 break-words">{iv.title}</h3>
        <StatusBadge status={awaitingOutcome ? 'pending' : iv.status} label={awaitingOutcome ? 'Awaiting outcome' : undefined} />
      </div>

      <div className="space-y-2 text-xs text-stone-600">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-3.5 h-3.5 text-stone-500" />
          <span>{start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-stone-500" />
          <span>{start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        {iv.meeting_link && !past && (
          <div className="flex items-center gap-2 text-brand-700 font-mono min-w-0">
            <Video className="w-3.5 h-3.5 text-brand-700 shrink-0" />
            <a href={iv.meeting_link} target="_blank" rel="noreferrer" className="hover:underline truncate">
              {iv.meeting_link}
            </a>
          </div>
        )}
      </div>

      {iv.notes && (
        <div className="p-2.5 bg-stone-50 rounded-lg border border-stone-200 text-xs text-stone-700">{iv.notes}</div>
      )}
    </div>
  );
};

export const CalendarPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(
    () => api.get<Interview[]>('/interviews').then((r) => r.data),
    []
  );

  const now = Date.now();
  const all = data ?? [];
  const isOpen = (iv: Interview) => iv.status === 'scheduled' || iv.status === 'rescheduled';
  const upcoming = all
    .filter((iv) => isOpen(iv) && new Date(iv.scheduled_start).getTime() >= now)
    .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));
  const past = all
    .filter((iv) => !upcoming.includes(iv))
    .sort((a, b) => Date.parse(b.scheduled_start) - Date.parse(a.scheduled_start));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Interviews</h1>
        <p className="text-sm text-stone-500 mt-1">Who you're meeting next, with their call links in one place.</p>
      </div>

      {loading && !data ? (
        <LoadingSpinner message="Opening your calendar…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-stone-700">Coming up ({upcoming.length})</h2>
            {upcoming.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
                Nothing booked yet. Ask HirePilot to line up some interviews. ☕
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {upcoming.map((iv) => <InterviewCard key={iv.id} iv={iv} />)}
              </div>
            )}
          </section>

          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-stone-700">Earlier ({past.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {past.map((iv) => <InterviewCard key={iv.id} iv={iv} past />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
