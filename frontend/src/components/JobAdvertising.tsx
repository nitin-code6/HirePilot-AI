import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Copy, ExternalLink, Linkedin, Mail, MessageCircle, Rocket, Twitter, AlertTriangle, Search, Users } from 'lucide-react';
import api from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../contexts/ToastContext';
import { getErrorMessage } from '../utils/formatters';

interface ChannelInfo { key: string; label: string; kind: 'automatic' | 'board'; description: string; default: boolean }
interface Posting { channel: string; label: string; status: string; url?: string; error?: string }
interface Advertising {
  channels: ChannelInfo[];
  postings: Posting[];
  public_url: string | null;
  share: Record<string, string> | null;
  pending_approval: { id: string; title: string; description: string; args: Record<string, any>; run_id: string } | null;
  next_check_on?: string | null;
  applicants?: number;
  good_matches?: number;
  good_matches_wanted?: number;
}

const CHECK_DAYS = [3, 5, 7, 10, 14, 21];

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Publishing (checkpoint 1) and, once live, where the job is and how to share it. */
export const JobAdvertising: React.FC<{ jobId: string; status: string; unsaved: boolean; onChanged: () => void }> = ({
  jobId, status, unsaved, onChanged,
}) => {
  const { notify } = useToast();
  const { data, reload } = useAsync(() => api.get<Advertising>(`/jobs/${jobId}/advertising`).then((r) => r.data), [jobId, status]);
  const [days, setDays] = useState(7);
  const [useDeadline, setUseDeadline] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [boards, setBoards] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const pending = data?.pending_approval;
  useEffect(() => {
    if (!data) return;
    const args = pending?.args || {};
    setDays(Number(args.review_after_days) || 7);
    const chosen: string[] = args.channels || data.channels.filter((c) => c.default).map((c) => c.key);
    setBoards(chosen.filter((k) => data.channels.find((c) => c.key === k)?.kind === 'board'));
  }, [data, pending]);

  if (!data) return null;
  const automatic = data.channels.filter((c) => c.kind === 'automatic');
  const boardChannels = data.channels.filter((c) => c.kind === 'board');

  const getReady = async () => {
    setBusy(true);
    try {
      await api.post(`/jobs/${jobId}/publish-request`);
      reload();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    if (!pending) return;
    if (useDeadline && !deadline) { notify('Pick the last day to apply, or untick the deadline.', 'error'); return; }
    setBusy(true);
    try {
      const res = await api.post(`/approvals/${pending.id}/approve`, {
        edited_payload: {
          channels: [...automatic.map((c) => c.key), ...boards],
          review_after_days: days,
          apply_deadline: useDeadline ? deadline : null,
        },
      });
      if (res.data.execution_status === 'failed') notify(`It didn't go live: ${res.data.human_result}`, 'error');
      else notify("It's live! 🎉", 'success');
      onChanged();
      reload();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't publish it. Please try again."), 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); notify('Link copied.', 'success'); }
    catch { notify(text, 'info'); }
  };

  const checkNow = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/jobs/${jobId}/check-now`);
      const r = res.data || {};
      if (r.status === 'waiting_approval') notify('Your Advertiser has a suggestion. Look in Approvals.', 'info');
      else notify(r.summary || 'Checked.', 'success');
      reload();
      onChanged();
    } catch (err) {
      notify(getErrorMessage(err, "We couldn't check it right now."), 'error');
    } finally {
      setBusy(false);
    }
  };

  // ---- live job: where it is and how to share it -------------------------------------
  if (data.public_url) {
    const share = data.share || {};
    return (
      <section className="rounded-2xl border border-brand-200 bg-brand-50/60 p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-brand-600 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-bold text-stone-900">It's live</h2>
            <a href={data.public_url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700 hover:underline break-all inline-flex items-center gap-1">
              {data.public_url} <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>
        <div className="rounded-xl bg-white border border-brand-200 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-stone-900">
                {data.applicants ?? 0} applied, {data.good_matches ?? 0} good match{data.good_matches === 1 ? '' : 'es'}
                {data.good_matches_wanted ? <span className="font-normal text-stone-600"> (hoping for {data.good_matches_wanted})</span> : null}
              </p>
              <p className="text-sm text-stone-600">
                {data.next_check_on
                  ? `Your Advertiser will check how it's doing on ${new Date(data.next_check_on).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`
                  : 'Your Advertiser keeps an eye on it.'}
              </p>
            </div>
          </div>
          <button onClick={checkNow} disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-brand-300 bg-white px-4 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50 disabled:opacity-50">
            <Search className="w-4 h-4" /> {busy ? 'Checking…' : 'Check now'}
          </button>
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Where it's posted">
          {automatic.map((c) => (
            <li key={c.key} className="inline-flex items-center gap-1.5 rounded-full bg-white border border-brand-200 px-3 py-1 text-xs font-semibold text-brand-800">
              <CheckCircle2 className="w-3.5 h-3.5" /> {c.label}
            </li>
          ))}
          {data.postings.map((p) => (
            <li key={p.channel} title={p.error || undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${p.status === 'live'
                ? 'bg-white border-brand-200 text-brand-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {p.status === 'live' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {p.label}{p.status === 'live' ? ' (demo)' : p.status === 'closed' ? ': taken down' : ': not posted'}
            </li>
          ))}
        </ul>
        <div>
          <p className="text-sm font-semibold text-stone-800 mb-2">Share it yourself</p>
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'linkedin', label: 'LinkedIn', icon: Linkedin },
              { key: 'x', label: 'X', icon: Twitter },
              { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
              { key: 'email', label: 'Email', icon: Mail },
            ].map(({ key, label, icon: Icon }) => share[key] && (
              <a key={key} href={share[key]} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50">
                <Icon className="w-4 h-4" /> {label}
              </a>
            ))}
            <button onClick={() => copy(share.copy || data.public_url!)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50">
              <Copy className="w-4 h-4" /> Copy link
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (status === 'closed') return null;

  // ---- draft with no publish request yet --------------------------------------------
  if (!pending) {
    return (
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-stone-900">Ready to find people?</h2>
          <p className="text-sm text-stone-600">Your Advertiser will check the job and ask you before posting it anywhere.</p>
        </div>
        <button onClick={getReady} disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          <Rocket className="w-4 h-4" /> {busy ? 'One moment…' : 'Get it ready to publish'}
        </button>
      </section>
    );
  }

  // ---- checkpoint 1: publish with the recruiter's choices -----------------------------
  return (
    <section className="rounded-2xl border-2 border-brand-300 bg-white p-5 sm:p-6 space-y-5" aria-labelledby="go-live">
      <div>
        <h2 id="go-live" className="text-lg font-bold text-stone-900">Ready to go live?</h2>
        <p className="text-sm text-stone-600 mt-1">{pending.description}{' '}
          <Link to={`/activity?run=${pending.run_id}`} className="font-semibold text-brand-700 underline">See why</Link>
        </p>
      </div>

      <div>
        <p className="text-sm font-semibold text-stone-800">Where should it appear?</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {automatic.map((c) => (
            <li key={c.key} className="flex items-start gap-2.5 rounded-xl bg-stone-50 border border-stone-200 p-3">
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-brand-600 shrink-0" />
              <span><span className="block text-sm font-semibold text-stone-800">{c.label}</span>
                <span className="block text-xs text-stone-500">{c.description} Always on.</span></span>
            </li>
          ))}
          {boardChannels.map((c) => (
            <li key={c.key}>
              <label className="flex items-start gap-2.5 rounded-xl border border-stone-200 p-3 cursor-pointer hover:bg-stone-50">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-600" checked={boards.includes(c.key)}
                  onChange={(e) => setBoards(e.target.checked ? [...boards, c.key] : boards.filter((b) => b !== c.key))} />
                <span><span className="block text-sm font-semibold text-stone-800">{c.label}</span>
                  <span className="block text-xs text-stone-500">{c.description}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold text-stone-800">When should we check how it's going?</span>
          <span className="block text-xs text-stone-500">If there aren't enough good applicants by then, the AI suggests improvements.</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}
            className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500">
            {CHECK_DAYS.map((d) => <option key={d} value={d}>After {d} days</option>)}
          </select>
        </label>
        <div>
          <label className="flex items-center gap-2 text-sm font-semibold text-stone-800 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={useDeadline} onChange={(e) => setUseDeadline(e.target.checked)} />
            Stop taking applications on a set day
          </label>
          <span className="block text-xs text-stone-500 ml-6">Optional. The job closes by itself that day.</span>
          {useDeadline && (
            <input type="date" min={tomorrow()} value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Last day to apply"
              className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500" />
          )}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        {unsaved && <p className="text-sm text-amber-700 sm:mr-auto">Save your changes first, so the live job has them.</p>}
        <Link to="/approvals" className="px-4 py-2.5 text-sm font-semibold text-stone-600 hover:text-stone-900 text-center">Not yet</Link>
        <button onClick={publish} disabled={busy || unsaved}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50">
          <Rocket className="w-5 h-5" /> {busy ? 'Publishing…' : 'Looks good, publish it'}
        </button>
      </div>
    </section>
  );
};
