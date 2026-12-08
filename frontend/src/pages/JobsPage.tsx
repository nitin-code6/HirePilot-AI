import React, { useState } from 'react';
import { Plus, Search, MapPin, Briefcase, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { Job } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useDebounce } from '../hooks/useDebounce';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const JobsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 300);

  const { data, loading, error, reload } = useAsync(
    () => api.get<Job[]>(`/jobs?search=${encodeURIComponent(debouncedSearch)}`).then((r) => r.data),
    [debouncedSearch]
  );
  const jobs = data ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Jobs</h1>
          <p className="text-sm text-stone-500 mt-1">The roles you're hiring for and how many people have applied.</p>
        </div>
        <Link
          to="/jobs/new"
          className="self-start sm:self-auto px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg shadow-lg shadow-brand-900/10 transition-all flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add a job</span>
        </Link>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-500 absolute left-3 top-3" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search jobs by title or skill"
          aria-label="Search jobs"
          className="w-full bg-white border border-stone-200 rounded-lg pl-10 pr-4 py-2 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/30"
        />
      </div>

      {/* Jobs List */}
      {loading && !data ? (
        <LoadingSpinner message="Loading your jobs…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className={`bg-white border border-stone-200/80 rounded-2xl shadow-card overflow-hidden divide-y divide-stone-200 ${loading ? 'opacity-60' : ''}`}>
          {jobs.length === 0 ? (
            <div className="p-8 text-center text-sm text-stone-500">
              {debouncedSearch ? `No jobs match “${debouncedSearch}”.` : 'No jobs yet. Add your first one: just type the role and the AI writes the rest.'}
            </div>
          ) : (
            jobs.map((job) => (
              <Link key={job.id} to={`/jobs/${job.id}`} className="p-4 sm:p-5 hover:bg-stone-50 transition-colors flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-stone-900 break-words">{job.title}</h3>
                    <StatusBadge status={job.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                    <span className="flex items-center gap-1">
                      <Briefcase className="w-3.5 h-3.5" />
                      {job.department || 'General'}
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {job.location}
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {job.applications_count || 0} applicant{job.applications_count === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(job.requirements || []).slice(0, 5).map((req) => (
                      <span key={req} className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 text-[11px] font-medium border border-stone-300">
                        {req}
                      </span>
                    ))}
                  </div>
                </div>

                <span className="shrink-0 text-sm font-semibold text-stone-700 whitespace-nowrap">
                  {job.salary_range || 'Salary not listed'}
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
};
