import React from 'react';
import { Briefcase, MapPin, Users, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface StructuredJobCardProps {
  job: {
    id: string;
    title: string;
    department?: string;
    location?: string;
    min_experience_years?: number;
    status: string;
    salary_range?: string;
    applications_count?: number;
    requirements?: string[];
  };
}

export const StructuredJobCard: React.FC<StructuredJobCardProps> = ({ job }) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-all shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <h4 className="text-sm font-semibold text-white leading-tight">{job.title}</h4>
          <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <Briefcase className="w-3.5 h-3.5 text-slate-500" />
              {job.department || 'Engineering'}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-500" />
              {job.location || 'Remote'}
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              {job.applications_count || 0} applicants
            </span>
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
          job.status === 'published'
            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
            : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
        }`}>
          {job.status}
        </span>
      </div>

      {job.requirements && job.requirements.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {job.requirements.slice(0, 4).map((r, i) => (
            <span key={i} className="px-2 py-0.5 bg-slate-950 border border-slate-800 text-slate-300 text-[11px] rounded">
              {r}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-400">{job.salary_range || 'Competitive'}</span>
        <Link to={`/jobs`} className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1">
          <span>View Requisition</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
