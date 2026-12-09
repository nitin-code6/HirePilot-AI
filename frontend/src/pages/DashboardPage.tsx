import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BellRing, Briefcase, CalendarDays, MessageCircleHeart, MessageSquareText, PartyPopper, Plus, UserPlus, Video,
} from 'lucide-react';
import api from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../contexts/AuthContext';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { timeAgo } from '../utils/formatters';

interface InterviewRow {
  id: string; name: string; job_id: string; job_title: string; round: string; when: string;
  interviewer?: string | null; meeting_link?: string | null;
}
interface Home {
  approvals: { count: number; top: { id: string; title: string }[] };
  new_applicants: { count: number; top: { id: string; name: string; job_id: string; job_title: string; score: number | null; applied_at: string }[] };
  upcoming_interviews: InterviewRow[];
  feedback_waiting: InterviewRow[];
  live_jobs: { count: number; top: { id: string; title: string; applicants: number; good_matches: number; interview_target: number; next_check_on: string | null }[] };
}

const greeting = (): string => {
  const h = new Date().getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const Card: React.FC<{ icon: React.ElementType; tone: string; title: string; action?: React.ReactNode; children: React.ReactNode }> = ({
  icon: Icon, tone, title, action, children,
}) => (
  <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 min-w-0 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2.5 text-base font-bold text-stone-900">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
        {title}
      </h2>
      {action}
    </div>
    {children}
  </section>
);

const more = (to: string, label: string) => (
  <Link to={to} className="shrink-0 text-sm font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center gap-1">
    {label} <ArrowRight className="w-3.5 h-3.5" />
  </Link>
);

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const firstName = user?.full_name?.split(' ')[0] || 'there';
  const { data, loading, error, reload } = useAsync(() => api.get<Home>('/home').then((r) => r.data), []);

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-medium text-stone-500">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">{greeting()}, {firstName} 👋</h1>
        <p className="mt-1 text-sm text-stone-500">Here's what needs you today.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/assistant" className="text-sm font-semibold text-stone-700 hover:text-stone-900 inline-flex items-center gap-1.5">
          <MessageCircleHeart className="w-4 h-4" /> Ask HirePilot
        </Link>
        <Link to="/jobs/new"
          className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors inline-flex items-center gap-2">
          <Plus className="w-4 h-4" /> Write a new job
        </Link>
      </div>
    </div>
  );

  if (loading && !data) return <div className="space-y-8 max-w-5xl mx-auto">{header}<LoadingSpinner message="Getting your day ready…" /></div>;
  if (error || !data) return <div className="space-y-8 max-w-5xl mx-auto">{header}<ErrorState message={error ?? 'No data'} onRetry={reload} /></div>;

  const { approvals, new_applicants: fresh, feedback_waiting: waiting, upcoming_interviews: coming, live_jobs: live } = data;
  const allClear = approvals.count === 0 && fresh.count === 0 && waiting.length === 0;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {header}

      {approvals.count > 0 && (
        <Link to="/approvals"
          className="flex items-center gap-4 rounded-2xl border border-accent-200 bg-accent-50 p-4 sm:p-5 transition-colors hover:bg-accent-100/70">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-accent-600 shadow-card">
            <BellRing className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-stone-900">
              {approvals.count === 1 ? '1 thing needs your OK' : `${approvals.count} things need your OK`}
            </span>
            <span className="block text-sm text-stone-600 truncate">{approvals.top.map((a) => a.title).join(' · ')}</span>
          </span>
          <span className="hidden sm:inline-flex shrink-0 rounded-xl bg-accent-500 px-4 py-2 text-sm font-semibold text-white">Review</span>
          <ArrowRight className="sm:hidden h-5 w-5 shrink-0 text-accent-600" />
        </Link>
      )}

      {allClear && (
        <div className="flex items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50 p-4 sm:p-5">
          <PartyPopper className="h-6 w-6 text-brand-700 shrink-0" />
          <p className="text-sm text-stone-700">
            <span className="font-bold text-stone-900">You're all caught up.</span> Your AI team keeps an eye on your jobs and will ask you when something needs a decision.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {fresh.count > 0 && (
          <Card icon={UserPlus} tone="bg-accent-100 text-accent-700" title={`${fresh.count} new ${fresh.count === 1 ? 'person' : 'people'} applied`}>
            <ul className="divide-y divide-stone-100">
              {fresh.top.map((p) => (
                <li key={p.id}>
                  <Link to={`/jobs/${p.job_id}`} className="py-2.5 flex items-center justify-between gap-3 hover:bg-stone-50 rounded-lg -mx-2 px-2">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-stone-900 truncate">{p.name}</span>
                      <span className="block text-xs text-stone-500 truncate">{p.job_title} · {timeAgo(p.applied_at)}</span>
                    </span>
                    {p.score !== null && (
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${p.score >= 60 ? 'bg-brand-100 text-brand-800' : 'bg-stone-100 text-stone-700'}`}>
                        {p.score}% match
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {waiting.length > 0 && (
          <Card icon={MessageSquareText} tone="bg-amber-100 text-amber-700" title="Waiting for interview feedback">
            <ul className="divide-y divide-stone-100">
              {waiting.map((iv) => (
                <li key={iv.id} className="py-2.5">
                  <p className="text-sm font-semibold text-stone-900">{iv.name} · {iv.round}</p>
                  <p className="text-xs text-stone-500">{iv.when}{iv.interviewer ? ` with ${iv.interviewer}` : ''}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-stone-500">Interviewers get a reminder if feedback is a day late.</p>
          </Card>
        )}

        <Card icon={CalendarDays} tone="bg-violet-100 text-violet-700" title="Coming up" action={more('/calendar', 'Calendar')}>
          {coming.length === 0 ? (
            <p className="py-3 text-sm text-stone-500">No interviews booked. Invite people from a job's page.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {coming.map((iv) => (
                <li key={iv.id} className="py-2.5 flex items-center justify-between gap-3">
                  <Link to={`/jobs/${iv.job_id}`} className="min-w-0">
                    <span className="block text-sm font-semibold text-stone-900 truncate">{iv.name} · {iv.round}</span>
                    <span className="block text-xs text-stone-500 truncate">{iv.when}{iv.interviewer ? ` with ${iv.interviewer}` : ''}</span>
                  </Link>
                  {iv.meeting_link && (
                    <a href={iv.meeting_link} target="_blank" rel="noreferrer" aria-label={`Video call with ${iv.name}`}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">
                      <Video className="w-3.5 h-3.5" /> Join
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card icon={Briefcase} tone="bg-brand-100 text-brand-700" title={`Live jobs (${live.count})`} action={more('/jobs', 'All jobs')}>
          {live.top.length === 0 ? (
            <p className="py-3 text-sm text-stone-500">
              Nothing live yet. <Link to="/jobs/new" className="font-semibold text-brand-700 hover:underline">Write a job</Link>: just type the role.
            </p>
          ) : (
            <ul className="space-y-3">
              {live.top.map((j) => {
                const wanted = Math.max(1, j.interview_target);
                const pct = Math.min(100, Math.round((j.good_matches / wanted) * 100));
                return (
                  <li key={j.id}>
                    <Link to={`/jobs/${j.id}`} className="block rounded-xl -mx-2 px-2 py-1.5 hover:bg-stone-50">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-semibold text-stone-900 truncate">{j.title}</span>
                        <span className="shrink-0 text-xs text-stone-500">{j.applicants} applied</span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-stone-100 overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-stone-500">
                        {j.good_matches} of {wanted} good matches to interview
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};
