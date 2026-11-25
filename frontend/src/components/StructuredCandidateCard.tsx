import React from 'react';
import { User, Award, CheckCircle2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface StructuredCandidateCardProps {
  candidate: {
    id: string;
    full_name: string;
    title?: string;
    applied_job?: string;
    skills?: string[];
    experience_years?: number;
    match_score?: number;
    stage?: string;
  };
}

export const StructuredCandidateCard: React.FC<StructuredCandidateCardProps> = ({ candidate }) => {
  const score = candidate.match_score || 85.0;
  
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-all shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <h4 className="text-sm font-semibold text-white">{candidate.full_name}</h4>
          <p className="text-xs text-indigo-400 mt-0.5">{candidate.title || 'Software Engineer'} • {candidate.experience_years || 0} yrs exp</p>
          {candidate.applied_job && (
            <p className="text-[11px] text-slate-400 mt-1">Role: {candidate.applied_job}</p>
          )}
        </div>
        <div className="text-right">
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
            <Award className="w-3 h-3" />
            <span>{score}% Match</span>
          </div>
        </div>
      </div>

      {candidate.skills && candidate.skills.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {candidate.skills.slice(0, 4).map((s, i) => (
            <span key={i} className="px-2 py-0.5 bg-slate-950 border border-slate-800 text-slate-300 text-[11px] rounded">
              {s}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-500 capitalize">{candidate.stage || 'Screened'}</span>
        <Link to={`/candidates`} className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1">
          <span>View Profile</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
