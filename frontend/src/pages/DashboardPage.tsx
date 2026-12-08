import React from 'react';
import { Briefcase, Users, Star, CalendarDays, CheckCircle2, ArrowRight, Clock, MessageCircleHeart, BellRing } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { ApprovalRequest, Interview, Job } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../contexts/AuthContext';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';

interface Overview {
  active_jobs: number;
  total_candidates: number;
  shortlisted_candidates: number;
  upcoming_interviews: number;
}

const greeting = (): string => {
  const h = new Date().getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const firstName = user?.full_name?.split(' ')[0] || 'there';

  const { data, loading, error, reload } = useAsync(async () => {
    const [overviewRes, jobsRes, interviewsRes, approvalsRes] = await Promise.all([
      api.get<Overview>('/analytics/overview'),
      api.get<Job[]>('/jobs?limit=5'),
      api.get<Interview[]>('/interviews'),
      api.get<ApprovalRequest[]>('/approvals'),
    ]);
    const now = Date.now();
    return {
      overview: overviewRes.data,
      recentJobs: jobsRes.data,
      upcomingInterviews: interviewsRes.data
        .filter((iv) => iv.status === 'scheduled' && Date.parse(iv.scheduled_start) >= now)
        .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start)),
      pendingApprovals: approvalsRes.data.filter((a) => a.status === 'pending').length,
    };
  }, []);

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-medium text-stone-500">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
          {greeting()}, {firstName} 👋
        </h1>
        <p className="mt-1 text-sm text-stone-500">Here's how your hiring is going today.</p>
      </div>
      <Link
        to="/assistant"
        className="self-start sm:self-auto px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors flex items-center gap-2"
      >
        <MessageCircleHeart className="w-4 h-4" />
        Ask HirePilot
      </Link>
    </div>
  );

  if (loading && !data) return <div className="space-y-8 max-w-6xl mx-auto">{header}<LoadingSpinner message="Getting your day ready…" /></div>;
  if (error || !data) return <div className="space-y-8 max-w-6xl mx-auto">{header}<ErrorState message={error ?? 'No data'} onRetry={reload} /></div>;

  const { overview, recentJobs, upcomingInterviews, pendingApprovals } = data;
  const tiles = [
    { title: 'Open jobs', value: overview.active_jobs, icon: Briefcase, tone: 'bg-brand-50 text-brand-700', link: '/jobs' },
    { title: 'Candidates', value: overview.total_candidates, icon: Users, tone: 'bg-sky-50 text-sky-700', link: '/candidates' },
    { title: 'Shortlisted', value: overview.shortlisted_candidates, icon: Star, tone: 'bg-amber-50 text-amber-700', link: '/candidates' },
    { title: 'Interviews ahead', value: overview.upcoming_interviews, icon: CalendarDays, tone: 'bg-violet-50 text-violet-700', link: '/calendar' },
    { title: 'Waiting on you', value: pendingApprovals, icon: CheckCircle2, tone: 'bg-accent-50 text-accent-600', link: '/approvals' },
  ];

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {header}

      {pendingApprovals > 0 && (
        <Link
          to="/approvals"
          className="flex items-center gap-4 rounded-2xl border border-accent-200 bg-accent-50 p-4 sm:p-5 transition-colors hover:bg-accent-100/70"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-accent-600 shadow-card">
            <BellRing className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-stone-900">
              {pendingApprovals === 1 ? '1 thing needs your OK' : `${pendingApprovals} things need your OK`}
            </span>
            <span className="block text-sm text-stone-600">Emails, interviews and job posts wait here until you approve them.</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-accent-600" />
        </Link>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {tiles.map((t) => (
          <Link
            key={t.title}
            to={t.link}
            className="group bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 transition-shadow hover:shadow-lift min-w-0"
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${t.tone}`}>
              <t.icon className="h-[18px] w-[18px]" />
            </span>
            <p className="mt-4 text-3xl font-extrabold text-stone-900">{t.value ?? 0}</p>
            <p className="mt-0.5 text-sm font-medium text-stone-500 group-hover:text-stone-700">{t.title}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-stone-900">Latest jobs</h2>
            <Link to="/jobs" className="text-sm font-semibold text-brand-700 hover:text-brand-800 flex items-center gap-1">
              See all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {recentJobs.length === 0 ? (
            <p className="py-6 text-center text-sm text-stone-500">
              No jobs yet. <Link to="/jobs/new" className="font-semibold text-brand-700 hover:underline">Post your first one</Link>.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {recentJobs.slice(0, 4).map((job) => (
                <li key={job.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 truncate">{job.title}</p>
                    <p className="text-xs text-stone-500 mt-0.5 truncate">{job.department || 'Engineering'} · {job.location || 'Remote'}</p>
                  </div>
                  <StatusBadge status={job.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-stone-900">Coming up</h2>
            <Link to="/calendar" className="text-sm font-semibold text-brand-700 hover:text-brand-800 flex items-center gap-1">
              Calendar <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {upcomingInterviews.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-stone-500">Your calendar is clear. ☕</p>
              <Link to="/assistant" className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
                Ask HirePilot to line up interviews
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-stone-100">
              {upcomingInterviews.slice(0, 4).map((iv) => (
                <li key={iv.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 truncate">{iv.title}</p>
                    <p className="flex items-center gap-1.5 mt-0.5 text-xs text-stone-500">
                      <Clock className="w-3 h-3" />
                      {new Date(iv.scheduled_start).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <StatusBadge status={iv.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
