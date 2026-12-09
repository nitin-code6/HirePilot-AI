import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import api from '../services/api';
import { Job, JobRound, TeamMember } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../contexts/ToastContext';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { TagInput } from '../components/TagInput';
import { JobAdvertising } from '../components/JobAdvertising';
import { JobApplicants } from '../components/JobApplicants';
import { getErrorMessage } from '../utils/formatters';

const inputCls =
  'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 space-y-4">
    <div>
      <h2 className="text-base font-bold text-stone-900">{title}</h2>
      {hint && <p className="text-sm text-stone-500 mt-0.5">{hint}</p>}
    </div>
    {children}
  </section>
);

const Label: React.FC<{ htmlFor: string; children: React.ReactNode; hint?: string }> = ({ htmlFor, children, hint }) => (
  <label htmlFor={htmlFor} className="block text-sm font-semibold text-stone-800">
    {children}
    {hint && <span className="ml-1 font-normal text-stone-500">{hint}</span>}
  </label>
);

type Form = {
  title: string;
  description: string;
  requirements: string[];
  preferred_skills: string[];
  salary_range: string;
  location: string;
  min_experience_years: number;
  interview_target: number;
  ad_short: string;
  rounds: JobRound[];
};

const toForm = (job: Job): Form => ({
  title: job.title,
  description: job.description,
  requirements: job.requirements || [],
  preferred_skills: job.preferred_skills || [],
  salary_range: job.salary_range || '',
  location: job.location || '',
  min_experience_years: job.min_experience_years || 0,
  interview_target: job.interview_target || 5,
  ad_short: job.ad_short || '',
  rounds: (job.rounds || []).map((r) => ({ ...r })),
});

const STATUS_NOTE: Record<string, string> = {
  draft: "This is a private draft. Nobody can see it until you publish it.",
  pending_approval: 'Waiting for a final OK before it goes live.',
  published: 'This job is live. People can find it and apply.',
  closed: 'This job is closed. It no longer accepts applications.',
};

