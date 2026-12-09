import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, CalendarClock, Briefcase, Link as LinkIcon, XCircle, Pencil } from 'lucide-react';
import api from '../services/api';
import { ApprovalRequest } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../contexts/ToastContext';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { formatDate, formatDateTime, formatLabel, getErrorMessage } from '../utils/formatters';

type Payload = Record<string, unknown>;

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">{label}</dt>
    <dd className="mt-0.5 text-sm text-stone-800 break-words whitespace-pre-line">{children}</dd>
  </div>
);

/** Human-readable preview of what approving will do. */
const PayloadPreview: React.FC<{ type: string; payload: Payload }> = ({ type, payload }) => {
  if (type === 'send_email') {
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs text-stone-600">
          <Mail className="w-3.5 h-3.5" /> Email preview
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Field label="To">{str(payload.recipient_email) || '—'}</Field>
          <Field label="Subject">{str(payload.subject) || '—'}</Field>
        </dl>
        {payload.body ? (
          <p className="whitespace-pre-line rounded-md border border-stone-200 bg-white/60 p-3 text-sm leading-relaxed text-stone-700">
            {str(payload.body)}
          </p>
        ) : null}
      </div>
    );
  }

  if (type === 'schedule_interview' && payload.round) {
    const others = Array.isArray(payload.other_times) ? (payload.other_times as unknown[]).map(str) : [];
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs text-stone-600">
          <CalendarClock className="w-3.5 h-3.5" /> Interview details
        </div>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Field label="Candidate">{str(payload.candidate_name) || '—'}</Field>
          <Field label="Round">{str(payload.round)}{payload.minutes ? ` · ${str(payload.minutes)} min` : ''}</Field>
          <Field label="Interviewer">{str(payload.interviewer) || 'Not chosen yet'}</Field>
          <Field label="When">{str(payload.when_text) || '—'}</Field>
          <Field label="Meeting">A video call link is made when you say OK</Field>
        </dl>
        {others.length > 0 && (
          <p className="text-xs text-stone-600">Other free times: {others.join('; ')}. Use "Change it" to pick a different time.</p>
        )}
      </div>
    );
  }

  if (type === 'schedule_interview') {
    const slot = str(payload.slot || payload.scheduled_start);
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs text-stone-600">
          <CalendarClock className="w-3.5 h-3.5" /> Interview details
        </div>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Field label="Candidate">{str(payload.candidate_name) || '—'}</Field>
          <Field label="When">{slot && !isNaN(Date.parse(slot)) ? formatDateTime(slot) : slot || '—'}</Field>
          <Field label="Meeting">
            {payload.meeting_link ? (
              <a href={str(payload.meeting_link)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline break-all">
                <LinkIcon className="w-3 h-3 shrink-0" /> {str(payload.meeting_link)}
              </a>
            ) : '—'}
          </Field>
        </dl>
      </div>
    );
  }

  if (type === 'publish_job') {
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 flex items-center gap-3">
        <Briefcase className="w-4 h-4 text-stone-600 shrink-0" />
        <p className="text-sm text-stone-700">
          Publishes <span className="font-semibold text-stone-900">{str(payload.title) || 'this job'}</span> on your job boards.
        </p>
      </div>
    );
  }

  if (type === 'revise_job_ad') {
    const changes = Array.isArray(payload.changes) ? (payload.changes as unknown[]).map(str) : [];
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 space-y-2">
        <p className="text-xs text-stone-600">What will change in the job post</p>
        <ul className="list-disc pl-5 space-y-1 text-sm text-stone-800">
          {changes.map((c, i) => <li key={i}>{c}</li>)}
        </ul>
        {payload.check_again_in_days ? (
          <p className="text-xs text-stone-600">I'll check again in {str(payload.check_again_in_days)} days to see if it helped.</p>
        ) : null}
      </div>
    );
  }

  if (type === 'close_job') {
    return (
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
        {str(payload.good_matches)} good matches out of {str(payload.applicants)} applicants. Closing takes the job off
        your careers page and job boards. People who already applied are kept.
      </div>
    );
  }

  const entries = Object.entries(payload || {}).filter(([k]) => !k.endsWith('_id'));
  if (entries.length === 0) return null;
  return (
    <dl className="grid gap-3 rounded-lg border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2">
      {entries.map(([k, v]) => (
        <Field key={k} label={formatLabel(k)}>{Array.isArray(v) ? v.map(str).join(', ') : typeof v === 'object' ? JSON.stringify(v) : str(v)}</Field>
      ))}
    </dl>
  );
};

