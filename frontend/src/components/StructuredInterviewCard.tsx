import React from 'react';
import { Calendar, Clock, Video, UserCheck, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface StructuredInterviewCardProps {
  interview: {
    id: string;
    title: string;
    candidate_name?: string;
    scheduled_start?: string;
    slot_display?: string;
    meeting_link?: string;
    status: string;
  };
}

export const StructuredInterviewCard: React.FC<StructuredInterviewCardProps> = ({ interview }) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-all shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <h4 className="text-sm font-semibold text-white">{interview.title}</h4>
          {interview.candidate_name && (
            <p className="text-xs text-indigo-400 mt-0.5">Candidate: {interview.candidate_name}</p>
          )}
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/30">
          {interview.status.replace('_', ' ')}
        </span>
      </div>

      <div className="mt-3 space-y-1.5 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-slate-500" />
          <span>{interview.slot_display || interview.scheduled_start || 'Tomorrow 10:00 AM - 11:00 AM'}</span>
        </div>
        {interview.meeting_link && (
          <div className="flex items-center gap-2 text-indigo-400 font-mono">
            <Video className="w-3.5 h-3.5 text-indigo-400" />
            <a href={interview.meeting_link} target="_blank" rel="noreferrer" className="hover:underline truncate">
              {interview.meeting_link}
            </a>
          </div>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-500">Google Meet</span>
        <Link to="/calendar" className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1">
          <span>View Calendar</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
};
