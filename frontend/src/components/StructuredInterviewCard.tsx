import React from 'react';
import { Calendar, Clock, Video, UserCheck, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatLabel } from '../utils/formatters';

export interface StructuredInterview {
  id: string;
  title: string;
  candidate_name?: string;
  scheduled_start?: string;
  slot_display?: string;
  meeting_link?: string;
  status: string;
}

interface StructuredInterviewCardProps {
  interview: StructuredInterview;
}

export const StructuredInterviewCard: React.FC<StructuredInterviewCardProps> = ({ interview }) => {
  return (
    <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 hover:border-stone-300 transition-all  min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-stone-900">{interview.title}</h4>
          {interview.candidate_name && (
            <p className="text-xs text-brand-700 mt-0.5">Candidate: {interview.candidate_name}</p>
          )}
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
          {formatLabel(interview.status)}
        </span>
      </div>

      <div className="mt-3 space-y-1.5 text-xs text-stone-600">
        <div className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-stone-500" />
          <span>{interview.slot_display || interview.scheduled_start || 'Tomorrow 10:00 AM - 11:00 AM'}</span>
        </div>
        {interview.meeting_link && (
          <div className="flex items-center gap-2 text-brand-700 font-mono">
            <Video className="w-3.5 h-3.5 text-brand-700" />
            <a href={interview.meeting_link} target="_blank" rel="noreferrer" className="hover:underline truncate">
              {interview.meeting_link}
            </a>
          </div>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-stone-200 flex items-center justify-between text-xs">
        <span className="text-stone-500">Google Meet</span>
        <Link to="/calendar" className="text-brand-700 hover:text-brand-800 font-medium flex items-center gap-1">
          <span>View Calendar</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
