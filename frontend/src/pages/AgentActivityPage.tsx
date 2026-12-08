import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrainCircuit, ChevronDown, Cog, Mail, Hand } from 'lucide-react';
import api from '../services/api';
import { AgentRun, AgentStatus } from '../types';
import { useAsync } from '../hooks/useAsync';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { AgentDiary, AgentIcon, RunStatusPill, triggerWords } from '../components/AgentDiary';
import { timeAgo } from '../utils/formatters';

/** Tells people, in plain words, whether agents are thinking with AI and whether emails really go out. */
export const AgentModeBanner: React.FC = () => {
  const { data } = useAsync(() => api.get<AgentStatus>('/agents/status').then((r) => r.data), []);
  if (!data) return null;
  const ai = data.ai_mode === 'llm';
  const mail = data.email_mode === 'smtp';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${ai ? 'border-brand-200 bg-brand-50' : 'border-stone-200 bg-white'}`}>
        {ai ? <BrainCircuit className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" /> : <Cog className="w-5 h-5 text-stone-500 shrink-0 mt-0.5" />}
        <p className="text-sm text-stone-700">{data.ai_message}</p>
      </div>
      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${mail ? 'border-brand-200 bg-brand-50' : 'border-stone-200 bg-white'}`}>
        <Mail className={`w-5 h-5 shrink-0 mt-0.5 ${mail ? 'text-brand-700' : 'text-stone-500'}`} />
        <p className="text-sm text-stone-700">{data.email_message}</p>
      </div>
    </div>
  );
};

const RunCard: React.FC<{ run: AgentRun; open: boolean; onToggle: () => void }> = ({ run, open, onToggle }) => {
  const { data: detail, loading, error, reload } = useAsync(
    () => (open ? api.get<AgentRun>(`/agents/runs/${run.id}`).then((r) => r.data) : Promise.resolve(undefined)),
    [open, run.id, run.step_count, run.status]
  );

  return (
    <article className="bg-white border border-stone-200/80 rounded-2xl shadow-card">
      <button
        onClick={onToggle}
        className="w-full text-left p-4 sm:p-5 flex items-start gap-3 sm:gap-4 rounded-2xl hover:bg-stone-50/60 transition-colors"
        aria-expanded={open}
      >
        <AgentIcon agent={run.agent} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-bold text-stone-900">{run.agent_label}</h3>
            <span className="text-xs text-stone-500">· {triggerWords(run.trigger)} · {timeAgo(run.created_at)}</span>
          </div>
          <p className="mt-1 text-sm text-stone-800 break-words">{run.goal}</p>
          {(run.summary || run.last_step) && (
            <p className="mt-1.5 text-sm text-stone-600 break-words">
              {run.status === 'completed' || run.status === 'failed' ? run.summary || run.last_step : run.last_step}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <RunStatusPill status={run.status} />
          <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </div>
      </button>

      {run.status === 'waiting_approval' && (
        <div className="mx-4 sm:mx-5 mb-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-amber-900">
            <Hand className="w-4 h-4 shrink-0" /> This is paused until you decide.
          </p>
          <Link to="/approvals" className="self-start sm:self-auto rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">
            Review it
          </Link>
        </div>
      )}

      {open && (
        <div className="border-t border-stone-100 px-4 sm:px-6 pt-4 pb-1">
          {loading && !detail ? (
            <LoadingSpinner message="Opening the diary…" />
          ) : error ? (
            <ErrorState message={error} onRetry={reload} className="mb-4" />
          ) : detail ? (
            <>
              <AgentDiary run={detail} />
              <p className="pb-3 text-[11px] text-stone-400">
                {detail.mode === 'llm' ? 'Decisions made with AI.' : 'Decisions made with built-in rules.'}
              </p>
            </>
          ) : null}
        </div>
      )}
    </article>
  );
};

export const AgentActivityPage: React.FC = () => {
  const [params] = useSearchParams();
  const jobId = params.get('job') || undefined;
  const [openId, setOpenId] = useState<string | null>(params.get('run'));
  const [tick, setTick] = useState(0);

  const { data, loading, error, reload } = useAsync(
    () => api.get<AgentRun[]>('/agents/runs', { params: { job_id: jobId, limit: 100 } }).then((r) => r.data),
    [jobId, tick]
  );
  const runs = data ?? [];
  const busy = runs.some((r) => r.status === 'running');

  // While an agent is still working, refresh quietly so people can watch it progress.
  useEffect(() => {
    if (!busy) return;
    const t = window.setTimeout(() => setTick((n) => n + 1), 3000);
    return () => window.clearTimeout(t);
  }, [busy, data]);

  const waiting = runs.filter((r) => r.status === 'waiting_approval').length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">What your AI team did</h1>
        <p className="text-sm text-stone-500 mt-1">
          Every step your AI helpers take is written down here, in plain words. Tap any entry to see how they decided.
        </p>
      </div>

      <AgentModeBanner />

      {waiting > 0 && (
        <p className="text-sm font-semibold text-amber-800">
          {waiting === 1 ? '1 helper is' : `${waiting} helpers are`} waiting for your OK.
        </p>
      )}

      {loading && !data ? (
        <LoadingSpinner message="Reading the diary…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : runs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-base font-semibold text-stone-800">Nothing here yet</p>
          <p className="mt-1 text-sm text-stone-500">
            When you add a job or someone applies, your AI helpers get to work and their steps show up here.
          </p>
          <Link to="/jobs/new" className="mt-4 inline-block rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            Add a job
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {runs.map((run) => (
            <RunCard
              key={run.id}
              run={run}
              open={openId === run.id}
              onToggle={() => setOpenId((cur) => (cur === run.id ? null : run.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
};
