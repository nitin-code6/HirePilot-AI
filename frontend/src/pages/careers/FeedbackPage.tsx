import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useParams } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Heart, Info, ThumbsDown, ThumbsUp } from 'lucide-react';
import { CareersShell, PublicCompany } from './CareersLayout';

/** The interviewer's private feedback form. No login: the link in their briefing email is the key. */
const feedbackApi = axios.create({ baseURL: '/api/v1/public/feedback' });

interface Form {
  company: PublicCompany;
  candidate_name: string;
  job_title: string;
  round: string;
  round_number: number;
  rounds_total: number;
  is_final_round: boolean;
  when: string;
  interviewer_first_name?: string | null;
  brief: { score: number | null; has: string[]; missing: string[]; note?: string };
}

const RATINGS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

const field =
  'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

export const FeedbackPage: React.FC = () => {
  const { token = '' } = useParams();
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [decision, setDecision] = useState<'selected' | 'not_selected' | null>(null);
  const [rating, setRating] = useState(0);
  const [strengths, setStrengths] = useState('');
  const [concerns, setConcerns] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    feedbackApi.get<Form>(`/${token}`)
      .then((r) => setForm(r.data))
      .catch((e) => setProblem(e?.response?.data?.detail || "We couldn't open this page. Please try again in a moment."));
  }, [token]);

  if (problem || done) {
    return (
      <CareersShell company={form?.company}>
        <div className="max-w-xl mx-auto py-10 text-center space-y-4">
          {done ? <CheckCircle2 className="w-14 h-14 mx-auto text-brand-600" /> : <Info className="w-14 h-14 mx-auto text-stone-400" />}
          <h1 className="text-2xl font-extrabold text-stone-900">{done ? 'Got it, thank you!' : 'This link can’t be used'}</h1>
          <p className="text-stone-600">{done || problem}</p>
          {done && <p className="text-sm text-stone-500">You can close this page.</p>}
        </div>
      </CareersShell>
    );
  }
  if (!form) {
    return <CareersShell><p className="py-24 text-center text-stone-500">Opening the form…</p></CareersShell>;
  }

  const first = form.candidate_name.split(' ')[0];
  const nextStep = decision === 'selected'
    ? (form.is_final_round
      ? `We'll write ${first} a congratulations email. The recruiter checks it before it's sent.`
      : `We'll invite ${first} to the next round.`)
    : decision === 'not_selected'
      ? `We'll write ${first} a kind email. The recruiter checks it before anything is sent.`
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decision) { setError(`Please choose whether ${first} should move forward.`); return; }
    if (!rating) { setError('Please give the interview a rating from 1 to 5.'); return; }
    setError(null);
    setSending(true);
    try {
      const res = await feedbackApi.post(`/${token}`, { decision, rating, strengths, concerns, notes });
      setDone(res.data.message);
    } catch (err: any) {
      setError(err?.response?.data?.detail && typeof err.response.data.detail === 'string'
        ? err.response.data.detail : "We couldn't send that. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <CareersShell company={form.company}>
      <form onSubmit={submit} className="max-w-2xl mx-auto space-y-6" noValidate>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            {form.interviewer_first_name ? `Hi ${form.interviewer_first_name}, how` : 'How'} did it go with {first}?
          </h1>
          <p className="text-stone-600 inline-flex items-start gap-2">
            <CalendarClock className="w-5 h-5 shrink-0 mt-0.5 text-stone-500" />
            <span>
              {form.round} interview{form.rounds_total > 1 ? ` (round ${form.round_number} of ${form.rounds_total})` : ''} for{' '}
              {form.job_title} · {form.when}
            </span>
          </p>
        </div>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2 text-sm">
          <p className="font-semibold text-stone-900">
            About {first}{form.brief.score !== null && <span className="font-normal text-stone-600"> · {form.brief.score}% match on paper</span>}
          </p>
          {form.brief.has.length > 0 && <p className="text-stone-700"><span className="font-semibold">Strong points:</span> {form.brief.has.join(', ')}</p>}
          {form.brief.missing.length > 0 && <p className="text-stone-700"><span className="font-semibold">Worth asking about:</span> {form.brief.missing.join(', ')}</p>}
        </section>

        <fieldset className="space-y-3">
          <legend className="text-base font-bold text-stone-900">Should {first} move forward?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ['selected', `Yes, move ${first} forward`, ThumbsUp, 'border-brand-500 bg-brand-50 text-brand-900'],
              ['not_selected', 'No, not this time', ThumbsDown, 'border-stone-500 bg-stone-100 text-stone-900'],
            ] as const).map(([value, label, Icon, on]) => (
              <button key={value} type="button" onClick={() => setDecision(value)} aria-pressed={decision === value}
                className={`flex items-center justify-center gap-2 rounded-2xl border-2 px-4 py-4 text-base font-semibold transition ${decision === value
                  ? on : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'}`}>
                <Icon className="w-5 h-5" /> {label}
              </button>
            ))}
          </div>
          {nextStep && <p className="text-sm text-stone-600">{nextStep}</p>}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-base font-bold text-stone-900">Overall, how was the interview?</legend>
          <div className="flex flex-wrap gap-2">
            {RATINGS.map((label, i) => (
              <button key={label} type="button" onClick={() => setRating(i + 1)} aria-pressed={rating === i + 1}
                className={`rounded-xl border-2 px-3 py-2 text-sm font-semibold ${rating === i + 1
                  ? 'border-brand-500 bg-brand-50 text-brand-900' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'}`}>
                {i + 1} · {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-4">
          <label className="block text-sm font-semibold text-stone-800">
            What stood out? <span className="font-normal text-stone-500">(optional)</span>
            <textarea value={strengths} onChange={(e) => setStrengths(e.target.value)} rows={3} maxLength={2000} className={field}
              placeholder="e.g. Explained trade-offs clearly, good questions about the team" />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Any concerns? <span className="font-normal text-stone-500">(optional)</span>
            <textarea value={concerns} onChange={(e) => setConcerns(e.target.value)} rows={3} maxLength={2000} className={field} />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Anything else for the hiring team? <span className="font-normal text-stone-500">(optional)</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} className={field} />
          </label>
          <p className="text-xs text-stone-500 inline-flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5" /> Your notes stay with the hiring team. {first} never sees them.
          </p>
        </div>

        {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800">{error}</p>}

        <button type="submit" disabled={sending}
          className="w-full sm:w-auto rounded-xl bg-brand-600 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50">
          {sending ? 'Sending…' : 'Send my feedback'}
        </button>
      </form>
    </CareersShell>
  );
};
