import React from 'react';
import { Award, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from './StatusBadge';
import { Avatar } from './Avatar';

export interface StructuredCandidate {
  id: string;
  full_name: string;
  title?: string;
  applied_job?: string;
  skills?: string[];
  experience_years?: number;
  match_score?: number | null;
  stage?: string;
}

export const StructuredCandidateCard: React.FC<{ candidate: StructuredCandidate }> = ({ candidate }) => {
  const hasScore = typeof candidate.match_score === 'number';

  return (
    <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 hover:border-stone-300 transition-all  min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={candidate.full_name} size="sm" className="mt-0.5" />
          <div className="min-w-0">
          <h4 className="text-sm font-bold text-stone-900 break-words">{candidate.full_name}</h4>
          <p className="text-xs text-brand-700 mt-0.5">
            {[candidate.title, `${candidate.experience_years ?? 0} yrs exp`].filter(Boolean).join(' • ')}
          </p>
          {candidate.applied_job && (
            <p className="text-[11px] text-stone-600 mt-1 break-words">Role: {candidate.applied_job}</p>
          )}
          </div>
        </div>
        {hasScore && (
          <div className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold whitespace-nowrap">
            <Award className="w-3 h-3" />
            <span>{candidate.match_score}% match</span>
          </div>
        )}
      </div>

      {candidate.skills && candidate.skills.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {candidate.skills.slice(0, 4).map((s) => (
            <span key={s} className="px-2 py-0.5 bg-stone-50 border border-stone-200 text-stone-700 text-[11px] rounded">
              {s}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3.5 pt-3 border-t border-stone-200 flex items-center justify-between gap-2 text-xs">
        {candidate.stage ? <StatusBadge status={candidate.stage} /> : <span />}
        <Link
          to={`/candidates?id=${encodeURIComponent(candidate.id)}`}
          className="text-brand-700 hover:text-brand-800 font-medium flex items-center gap-1 whitespace-nowrap"
        >
          <span>View profile</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
