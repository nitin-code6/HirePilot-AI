import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Mail, Phone, MapPin, X, Briefcase, Award, Linkedin, Github } from 'lucide-react';
import api from '../services/api';
import { Application, Candidate } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useDebounce } from '../hooks/useDebounce';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState } from '../components/ErrorState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { formatDate } from '../utils/formatters';
import { Avatar } from '../components/Avatar';

const SkillChips: React.FC<{ skills: string[] }> = ({ skills }) => (
  <div className="flex flex-wrap gap-1.5">
    {skills.length === 0 ? (
      <span className="text-xs text-stone-500">No skills identified</span>
    ) : (
      skills.map((skill) => (
        <span key={skill} className="px-2 py-0.5 rounded bg-stone-50 text-stone-700 text-[11px] font-medium border border-stone-200">
          {skill}
        </span>
      ))
    )}
  </div>
);

const CandidateProfile: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [cand, apps] = await Promise.all([
      api.get<Candidate>(`/candidates/${id}`),
      api.get<Application[]>(`/applications?candidate_id=${encodeURIComponent(id)}`),
    ]);
    return { candidate: cand.data, applications: apps.data };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const c = data?.candidate;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-900/40" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Candidate profile"
        className="fixed right-0 top-0 z-50 h-[100dvh] w-full max-w-md overflow-y-auto border-l border-stone-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {c && <Avatar name={c.full_name} size="lg" />}
            <div className="min-w-0">
              <h2 className="text-xl font-extrabold text-stone-900 break-words">{c?.full_name ?? '…'}</h2>
              {c?.current_title && <p className="text-sm text-brand-700">{c.current_title}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-stone-600 hover:text-stone-900" aria-label="Close profile">
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading && !data ? (
          <LoadingSpinner message="Opening profile…" />
        ) : error ? (
          <ErrorState className="mt-6" message={error} onRetry={reload} />
        ) : c ? (
          <div className="mt-6 space-y-6">
            <div className="space-y-2 text-sm text-stone-700">
              <p className="flex items-center gap-2"><Mail className="w-4 h-4 text-stone-500" /><a className="hover:underline break-all" href={`mailto:${c.email}`}>{c.email}</a></p>
              {c.phone && <p className="flex items-center gap-2"><Phone className="w-4 h-4 text-stone-500" />{c.phone}</p>}
              {c.location && <p className="flex items-center gap-2"><MapPin className="w-4 h-4 text-stone-500" />{c.location}</p>}
              {c.linkedin_url && <p className="flex items-center gap-2"><Linkedin className="w-4 h-4 text-stone-500" /><a className="text-brand-700 hover:underline break-all" href={c.linkedin_url} target="_blank" rel="noreferrer">LinkedIn</a></p>}
              {c.github_url && <p className="flex items-center gap-2"><Github className="w-4 h-4 text-stone-500" /><a className="text-brand-700 hover:underline break-all" href={c.github_url} target="_blank" rel="noreferrer">GitHub</a></p>}
              <p className="text-xs text-stone-500">{c.experience_years} years experience · added {formatDate(c.created_at)}</p>
            </div>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-600">Skills</h3>
              <SkillChips skills={c.skills || []} />
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-600">Applications</h3>
              {data!.applications.length === 0 ? (
                <p className="text-sm text-stone-500">Hasn't applied to a specific job yet.</p>
              ) : (
                <ul className="space-y-2">
                  {data!.applications.map((a) => (
                    <li key={a.id} className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-sm font-medium text-stone-900 min-w-0">
                          <Briefcase className="w-3.5 h-3.5 shrink-0 text-stone-500" />
                          <span className="break-words">{a.job?.title ?? 'A job'}</span>
                        </p>
                        <StatusBadge status={a.stage} />
                      </div>
                      <div className="mt-1.5 flex items-center gap-3 text-xs text-stone-600">
                        {typeof a.match_score === 'number' && (
                          <span className="flex items-center gap-1 text-emerald-700"><Award className="w-3 h-3" />{a.match_score}% match</span>
                        )}
                        <span>Applied {formatDate(a.created_at)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {c.notes && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-600">Notes</h3>
                <p className="whitespace-pre-line text-sm text-stone-700">{c.notes}</p>
              </section>
            )}
          </div>
        ) : null}
      </aside>
    </>
  );
};

export const CandidatesPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 300);
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');

  const { data, loading, error, reload } = useAsync(
    () => api.get<Candidate[]>(`/candidates?search=${encodeURIComponent(debouncedSearch)}`).then((r) => r.data),
    [debouncedSearch]
  );
  const candidates = data ?? [];

  const openProfile = (id: string) => setParams({ id });
  const closeProfile = () => setParams({});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Candidates</h1>
        <p className="text-sm text-stone-500 mt-1">Everyone who's applied or been added, with their skills at a glance.</p>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-stone-500 absolute left-3 top-3" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or skill, e.g. “Python”"
          aria-label="Search candidates"
          className="w-full bg-white border border-stone-200 rounded-lg pl-10 pr-4 py-2 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500"
        />
      </div>

      {loading && !data ? (
        <LoadingSpinner message="Gathering your candidates…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : candidates.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          {debouncedSearch ? `No candidates match “${debouncedSearch}”.` : 'No candidates yet. Screen a resume and they’ll show up here.'}
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 ${loading ? 'opacity-60' : ''}`}>
          {candidates.map((cand) => (
            <button
              key={cand.id}
              onClick={() => openProfile(cand.id)}
              className="text-left bg-white border border-stone-200/80 rounded-2xl shadow-card p-5 space-y-4 hover:shadow-lift hover:border-brand-300 focus:outline-none focus-visible:border-brand-500 transition min-w-0"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={cand.full_name} />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-stone-900 break-words">{cand.full_name}</h3>
                    {cand.current_title && <p className="text-xs text-brand-700 font-medium mt-0.5">{cand.current_title}</p>}
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-300">
                  {cand.experience_years} yrs exp
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-stone-600">
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                  <span className="truncate">{cand.email}</span>
                </div>
                {cand.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-stone-500" />
                    <span>{cand.phone}</span>
                  </div>
                )}
                {cand.location && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-stone-500" />
                    <span>{cand.location}</span>
                  </div>
                )}
              </div>

              <div>
                <p className="text-[10px] font-semibold text-stone-600 uppercase tracking-wider mb-1.5">Skills</p>
                <SkillChips skills={(cand.skills || []).slice(0, 8)} />
              </div>
              <p className="text-sm font-semibold text-brand-700">View profile →</p>
            </button>
          ))}
        </div>
      )}

      {selectedId && <CandidateProfile id={selectedId} onClose={closeProfile} />}
    </div>
  );
};