export const JobDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const isNew = params.get('new') === '1';
  const { notify } = useToast();

  const job = useAsync(() => api.get<Job>(`/jobs/${id}`).then((r) => r.data), [id]);
  const team = useAsync(() => api.get<TeamMember[]>('/team').then((r) => r.data), []);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (job.data) { setForm(toForm(job.data)); setDirty(false); }
  }, [job.data]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setDirty(true);
  };
  const setRound = (i: number, patch: Partial<JobRound>) =>
    set('rounds', (form?.rounds || []).map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const save = async () => {
    if (!form) return;
    if (!form.title.trim()) { notify('Please give the job a title.', 'error'); return; }
    if (form.rounds.some((r) => !r.name.trim())) { notify('Every interview round needs a name.', 'error'); return; }
    setSaving(true);
    try {
      const { rounds, ...fields } = form;
      await api.patch(`/jobs/${id}`, { ...fields, min_experience_years: Number(fields.min_experience_years) });
      await api.put(`/jobs/${id}/rounds`, rounds.map((r) => ({
        name: r.name, interviewer_id: r.interviewer_id || null, duration_minutes: r.duration_minutes,
      })));
      notify('Saved.', 'success');
      job.reload();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't save your changes. Please try again."), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (job.loading && !job.data) return <LoadingSpinner message="Opening the job…" />;
  if (job.error) return <ErrorState message={job.error} onRetry={job.reload} />;
  if (!job.data || !form) return null;
  const j = job.data;

  return (
    <div className="max-w-3xl space-y-5 pb-24">
      <Link to="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900">
        <ArrowLeft className="w-4 h-4" /> Back to jobs
      </Link>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight break-words">{j.title}</h1>
          <StatusBadge status={j.status} />
        </div>
        <p className="text-sm text-stone-600">{STATUS_NOTE[j.status]}</p>
      </div>

      {isNew && j.status === 'draft' && (
        <div className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-4">
          <Sparkles className="w-5 h-5 text-violet-700 shrink-0 mt-0.5" />
          <p className="text-sm text-violet-900">
            Your Job writer drafted this from your company profile. Read it through and change anything you like.{' '}
            <Link to={`/activity?job=${j.id}`} className="font-semibold underline">See how it decided</Link>
          </p>
        </div>
      )}

      <JobAdvertising jobId={j.id} status={j.status} unsaved={dirty} onChanged={job.reload} />

      {j.status !== 'draft' && <JobApplicants jobId={j.id} />}

      <Section title="The job post" hint="This is what candidates will read.">
        <div>
          <Label htmlFor="title">Job title</Label>
          <input id="title" value={form.title} onChange={(e) => set('title', e.target.value)} className={inputCls} maxLength={255} />
        </div>
        <div>
          <Label htmlFor="description">Description</Label>
          <textarea id="description" value={form.description} onChange={(e) => set('description', e.target.value)}
            rows={16} className={`${inputCls} leading-relaxed`} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="salary">Salary</Label>
            <input id="salary" value={form.salary_range} onChange={(e) => set('salary_range', e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label htmlFor="years">Years of experience</Label>
            <input id="years" type="number" min={0} max={30} value={form.min_experience_years}
              onChange={(e) => set('min_experience_years', Number(e.target.value))} className={inputCls} />
          </div>
        </div>
        <div>
          <Label htmlFor="location">Where they'll work</Label>
          <input id="location" value={form.location} onChange={(e) => set('location', e.target.value)} className={inputCls} maxLength={100} />
        </div>
      </Section>

      <Section title="What we screen for" hint="The AI uses these to find the best matches.">
        <div>
          <Label htmlFor="must" hint="(press Enter after each)">Must-have skills</Label>
          <TagInput id="must" value={form.requirements} onChange={(v) => set('requirements', v)} placeholder="e.g. Python" max={8} />
        </div>
        <div>
          <Label htmlFor="nice">Nice to have</Label>
          <TagInput id="nice" value={form.preferred_skills} onChange={(v) => set('preferred_skills', v)} placeholder="e.g. Docker" max={6} />
        </div>
        <div>
          <Label htmlFor="target">How many people to interview</Label>
          <input id="target" type="number" min={1} max={50} value={form.interview_target}
            onChange={(e) => set('interview_target', Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            className={`${inputCls} max-w-[8rem]`} />
        </div>
      </Section>

      <Section title="Interview rounds" hint="Who meets the candidate, and in what order.">
        <ol className="space-y-3">
          {form.rounds.map((r, i) => (
            <li key={i} className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-[auto_1fr_1fr_auto_auto] sm:items-end">
              <span className="hidden sm:flex w-8 h-8 mb-1 rounded-full bg-brand-600 text-white text-sm font-bold items-center justify-center">{i + 1}</span>
              <div>
                <Label htmlFor={`round-${i}`}>Round {i + 1}</Label>
                <input id={`round-${i}`} value={r.name} onChange={(e) => setRound(i, { name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <Label htmlFor={`who-${i}`}>Interviewer</Label>
                <select id={`who-${i}`} value={r.interviewer_id || ''} onChange={(e) => setRound(i, { interviewer_id: e.target.value || null })} className={inputCls}>
                  <option value="">Choose later</option>
                  {(team.data || []).map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name}{p.title ? `, ${p.title}` : ''}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor={`len-${i}`}>Length</Label>
                <select id={`len-${i}`} value={r.duration_minutes} onChange={(e) => setRound(i, { duration_minutes: Number(e.target.value) })} className={inputCls}>
                  {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </div>
              <button type="button" onClick={() => set('rounds', form.rounds.filter((_, idx) => idx !== i))}
                disabled={form.rounds.length <= 1}
                className="justify-self-start sm:mb-1 p-2.5 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30"
                aria-label={`Remove round ${i + 1}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ol>
        {form.rounds.length < 6 && (
          <button type="button" onClick={() => set('rounds', [...form.rounds, { name: '', duration_minutes: 45 }])}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800">
            <Plus className="w-4 h-4" /> Add a round
          </button>
        )}
        {(team.data || []).length === 0 && !team.loading && (
          <p className="text-sm text-stone-500">
            No interviewers yet. <Link to="/settings" className="font-semibold text-brand-700 underline">Add your team</Link>
          </p>
        )}
      </Section>

      <Section title="Short post for social media" hint="For LinkedIn, X or WhatsApp.">
        <textarea id="ad-short" value={form.ad_short} onChange={(e) => set('ad_short', e.target.value.slice(0, 500))}
          rows={3} className={inputCls} aria-label="Short post" />
        <p className={`text-xs ${form.ad_short.length > 280 ? 'text-amber-700' : 'text-stone-500'}`}>
          {form.ad_short.length} characters{form.ad_short.length > 280 ? ' (a bit long for X, fine elsewhere)' : ''}
        </p>
      </Section>

      {/* Sticky save bar */}
      <div className="fixed bottom-0 left-0 right-0 lg:left-64 z-30 border-t border-stone-200 bg-white/95 backdrop-blur px-4 py-3">
        <div className="max-w-3xl flex items-center justify-between gap-3">
          <p className="text-sm text-stone-600">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</p>
          <button onClick={save} disabled={saving || !dirty}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50">
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
};
