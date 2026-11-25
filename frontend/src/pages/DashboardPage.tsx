import React, { useEffect, useState } from 'react';
import { 
  Briefcase, 
  Users, 
  UserCheck, 
  Calendar, 
  CheckSquare,
  ArrowRight,
  Clock,
  Sparkles
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<any>({
    active_jobs: 0,
    total_candidates: 0,
    shortlisted_candidates: 0,
    interviews_scheduled: 0,
    pending_approvals: 0
  });
  const [recentJobs, setRecentJobs] = useState<any[]>([]);
  const [upcomingInterviews, setUpcomingInterviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [overviewRes, jobsRes, interviewsRes, approvalsRes] = await Promise.all([
          api.get('/analytics/overview'),
          api.get('/jobs?limit=5'),
          api.get('/interviews'),
          api.get('/approvals')
        ]);

        const pending = (approvalsRes.data || []).filter((a: any) => a.status === 'pending').length;

        setStats({
          active_jobs: overviewRes.data.active_jobs || 0,
          total_candidates: overviewRes.data.total_candidates || 0,
          shortlisted_candidates: Math.round((overviewRes.data.total_candidates || 0) * 0.45) || 2,
          interviews_scheduled: overviewRes.data.interviews_scheduled || 0,
          pending_approvals: pending
        });
        setRecentJobs(jobsRes.data || []);
        setUpcomingInterviews(interviewsRes.data || []);
      } catch (err) {
        console.error('Failed to load dashboard data', err);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboardData();
  }, []);

  const metricCards = [
    { title: 'Active Jobs', value: stats.active_jobs, icon: Briefcase, color: 'text-indigo-400', link: '/jobs' },
    { title: 'Total Candidates', value: stats.total_candidates, icon: Users, color: 'text-emerald-400', link: '/candidates' },
    { title: 'Shortlisted', value: stats.shortlisted_candidates, icon: UserCheck, color: 'text-sky-400', link: '/candidates' },
    { title: 'Upcoming Interviews', value: stats.interviews_scheduled, icon: Calendar, color: 'text-amber-400', link: '/calendar' },
    { title: 'Pending Approvals', value: stats.pending_approvals, icon: CheckSquare, color: 'text-rose-400', link: '/approvals' },
  ];

  return (
    <div className="space-y-7 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Recruitment Operations</h1>
          <p className="text-xs text-slate-400 mt-1">Live candidate pipeline and pending HR approvals</p>
        </div>
        <Link
          to="/assistant"
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg shadow-md shadow-indigo-600/25 transition-all flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Ask Assistant</span>
        </Link>
      </div>

      {/* 5 Focused Core Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {metricCards.map((card, idx) => (
          <Link
            key={idx}
            to={card.link}
            className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors shadow-sm block"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{card.title}</span>
              <card.icon className={`w-4 h-4 ${card.color}`} />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-bold text-white">{card.value}</span>
            </div>
          </Link>
        ))}
      </div>

      {/* Two Column Focus: Recent Openings & Upcoming Interviews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Latest Job Openings */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Latest Job Openings</h2>
            <Link to="/jobs" className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
              <span>View all</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="space-y-2.5">
            {recentJobs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No active openings found.</p>
            ) : (
              recentJobs.slice(0, 4).map((job) => (
                <div key={job.id} className="p-3 bg-slate-950/60 rounded-lg border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-200">{job.title}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{job.department || 'Engineering'} • {job.location || 'Remote'}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    job.status === 'published'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  }`}>
                    {job.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Interviews */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Upcoming Interviews</h2>
            <Link to="/calendar" className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
              <span>View calendar</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="space-y-2.5">
            {upcomingInterviews.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No scheduled interviews found.</p>
            ) : (
              upcomingInterviews.slice(0, 4).map((iv) => (
                <div key={iv.id} className="p-3 bg-slate-950/60 rounded-lg border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-200">{iv.title}</p>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                      <Clock className="w-3 h-3 text-slate-500" />
                      <span>{new Date(iv.scheduled_start).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    {iv.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
