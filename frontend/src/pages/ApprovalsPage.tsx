import React, { useState } from 'react';
import { CheckCircle2, Mail, CalendarClock, Briefcase, Link as LinkIcon, XCircle } from 'lucide-react';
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
    <dd className="mt-0.5 text-sm text-stone-800 break-words">{children}</dd>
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

  const entries = Object.entries(payload || {});
  if (entries.length === 0) return null;
  return (
    <dl className="grid gap-3 rounded-lg border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2">
      {entries.map(([k, v]) => (
        <Field key={k} label={formatLabel(k)}>{typeof v === 'object' ? JSON.stringify(v) : str(v)}</Field>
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

const ApprovalCard: React.FC<{ req: ApprovalRequest; onChanged: () => void }> = ({ req, onChanged }) => {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  const approve = async () => {
    setBusy(true);
    try {
      await api.post(`/approvals/${req.id}/approve`);
      notify(`Approved: ${req.title}`, 'success');
      onChanged();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to approve request.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      await api.post(`/approvals/${req.id}/reject`, { reason: reason.trim() });
      notify(`Rejected: ${req.title}`, 'info');
      onChanged();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to reject request.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const summary = resultSummary(req.result_log as Payload | undefined);

  return (
    <div className="p-4 sm:p-6 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-stone-900 break-words">{req.title}</h3>
            <StatusBadge status={req.status} />
          </div>
          <p className="text-xs text-stone-600 mt-1">{req.description}</p>
          <p className="text-[11px] text-stone-500 mt-1">
            {formatLabel(req.action_type)} · requested {formatDate(req.created_at)}
          </p>
        </div>

        {req.status === 'pending' && !rejecting && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setRejecting(true)}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-50 text-rose-700 text-xs font-semibold border border-rose-200 transition-colors disabled:opacity-50"
            >
              Reject
            </button>
            <button
              onClick={approve}
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold  shadow-emerald-900/10 transition-all flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{busy ? 'On it…' : 'Approve'}</span>
            </button>
          </div>
        )}
      </div>

      <PayloadPreview type={req.action_type} payload={(req.payload || {}) as Payload} />

      {rejecting && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 space-y-2">
          <label htmlFor={`reason-${req.id}`} className="text-xs font-semibold text-rose-700">Reason for rejection</label>
          <textarea
            id={`reason-${req.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            autoFocus
            className="w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-300"
            placeholder="e.g. Wrong candidate, reschedule next week"
          />
          <div className="flex justify-end gap-2">
            <button onClick={() => { setRejecting(false); setReason(''); }} className="px-3 py-1.5 text-xs font-semibold text-stone-700 hover:text-stone-900">
              Cancel
            </button>
            <button
              onClick={reject}
              disabled={busy || !reason.trim()}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5"
            >
              <XCircle className="w-3.5 h-3.5" /> Confirm rejection
            </button>
          </div>
        </div>
      )}

      {req.rejection_reason && (
        <p className="text-xs text-rose-700"><strong>Rejection reason:</strong> {req.rejection_reason}</p>
      )}
      {summary && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 break-words">
          <strong>Result:</strong> {summary}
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
          HirePilot never sends an email, books an interview or posts a job without your OK. Here's what's waiting.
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