const resultSummary = (log: Payload | undefined): string | null => {
  if (!log) return null;
  if (typeof log.human_result === 'string') return log.human_result;
  const action = str(log.action);
  if (action) {
    const subject = str(log.title || log.recipient || log.candidate_name);
    return `${formatLabel(action)}${subject ? `: ${subject}` : ''}`;
  }
  return Object.entries(log).map(([k, v]) => `${formatLabel(k)}: ${str(v)}`).join(' · ');
};

type Editable = Record<string, string | number | boolean>;

/** Friendlier names for the fields people can change before approving. */
const EDIT_LABELS: Record<string, string> = {
  slot: 'Interview time (India time)',
  body: 'Message',
  review_after_days: 'Check how it is doing after (days)',
  next_check_days: 'Check again after (days)',
};

/** The fields of an AI helper's request that a person can safely tweak before approving. */
const editableArgs = (req: ApprovalRequest): Editable => {
  const args = (req.payload?.tool_args ?? {}) as Record<string, unknown>;
  const out: Editable = {};
  Object.entries(args).forEach(([k, v]) => {
    if (k.endsWith('_id') || k === 'kind') return; // internal references, not something a person edits
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  });
  return out;
};

const ApprovalCard: React.FC<{ req: ApprovalRequest; onChanged: () => void }> = ({ req, onChanged }) => {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'idle' | 'editing' | 'declining'>('idle');
  const [reason, setReason] = useState('');
  const fromAgent = Boolean(req.agent_run_id);
  const original = editableArgs(req);
  const [edits, setEdits] = useState<Editable>(original);
  const canEdit = fromAgent && Object.keys(original).length > 0;

  const approve = async (withEdits = false) => {
    setBusy(true);
    try {
      const changed: Editable = {};
      if (withEdits) Object.entries(edits).forEach(([k, v]) => { if (v !== original[k]) changed[k] = v; });
      const res = await api.post<ApprovalRequest>(`/approvals/${req.id}/approve`,
        Object.keys(changed).length ? { edited_payload: changed } : {});
      if (res.data.execution_status === 'failed') {
        notify(`Approved, but it didn't go through: ${res.data.human_result || 'see the activity page'}`, 'error');
      } else {
        notify(Object.keys(changed).length ? 'Done, with your changes.' : 'Done. Thanks!', 'success');
      }
      onChanged();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't save your decision. Please try again."), 'error');
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    if (!fromAgent && !reason.trim()) return;
    setBusy(true);
    try {
      await api.post(`/approvals/${req.id}/reject`, { reason: reason.trim() || undefined });
      notify("Okay, we won't do it.", 'info');
      onChanged();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't save your decision. Please try again."), 'error');
    } finally {
      setBusy(false);
    }
  };

  const summary = req.human_result || resultSummary(req.result_log as Payload | undefined);
  const { tool_args: _toolArgs, ...previewPayload } = (req.payload || {}) as Payload;
  const preview = fromAgent && Object.keys(previewPayload).length === 0 ? original : previewPayload;

  return (
    <div className="p-4 sm:p-6 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-stone-900 break-words">{req.title}</h3>
            <StatusBadge status={req.status} label={req.status === 'rejected' ? 'Declined' : undefined} />
          </div>
          <p className="text-sm text-stone-600 mt-1 whitespace-pre-line">{req.description}</p>
          <p className="text-xs text-stone-500 mt-1">
            {fromAgent ? 'Suggested by your AI team' : formatLabel(req.action_type)} · {formatDate(req.created_at)}
            {req.agent_run_id && (
              <>
                {' · '}
                <Link to={`/activity?run=${req.agent_run_id}`} className="font-semibold text-brand-700 hover:underline">
                  See why
                </Link>
              </>
            )}
          </p>
        </div>

        {req.status === 'pending' && mode === 'idle' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setMode('declining')}
              disabled={busy}
              className="px-3 py-2 rounded-xl text-rose-700 text-sm font-semibold hover:bg-rose-50 transition-colors disabled:opacity-50"
            >
              Don't do this
            </button>
            {canEdit && (
              <button
                onClick={() => setMode('editing')}
                disabled={busy}
                className="px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-800 text-sm font-semibold hover:bg-stone-50 transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" /> Change it
              </button>
            )}
            <button
              onClick={() => approve(false)}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busy ? 'On it…' : 'Looks good'}</span>
            </button>
          </div>
        )}
      </div>

      {mode !== 'editing' && <PayloadPreview type={req.action_type} payload={preview as Payload} />}

      {mode === 'editing' && (
        <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4 space-y-3">
          <p className="text-sm font-semibold text-stone-800">Make any changes, then approve.</p>
          {Object.entries(edits).map(([k, v]) => (
            <label key={k} className="block">
              <span className="text-xs font-semibold text-stone-600">{EDIT_LABELS[k] || formatLabel(k)}</span>
              {typeof v === 'boolean' ? (
                <input type="checkbox" checked={v} onChange={(e) => setEdits({ ...edits, [k]: e.target.checked })}
                  className="ml-2 align-middle" />
              ) : typeof v === 'number' ? (
                <input type="number" value={v} onChange={(e) => setEdits({ ...edits, [k]: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-brand-400" />
              ) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? (
                <input type="datetime-local" value={v} step={900} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                  className="mt-1 block w-full max-w-xs rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-brand-400" />
              ) : String(v).length > 80 || String(v).includes('\n') ? (
                <textarea value={v} rows={Math.min(14, String(v).split('\n').length + 2)}
                  onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-brand-400" />
              ) : (
                <input value={v} onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-brand-400" />
              )}
            </label>
          ))}
          <div className="flex justify-end gap-2">
            <button onClick={() => { setMode('idle'); setEdits(original); }} className="px-3 py-2 text-sm font-semibold text-stone-700 hover:text-stone-900">
              Cancel
            </button>
            <button
              onClick={() => approve(true)}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> {busy ? 'On it…' : 'Save and approve'}
            </button>
          </div>
        </div>
      )}

      {mode === 'declining' && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-2">
          <label htmlFor={`reason-${req.id}`} className="text-sm font-semibold text-rose-800">
            {fromAgent ? 'Want to say why? (optional, it helps the AI learn)' : 'Why not?'}
          </label>
          <textarea
            id={`reason-${req.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            autoFocus
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-300"
            placeholder="e.g. Wrong person, or let's wait until next week"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => { setMode('idle'); setReason(''); }} className="px-3 py-2 text-sm font-semibold text-stone-700 hover:text-stone-900">
              Cancel
            </button>
            <button
              onClick={decline}
              disabled={busy || (!fromAgent && !reason.trim())}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5"
            >
              <XCircle className="w-4 h-4" /> Don't do it
            </button>
          </div>
        </div>
      )}

      {req.rejection_reason && (
        <p className="text-sm text-rose-700"><strong>Why not:</strong> {req.rejection_reason}</p>
      )}
      {summary && req.status !== 'rejected' && (
        <div className={`p-3 rounded-xl text-sm break-words border ${req.execution_status === 'failed'
          ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          <strong>{req.execution_status === 'failed' ? "Didn't work:" : 'What happened:'}</strong> {summary}
        </div>
      )}
    </div>
  );
};

export const ApprovalsPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(
    () => api.get<ApprovalRequest[]>('/approvals').then((r) => r.data),
    []
  );
  const approvals = data ?? [];
  const pending = approvals.filter((a) => a.status === 'pending');
  const history = approvals.filter((a) => a.status !== 'pending');

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Approvals</h1>
        <p className="text-sm text-stone-500 mt-1">
          Your AI team never sends an email, books an interview or posts a job without your OK. Here's what's waiting.
        </p>
      </div>

      {loading && !data ? (
        <LoadingSpinner message="Checking what needs your OK…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-stone-700">Waiting for you ({pending.length})</h2>
            <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card overflow-hidden divide-y divide-stone-200">
              {pending.length === 0 ? (
                <div className="p-8 text-center text-sm text-stone-500">You're all caught up. 🎉 Nothing needs your OK right now.</div>
              ) : (
                pending.map((req) => <ApprovalCard key={req.id} req={req} onChanged={reload} />)
              )}
            </div>
          </section>

          {history.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-stone-700">Already handled ({history.length})</h2>
              <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card overflow-hidden divide-y divide-stone-200">
                {history.map((req) => <ApprovalCard key={req.id} req={req} onChanged={reload} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
