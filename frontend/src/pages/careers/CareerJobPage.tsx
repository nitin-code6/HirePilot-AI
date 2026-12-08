import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Briefcase, CheckCircle2, FileUp, MapPin, PartyPopper } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { getErrorMessage } from '../../utils/formatters';
import { CareersShell, JobText, PublicCompany, PublicJob, TYPE_WORDS, publicApi } from './CareersLayout';

interface JobPageData {
  company: PublicCompany;
  job: PublicJob;
  jsonld: Record<string, unknown>;
}

const inputCls =
  'mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

const ApplyForm: React.FC<{ slug: string; title: string; company: string; src: string }> = ({ slug, title, company, src }) => {
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', note: '', website: '' });
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name)) { setError('Please choose a PDF, Word (.docx) or text file.'); return; }
    if (f.size > 10 * 1024 * 1024) { setError('That file is over 10 MB. Please choose a smaller one.'); return; }
    setError(null);
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) { setError('Please add your resume.'); return; }
    if (!consent) { setError('Please tick the box to agree, so we can review your application.'); return; }
    setBusy(true);
    setError(null);
    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, v));
    body.append('consent', 'true');
    body.append('src', src);
    body.append('resume', file);
    try {
      const res = await publicApi.post<{ message: string }>(`/jobs/${slug}/apply`, body);
      setDone(res.data.message);
    } catch (err) {
      setError(getErrorMessage(err, 'Something went wrong while sending your application. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-brand-200 bg-brand-50 p-6 sm:p-8 text-center" role="status">
        <PartyPopper className="mx-auto w-10 h-10 text-brand-600" />
        <h2 className="mt-3 text-xl font-bold text-stone-900">Application sent!</h2>
        <p className="mt-2 text-stone-700">{done}</p>
        <p className="mt-2 text-sm text-stone-600">A real person at {company} will read it. If it's a good fit, we'll email you to set up a chat.</p>
        <Link to="/careers" className="mt-5 inline-block text-sm font-semibold text-brand-700 underline">See other roles</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <h2 className="text-xl font-bold text-stone-900">Apply for this job</h2>
        <p className="text-sm text-stone-600 mt-1">It takes about two minutes. No account needed.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold text-stone-800">Full name</span>
          <input required autoComplete="name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputCls} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-stone-800">Email</span>
          <input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
        </label>
      </div>
      <label className="block">
        <span className="text-sm font-semibold text-stone-800">Phone <span className="font-normal text-stone-500">(optional)</span></span>
        <input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
      </label>

      <div>
        <span className="text-sm font-semibold text-stone-800">Resume</span>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          className={`mt-1.5 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${drag ? 'border-brand-500 bg-brand-50' : 'border-stone-300 bg-stone-50'}`}
        >
          {file ? (
            <p className="flex items-center justify-center gap-2 text-sm text-stone-800">
              <CheckCircle2 className="w-5 h-5 text-brand-600" /> <span className="font-semibold break-all">{file.name}</span>
              <button type="button" onClick={() => setFile(null)} className="ml-2 text-brand-700 underline">Change</button>
            </p>
          ) : (
            <>
              <FileUp className="mx-auto w-7 h-7 text-stone-400" />
              <p className="mt-2 text-sm text-stone-700">
                Drag your resume here, or{' '}
                <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-brand-700 underline">choose a file</button>
              </p>
              <p className="text-xs text-stone-500 mt-1">PDF, Word or text, up to 10 MB</p>
            </>
          )}
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="sr-only" aria-label="Resume file"
            onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      </div>

      <label className="block">
        <span className="text-sm font-semibold text-stone-800">Anything you'd like us to know? <span className="font-normal text-stone-500">(optional)</span></span>
        <textarea rows={3} maxLength={2000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls}
          placeholder="e.g. why this role excites you, or when you could start" />
      </label>

      {/* Honeypot: hidden from people, filled in only by bots */}
      <div className="hidden" aria-hidden="true">
        <label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /></label>
      </div>

      <label className="flex items-start gap-3 rounded-xl bg-stone-50 border border-stone-200 p-4 cursor-pointer">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-brand-600" />
        <span className="text-sm text-stone-700">
          I agree that {company} can store my details and resume to review my application for {title}, and contact me about it.
        </span>
      </label>

      {error && <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800" role="alert">{error}</p>}

      <button type="submit" disabled={busy}
        className="w-full sm:w-auto rounded-xl bg-brand-600 px-8 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60">
        {busy ? 'Sending…' : 'Send my application'}
      </button>
    </form>
  );
};

export const CareerJobPage: React.FC = () => {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const src = params.get('src') || 'careers';
  const { data, loading, error } = useAsync(() => publicApi.get<JobPageData>(`/jobs/${slug}`).then((r) => r.data), [slug]);

  // Google for Jobs reads this structured data from the page
  useEffect(() => {
    if (!data) return;
    document.title = `${data.job.title} at ${data.company.name}`;
    const tag = document.createElement('script');
    tag.type = 'application/ld+json';
    tag.text = JSON.stringify(data.jsonld);
    document.head.appendChild(tag);
    return () => { tag.remove(); };
  }, [data]);

  if (loading && !data) return <CareersShell><p className="text-center text-stone-500 py-20">Loading…</p></CareersShell>;
  if (error || !data) {
    return (
      <CareersShell>
        <div className="text-center py-20 space-y-3">
          <p className="text-lg font-semibold text-stone-800">{error || "This job isn't open any more."}</p>
          <Link to="/careers" className="inline-block rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">See open roles</Link>
        </div>
      </CareersShell>
    );
  }
  const { job, company } = data;

  return (
    <CareersShell company={company}>
      <Link to="/careers" className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900">
        <ArrowLeft className="w-4 h-4" /> All jobs
      </Link>
      <article className="mt-4 space-y-8">
        <header>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900">{job.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            {job.location && <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-stone-200 px-3 py-1 text-stone-700"><MapPin className="w-4 h-4" />{job.location}</span>}
            {job.type && <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-stone-200 px-3 py-1 text-stone-700"><Briefcase className="w-4 h-4" />{TYPE_WORDS[job.type] || job.type}</span>}
            {job.salary_range && <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-brand-800 font-semibold"><Banknote className="w-4 h-4" />{job.salary_range}</span>}
          </div>
          {job.apply_deadline && (
            <p className="mt-3 text-sm text-accent-700 font-semibold">
              Apply by {new Date(job.apply_deadline).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          )}
          <a href="#apply" className="mt-5 inline-block rounded-xl bg-brand-600 px-6 py-3 text-base font-semibold text-white hover:bg-brand-700 sm:hidden">Apply now</a>
        </header>

        <div className="rounded-2xl bg-white border border-stone-200 p-6 sm:p-8">
          <JobText text={job.description || ''} />
        </div>

        <div id="apply" className="rounded-2xl bg-white border border-stone-200 p-6 sm:p-8 scroll-mt-6">
          <ApplyForm slug={job.slug} title={job.title} company={company.name} src={src} />
        </div>
      </article>
    </CareersShell>
  );
};
