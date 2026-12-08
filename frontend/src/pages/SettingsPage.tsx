import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Save, Trash2, UserPlus } from 'lucide-react';
import api from '../services/api';
import { CompanyProfile, TeamMember } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../contexts/ToastContext';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { TagInput } from '../components/TagInput';
import { Avatar } from '../components/Avatar';
import { getErrorMessage } from '../utils/formatters';

const inputCls =
  'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

const LEVELS: { key: string; label: string }[] = [
  { key: 'intern', label: 'Intern' },
  { key: 'junior', label: 'Junior' },
  { key: 'mid', label: 'Mid-level' },
  { key: 'senior', label: 'Senior' },
  { key: 'lead', label: 'Lead' },
];

const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="block text-sm font-semibold text-stone-800">{label}</label>
    {hint && <p className="text-xs text-stone-500">{hint}</p>}
    {children}
  </div>
);

const CompanyForm: React.FC = () => {
  const { notify } = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<CompanyProfile>('/company').then((r) => r.data), []);
  const [form, setForm] = useState<CompanyProfile | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (data) setForm(data); }, [data]);
  const set = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const res = await api.put<CompanyProfile>('/company', form);
      setForm(res.data);
      notify('Company profile saved. New jobs will use it.', 'success');
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't save the profile."), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingSpinner message="Loading your company…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!form) return null;

  return (
    <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 space-y-5">
      <div>
        <h2 className="text-lg font-bold text-stone-900">Your company</h2>
        <p className="text-sm text-stone-500">Your Job writer uses this to write every job, and candidates see it on your careers page.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="c-name" label="Company name">
          <input id="c-name" value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />
        </Field>
        <Field id="c-tag" label="Tagline">
          <input id="c-tag" value={form.tagline || ''} onChange={(e) => set('tagline', e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field id="c-about" label="About the company">
        <textarea id="c-about" rows={3} value={form.about || ''} onChange={(e) => set('about', e.target.value)} className={inputCls} />
      </Field>
      <Field id="c-culture" label="How you work together">
        <textarea id="c-culture" rows={3} value={form.culture || ''} onChange={(e) => set('culture', e.target.value)} className={inputCls} />
      </Field>
      <Field id="c-loc" label="Where people work">
        <input id="c-loc" value={form.location_policy || ''} onChange={(e) => set('location_policy', e.target.value)} className={inputCls} />
      </Field>
      <Field id="c-benefits" label="Benefits" hint="Press Enter after each one.">
        <TagInput id="c-benefits" value={form.benefits} onChange={(v) => set('benefits', v)} max={12} placeholder="e.g. Health insurance" />
      </Field>
      <Field id="c-stack" label="Tools and technology you use">
        <TagInput id="c-stack" value={form.tech_stack} onChange={(v) => set('tech_stack', v)} max={15} placeholder="e.g. Python" />
      </Field>
      <div>
        <p className="text-sm font-semibold text-stone-800">Salary by level</p>
        <p className="text-xs text-stone-500">Every job shows a salary. Jobs with a salary get more applicants.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LEVELS.map((l) => (
            <Field key={l.key} id={`band-${l.key}`} label={l.label}>
              <input id={`band-${l.key}`} value={form.salary_bands[l.key] || ''}
                onChange={(e) => set('salary_bands', { ...form.salary_bands, [l.key]: e.target.value })} className={inputCls} />
            </Field>
          ))}
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold text-stone-800">Usual interview rounds</p>
        <p className="text-xs text-stone-500">New jobs start with these. You can change them per job.</p>
        <ol className="mt-2 space-y-2">
          {form.default_rounds.map((r, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-7 h-7 shrink-0 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
              <input value={r.name} aria-label={`Round ${i + 1} name`}
                onChange={(e) => set('default_rounds', form.default_rounds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                className={`${inputCls} mt-0`} />
              <select value={r.duration_minutes} aria-label={`Round ${i + 1} length`}
                onChange={(e) => set('default_rounds', form.default_rounds.map((x, j) => (j === i ? { ...x, duration_minutes: Number(e.target.value) } : x)))}
                className={`${inputCls} mt-0 w-28`}>
                {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
              <button type="button" onClick={() => set('default_rounds', form.default_rounds.filter((_, j) => j !== i))}
                disabled={form.default_rounds.length <= 1} aria-label={`Remove round ${i + 1}`}
                className="p-2 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30">
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ol>
        {form.default_rounds.length < 6 && (
          <button type="button" onClick={() => set('default_rounds', [...form.default_rounds, { name: '', duration_minutes: 45 }])}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800">
            <Plus className="w-4 h-4" /> Add a round
          </button>
        )}
      </div>
      <div className="flex justify-end">
        <button onClick={save} disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save company profile'}
        </button>
      </div>
    </section>
  );
};

const blank = { full_name: '', email: '', title: '' };

const TeamList: React.FC = () => {
  const { notify } = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<TeamMember[]>('/team').then((r) => r.data), []);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [person, setPerson] = useState(blank);
  const [busy, setBusy] = useState(false);

  const start = (m?: TeamMember) => {
    setEditing(m ? m.id : 'new');
    setPerson(m ? { full_name: m.full_name, email: m.email, title: m.title || '' } : blank);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing === 'new') await api.post('/team', person);
      else await api.patch(`/team/${editing}`, person);
      notify(editing === 'new' ? `${person.full_name} joined the team.` : 'Saved.', 'success');
      setEditing(null);
      reload();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't save that person."), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m: TeamMember) => {
    if (!window.confirm(`Remove ${m.full_name} from the team? They won't be asked to interview any more.`)) return;
    try {
      await api.delete(`/team/${m.id}`);
      notify(`${m.full_name} was removed.`, 'info');
      reload();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    }
  };

  const form = (
    <form onSubmit={save} className="grid gap-3 rounded-xl border border-brand-200 bg-brand-50/50 p-4 sm:grid-cols-3">
      <Field id="t-name" label="Name">
        <input id="t-name" required value={person.full_name} onChange={(e) => setPerson({ ...person, full_name: e.target.value })} className={inputCls} />
      </Field>
      <Field id="t-email" label="Email">
        <input id="t-email" required type="email" value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} className={inputCls} />
      </Field>
      <Field id="t-title" label="Job title">
        <input id="t-title" value={person.title} onChange={(e) => setPerson({ ...person, title: e.target.value })} className={inputCls} placeholder="e.g. Tech Lead" />
      </Field>
      <div className="sm:col-span-3 flex justify-end gap-2">
        <button type="button" onClick={() => setEditing(null)} className="px-3 py-2 text-sm font-semibold text-stone-700 hover:text-stone-900">Cancel</button>
        <button type="submit" disabled={busy} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );

  return (
    <section className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Your interview team</h2>
          <p className="text-sm text-stone-500">
            People who interview candidates. They get an email with the details and a link to share their decision. No login needed.
          </p>
        </div>
        {editing === null && (
          <button onClick={() => start()} className="self-start inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50">
            <UserPlus className="w-4 h-4" /> Add a person
          </button>
        )}
      </div>
      {editing === 'new' && form}
      {loading && !data ? <LoadingSpinner message="Loading your team…" /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <ul className="divide-y divide-stone-100">
          {(data || []).map((m) => (
            <li key={m.id} className="py-3">
              {editing === m.id ? form : (
                <div className="flex items-center gap-3">
                  <Avatar name={m.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-stone-900">{m.full_name}{m.title && <span className="font-normal text-stone-500"> · {m.title}</span>}</p>
                    <p className="text-sm text-stone-500 truncate">{m.email}</p>
                  </div>
                  <button onClick={() => start(m)} className="p-2 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100" aria-label={`Edit ${m.full_name}`}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(m)} className="p-2 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50" aria-label={`Remove ${m.full_name}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </li>
          ))}
          {data && data.length === 0 && <li className="py-6 text-center text-sm text-stone-500">No one yet. Add the people who interview candidates.</li>}
        </ul>
      )}
    </section>
  );
};

export const SettingsPage: React.FC = () => (
  <div className="max-w-3xl space-y-6">
    <div>
      <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Company & team</h1>
      <p className="text-sm text-stone-500 mt-1">Set this up once. Your AI team uses it for every job.</p>
    </div>
    <TeamList />
    <CompanyForm />
  </div>
);
