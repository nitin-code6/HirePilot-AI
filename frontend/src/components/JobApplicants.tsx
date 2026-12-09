import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Clock, PartyPopper, UserPlus, Users, Video, XCircle } from 'lucide-react';
import api from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../contexts/ToastContext';
import { getErrorMessage, timeAgo } from '../utils/formatters';

interface Person {
  id: string;
  name: string;
  email: string;
  score: number | null;
  stage: string;
  source_label: string;
  applied_at: string;
  is_new: boolean;
  rounds_total: number;
  rounds_passed: number;
  next_round: string | null;
  invite_pending_approval_id: string | null;
  interview: null | {
    round: string; when: string; status: string; meeting_link?: string;
    interviewer?: string | null; decision?: string | null;
  };
}

const scoreStyle = (s: number | null) =>
  s === null ? 'bg-stone-100 text-stone-600' : s >= 60 ? 'bg-brand-100 text-brand-800' : 'bg-stone-100 text-stone-700';

/** Where this person is, in one plain sentence with an icon. */
const whereTheyAre = (p: Person): { icon: React.ElementType; text: string; tone: string } => {
  const iv = p.interview;
  if (p.stage === 'rejected') return { icon: XCircle, text: 'Not moving forward', tone: 'text-stone-500' };
  if (p.stage === 'offer_extended' || p.stage === 'hired')
    return { icon: PartyPopper, text: `Passed every round${p.stage === 'hired' ? ' and hired' : ''}`, tone: 'text-brand-700' };
  if (p.invite_pending_approval_id) return { icon: Clock, text: `${p.next_round} interview: waiting for your OK on the time`, tone: 'text-amber-700' };
  if (iv && iv.status === 'scheduled' && !iv.decision)
    return { icon: CalendarClock, text: `${iv.round} interview ${iv.when.replace(' (India time)', '')}${iv.interviewer ? ` with ${iv.interviewer}` : ''}`, tone: 'text-indigo-700' };
  if (p.rounds_passed > 0) return { icon: CheckCircle2, text: `Passed ${p.rounds_passed} of ${p.rounds_total} rounds`, tone: 'text-brand-700' };
  return { icon: Users, text: 'Not interviewed yet', tone: 'text-stone-600' };
};

export const JobApplicants: React.FC<{ jobId: string }> = ({ jobId }) => {
  const { notify } = useToast();
  const { data, reload } = useAsync(
    () => api.get<{ people: Person[]; rounds: string[] }>(`/jobs/${jobId}/applicants`).then((r) => r.data), [jobId]);
  const [busy, setBusy] = useState<string | null>(null);

  const invite = async (p: Person) => {
    setBusy(p.id);
    try {
      const res = await api.post(`/applications/${p.id}/invite`);
      if (res.data.approval_id) notify(`Your Interview scheduler found a time for ${p.name.split(' ')[0]}. Tap “Confirm the time” to check it.`, 'success');
      else notify(res.data.summary || 'Done.', 'info');
      reload();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't set that up. Please try again."), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (!data) return null;
  const people = data.people;

  return (
    <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 space-y-4" aria-labelledby="applicants">
      <div>
        <h2 id="applicants" className="text-base font-bold text-stone-900">People who applied ({people.length})</h2>
        <p className="text-sm text-stone-500 mt-0.5">
          Best matches first. Nobody is turned down automatically.
          {data.rounds.length > 0 && <> Interview rounds: {data.rounds.join(' → ')}.</>}
        </p>
      </div>

      {people.length === 0 ? (
        <p className="rounded-xl bg-stone-50 border border-dashed border-stone-300 p-5 text-sm text-stone-600 text-center">
          Nobody has applied yet. Share the job to get it in front of more people.
        </p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {people.map((p) => {
            const where = whereTheyAre(p);
            const Icon = where.icon;
            const canInvite = p.stage !== 'rejected' && p.next_round && !p.invite_pending_approval_id &&
              !(p.interview && p.interview.status === 'scheduled' && !p.interview.decision);
            return (
              <li key={p.id} className="py-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className={`shrink-0 w-14 text-center rounded-lg px-2 py-1.5 text-sm font-bold ${scoreStyle(p.score)}`}
                    title="How well the resume matches the must-have skills and experience">
                    {p.score === null ? '–' : `${p.score}%`}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-stone-900 flex flex-wrap items-center gap-2">
                      {p.name}
                      {p.is_new && <span className="rounded-full bg-accent-100 text-accent-800 px-2 py-0.5 text-[11px] font-bold">New</span>}
                    </p>
                    <p className="text-xs text-stone-500">Applied {timeAgo(p.applied_at)} via {p.source_label}</p>
                    <p className={`mt-1 text-sm inline-flex items-center gap-1.5 ${where.tone}`}>
                      <Icon className="w-4 h-4 shrink-0" /> {where.text}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {p.interview?.meeting_link && p.interview.status === 'scheduled' && !p.interview.decision && (
                    <a href={p.interview.meeting_link} target="_blank" rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50">
                      <Video className="w-4 h-4" /> Video call
                    </a>
                  )}
                  {p.invite_pending_approval_id && (
                    <Link to="/approvals" className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600">
                      Confirm the time
                    </Link>
                  )}
                  {canInvite && (
                    <button onClick={() => invite(p)} disabled={busy === p.id}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
                      <UserPlus className="w-4 h-4" />
                      {busy === p.id ? 'Finding a time…' : p.rounds_passed > 0 ? `Invite to ${p.next_round}` : 'Invite to interview'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
