import React, { useState } from 'react';
import {
  AlertTriangle, Bot, CalendarClock, ChevronDown, Flag, Hand, Lightbulb, Mail, Megaphone, PenLine,
  ScanSearch, Sparkles, ThumbsUp, Wrench, XCircle, LucideIcon,
} from 'lucide-react';
import { AgentRun, AgentRunStatus, AgentStep, AgentStepKind } from '../types';
import { formatLabel } from '../utils/formatters';

/** How each AI teammate looks, so people recognise them at a glance. */
export const AGENT_LOOK: Record<string, { icon: LucideIcon; tint: string }> = {
  job_writer: { icon: PenLine, tint: 'bg-violet-100 text-violet-700' },
  advertiser: { icon: Megaphone, tint: 'bg-accent-100 text-accent-700' },
  screener: { icon: ScanSearch, tint: 'bg-sky-100 text-sky-700' },
  scheduler: { icon: CalendarClock, tint: 'bg-amber-100 text-amber-700' },
  communicator: { icon: Mail, tint: 'bg-emerald-100 text-emerald-700' },
  supervisor: { icon: Sparkles, tint: 'bg-brand-100 text-brand-700' },
};

export const AgentIcon: React.FC<{ agent: string; size?: 'sm' | 'md' }> = ({ agent, size = 'md' }) => {
  const look = AGENT_LOOK[agent] ?? { icon: Bot, tint: 'bg-stone-100 text-stone-700' };
  const Icon = look.icon;
  const box = size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl';
  return (
    <span className={`${box} ${look.tint} inline-flex items-center justify-center shrink-0`} aria-hidden="true">
      <Icon className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
    </span>
  );
};

export const RUN_STATUS_WORDS: Record<AgentRunStatus, { text: string; style: string }> = {
  running: { text: 'Working on it', style: 'bg-sky-50 text-sky-700 border-sky-200' },
  waiting_approval: { text: 'Needs your OK', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  completed: { text: 'Done', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  failed: { text: 'Stopped', style: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const RunStatusPill: React.FC<{ status: AgentRunStatus }> = ({ status }) => {
  const s = RUN_STATUS_WORDS[status] ?? RUN_STATUS_WORDS.completed;
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${s.style}`}>
      {status === 'running' && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse align-middle" />}
      {s.text}
    </span>
  );
};

const TRIGGER_WORDS: Record<string, string> = {
  manual: 'You asked',
  job_created: 'A new job was added',
  application_received: 'A new application came in',
  check_day_reached: 'Check-in day for this job',
  deadline_passed: 'The job deadline passed',
  feedback_submitted: 'Interview feedback came in',
  feedback_overdue: 'Interview feedback is late',
  approval_decided: 'After your decision',
};

export const triggerWords = (trigger: string) => TRIGGER_WORDS[trigger] ?? formatLabel(trigger);

const STEP_LOOK: Record<AgentStepKind, { icon: LucideIcon; dot: string; label: string }> = {
  thought: { icon: Lightbulb, dot: 'bg-stone-100 text-stone-600', label: 'Thinking' },
  tool: { icon: Wrench, dot: 'bg-brand-50 text-brand-700', label: 'Did' },
  waiting: { icon: Hand, dot: 'bg-amber-100 text-amber-700', label: 'Asked you' },
  approved: { icon: ThumbsUp, dot: 'bg-emerald-100 text-emerald-700', label: 'You approved' },
  declined: { icon: XCircle, dot: 'bg-rose-100 text-rose-700', label: 'You said no' },
  done: { icon: Flag, dot: 'bg-brand-600 text-white', label: 'Finished' },
  error: { icon: AlertTriangle, dot: 'bg-rose-100 text-rose-700', label: 'Problem' },
};

const isPlain = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** Shows a tool's input/output as readable rows instead of raw JSON. */
const Details: React.FC<{ title: string; data?: Record<string, any> }> = ({ title, data }) => {
  const entries = Object.entries(data || {}).filter(([k]) => k !== 'ok');
  if (entries.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-1">{title}</p>
      <dl className="space-y-1">
        {entries.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,9rem)_1fr] gap-2 text-xs">
            <dt className="text-stone-500 truncate">{formatLabel(k)}</dt>
            <dd className="text-stone-800 break-words">
              {isPlain(v) ? String(v) : Array.isArray(v) && v.every(isPlain) ? v.join(', ') : (
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-stone-700">{JSON.stringify(v, null, 2)}</pre>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

const StepRow: React.FC<{ step: AgentStep; last: boolean }> = ({ step, last }) => {
  const [open, setOpen] = useState(false);
  const look = STEP_LOOK[step.kind] ?? STEP_LOOK.thought;
  const Icon = look.icon;
  const hasDetails = Boolean(step.tool_name && (step.tool_input || step.tool_output));

  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-stone-200" aria-hidden="true" />}
      <span className={`relative z-10 w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 ${look.dot}`}>
        <Icon className="w-4 h-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{look.label}</p>
        <p className={`text-sm leading-relaxed ${step.kind === 'done' ? 'font-semibold text-stone-900' : 'text-stone-800'}`}>
          {step.text}
        </p>
        {hasDetails && (
          <button
            onClick={() => setOpen((o) => !o)}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
            aria-expanded={open}
          >
            {open ? 'Hide details' : 'Show details'}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
        {open && (
          <div className="mt-2 space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
            <Details title="What it used" data={step.tool_input} />
            <Details title="What came back" data={step.tool_output} />
          </div>
        )}
      </div>
    </li>
  );
};

/** The plain-language story of one agent run, step by step. */
export const AgentDiary: React.FC<{ run: AgentRun }> = ({ run }) => {
  const steps = run.steps ?? [];
  if (steps.length === 0) return <p className="text-sm text-stone-500">Nothing written down yet.</p>;
  return (
    <ol className="pt-1" aria-label={`What ${run.agent_label} did`}>
      {steps.map((s, i) => <StepRow key={s.index} step={s} last={i === steps.length - 1} />)}
    </ol>
  );
};
