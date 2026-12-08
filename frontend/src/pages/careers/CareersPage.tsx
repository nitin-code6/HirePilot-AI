import React, { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Banknote, Briefcase, Heart, MapPin } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { CareersShell, PublicCompany, PublicJob, TYPE_WORDS, publicApi } from './CareersLayout';

export const CareersPage: React.FC = () => {
  const [params] = useSearchParams();
  const src = params.get('src');
  const { data, loading, error, reload } = useAsync(
    () => publicApi.get<{ company: PublicCompany; jobs: PublicJob[] }>('').then((r) => r.data), []);

  useEffect(() => {
    if (data?.company) document.title = `Careers at ${data.company.name}`;
  }, [data]);

  const company = data?.company;
  const jobs = data?.jobs ?? [];

  return (
    <CareersShell company={company}>
      {loading && !data ? (
        <p className="text-center text-stone-500 py-20">Loading jobs…</p>
      ) : error ? (
        <div className="text-center py-20 space-y-3">
          <p className="text-stone-700">We couldn't load the jobs right now.</p>
          <button onClick={reload} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Try again</button>
        </div>
      ) : (
        <div className="space-y-12">
          <section className="text-center sm:text-left">
            <p className="text-sm font-semibold text-accent-600">We're hiring</p>
            <h1 className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight text-stone-900">
              Come build with {company?.name}
            </h1>
            {company?.about && <p className="mt-4 max-w-2xl text-lg leading-relaxed text-stone-600">{company.about}</p>}
          </section>

          <section aria-labelledby="open-roles">
            <h2 id="open-roles" className="text-xl font-bold text-stone-900">
              Open roles {jobs.length > 0 && <span className="text-stone-400 font-semibold">({jobs.length})</span>}
            </h2>
            {jobs.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-stone-600">
                No open roles right now. Please check back soon!
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {jobs.map((job) => (
                  <li key={job.slug}>
                    <Link
                      to={`/careers/${job.slug}${src ? `?src=${encodeURIComponent(src)}` : ''}`}
                      className="block rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-card hover:border-brand-300 hover:shadow-lift transition-all"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <h3 className="text-lg font-bold text-stone-900">{job.title}</h3>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600">
                            {job.location && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" />{job.location.split(' (')[0]}</span>}
                            {job.type && <span className="inline-flex items-center gap-1.5"><Briefcase className="w-4 h-4" />{TYPE_WORDS[job.type] || job.type}</span>}
                            {job.salary_range && <span className="inline-flex items-center gap-1.5"><Banknote className="w-4 h-4" />{job.salary_range}</span>}
                          </div>
                        </div>
                        <span className="self-start sm:self-auto rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">View and apply</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(company?.culture || (company?.benefits?.length ?? 0) > 0) && (
            <section className="grid gap-6 sm:grid-cols-2">
              {company?.culture && (
                <div className="rounded-2xl bg-white border border-stone-200 p-6">
                  <h2 className="text-lg font-bold text-stone-900">How we work</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-stone-600">{company.culture}</p>
                  {company.location_policy && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-stone-600"><MapPin className="w-4 h-4" />{company.location_policy}</p>
                  )}
                </div>
              )}
              {(company?.benefits?.length ?? 0) > 0 && (
                <div className="rounded-2xl bg-white border border-stone-200 p-6">
                  <h2 className="text-lg font-bold text-stone-900">What you get</h2>
                  <ul className="mt-3 space-y-2">
                    {company!.benefits.map((b) => (
                      <li key={b} className="flex gap-2 text-[15px] text-stone-700"><Heart className="w-4 h-4 mt-1 text-accent-500 shrink-0" />{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </CareersShell>
  );
};
