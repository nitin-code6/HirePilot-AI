import React from 'react';
import { Briefcase, MapPin, Users, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from './StatusBadge';

export interface StructuredJob {
  id: string;
  title: string;
  department?: string;
  location?: string;
  min_experience_years?: number;
  status: string;
  salary_range?: string;
  applications_count?: number;
  requirements?: string[];
}

export const StructuredJobCard: React.FC<{ job: StructuredJob }> = ({ job }) => {
  return (
    <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 hover:border-stone-300 transition-all  min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-stone-900 leading-tight break-words">{job.title}</h4>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-stone-600">
            <span className="flex items-center gap-1">
              <Briefcase className="w-3.5 h-3.5 text-stone-500" />
              {job.department || 'Engineering'}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-stone-500" />
              {job.location || 'Remote'}
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-stone-500" />
              {job.applications_count || 0} applicants
            </span>
          </div>
        </div>
        <StatusBadge status={job.status} />
      </div>

      {job.requirements && job.requirements.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {job.requirements.slice(0, 4).map((r) => (
            <span key={r} className="px-2 py-0.5 bg-stone-50 border border-stone-200 text-stone-700 text-[11px] rounded">
              {r}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3.5 pt-3 border-t border-stone-200 flex items-center justify-between gap-2 text-xs">
        <span className="text-stone-600 truncate">{job.salary_range || 'Salary not listed'}</span>
        <Link to="/jobs" className="text-brand-700 hover:text-brand-800 font-medium flex items-center gap-1 whitespace-nowrap">
          <span>Open jobs</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
