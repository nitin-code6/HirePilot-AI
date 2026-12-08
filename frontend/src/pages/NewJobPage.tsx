import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Minus, PenLine, Plus, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import { getErrorMessage } from '../utils/formatters';

const EXAMPLES = ['Backend Developer', 'Senior Data Scientist', 'UX Designer', 'Sales Executive', 'QA Engineer'];

const WORKING_LINES = [
  'Reading your company profile…',
  'Choosing the right level and salary…',
  'Picking interviewers from your team…',
  'Writing the job description…',
];

export const NewJobPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [role, setRole] = useState('');
  const [target, setTarget] = useState(5);
  const [working, setWorking] = useState(false);
  const [line, setLine] = useState(0);

  useEffect(() => {
    if (!working) return;
    const t = window.setInterval(() => setLine((l) => Math.min(l + 1, WORKING_LINES.length - 1)), 900);
    return () => window.clearInterval(t);
  }, [working]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role.trim().length < 2) return;
    setWorking(true);
    setLine(0);
    try {
      const res = await api.post<{ job_id: string }>('/jobs/draft', { role: role.trim(), interview_target: target });
      notify('Your draft is ready. Have a look!', 'success');
      navigate(`/jobs/${res.data.job_id}?new=1`);
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't write that job. Please try again."), 'error');
      setWorking(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Link to="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900">
        <ArrowLeft className="w-4 h-4" /> Back to jobs
      </Link>

      <div className="bg-white border border-stone-200/80 rounded-3xl shadow-card p-6 sm:p-10">
        {working ? (
          <div className="py-10 text-center" role="status" aria-live="polite">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center">
              <PenLine className="w-7 h-7 animate-pulse" />
            </div>
            <h1 className="mt-5 text-xl font-extrabold text-stone-900">Your Job writer is on it</h1>
            <p className="mt-2 text-sm text-stone-600">{WORKING_LINES[line]}</p>
            <div className="mx-auto mt-6 h-1.5 w-48 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full bg-brand-500 transition-all duration-700"
                style={{ width: `${((line + 1) / WORKING_LINES.length) * 100}%` }} />
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-8">
            <div>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                <Sparkles className="w-3.5 h-3.5" /> The AI writes it for you
              </p>
              <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Who are you hiring?</h1>
              <p className="mt-2 text-sm text-stone-600">
                Just type the role. We'll write the whole job post from your company profile, and you can change
                anything before it goes live.
              </p>
            </div>

            <div>
              <label htmlFor="role" className="block text-sm font-semibold text-stone-800">Role</label>
              <input
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                autoFocus
                maxLength={120}
                placeholder="e.g. Backend Developer"
                className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {EXAMPLES.map((ex) => (
                  <button key={ex} type="button" onClick={() => setRole(ex)}
                    className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 hover:border-brand-300 hover:bg-brand-50">
                    {ex}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p id="target-label" className="text-sm font-semibold text-stone-800">How many people would you like to interview?</p>
              <p className="text-xs text-stone-500 mt-0.5">We'll suggest this many of the best applicants.</p>
              <div className="mt-3 inline-flex items-center rounded-xl border border-stone-300 bg-white" role="group" aria-labelledby="target-label">
                <button type="button" onClick={() => setTarget((t) => Math.max(1, t - 1))}
                  className="p-3 text-stone-600 hover:text-stone-900 disabled:opacity-40" disabled={target <= 1} aria-label="Fewer">
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-12 text-center text-lg font-bold text-stone-900" aria-live="polite">{target}</span>
                <button type="button" onClick={() => setTarget((t) => Math.min(50, t + 1))}
                  className="p-3 text-stone-600 hover:text-stone-900 disabled:opacity-40" disabled={target >= 50} aria-label="More">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Link to="/jobs/new/manual" className="text-sm font-semibold text-stone-600 hover:text-stone-900">
                I'd rather write it myself
              </Link>
              <button
                type="submit"
                disabled={role.trim().length < 2}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
              >
                <Sparkles className="w-5 h-5" /> Write it for me
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
