import React from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

/** Public API client: no login token, and no redirect to the recruiter login page. */
export const publicApi = axios.create({ baseURL: '/api/v1/public/careers' });

export interface PublicCompany {
  name: string;
  tagline?: string;
  logo_url?: string;
  about?: string;
  culture?: string;
  benefits: string[];
  location_policy?: string;
}

export interface PublicJob {
  slug: string;
  title: string;
  department?: string;
  location?: string;
  type?: string;
  level?: string;
  salary_range?: string;
  published_at?: string;
  apply_deadline?: string | null;
  ad_short?: string;
  requirements: string[];
  description?: string;
  preferred_skills?: string[];
  responsibilities?: string[];
  min_experience_years?: number;
}

export const TYPE_WORDS: Record<string, string> = {
  full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', internship: 'Internship',
};

export const CompanyMark: React.FC<{ company?: PublicCompany; to?: string }> = ({ company, to = '/careers' }) => (
  <Link to={to} className="inline-flex items-center gap-3">
    {company?.logo_url ? (
      <img src={company.logo_url} alt="" className="w-10 h-10 rounded-xl object-cover" />
    ) : (
      <span className="w-10 h-10 rounded-xl bg-brand-600 text-white font-extrabold text-lg flex items-center justify-center" aria-hidden="true">
        {(company?.name || 'L').charAt(0)}
      </span>
    )}
    <span>
      <span className="block text-lg font-extrabold text-stone-900 leading-tight">{company?.name || 'Careers'}</span>
      {company?.tagline && <span className="block text-xs text-stone-500">{company.tagline}</span>}
    </span>
  </Link>
);

export const CareersShell: React.FC<{ company?: PublicCompany; children: React.ReactNode }> = ({ company, children }) => (
  <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
    <header className="bg-white border-b border-stone-200">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <CompanyMark company={company} />
        <Link to="/careers" className="text-sm font-semibold text-brand-700 hover:text-brand-800">All jobs</Link>
      </div>
    </header>
    <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">{children}</main>
    <footer className="border-t border-stone-200 bg-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 text-xs text-stone-500 flex flex-wrap justify-between gap-2">
        <span>© {new Date().getFullYear()} {company?.name || ''}</span>
        <span>Powered by <span className="font-semibold text-brand-700">HirePilot</span></span>
      </div>
    </footer>
  </div>
);

/** Renders the plain-text job description: blank lines split sections, "- " lines become bullets. */
export const JobText: React.FC<{ text: string }> = ({ text }) => {
  const blocks = text.split(/\n\s*\n/).map((b) => b.split('\n').filter((l) => l.trim()));
  return (
    <div className="space-y-5">
      {blocks.map((lines, i) => {
        const hasHeading = lines.length > 1 && !lines[0].startsWith('- ') && lines[0].length <= 60;
        const body = hasHeading ? lines.slice(1) : lines;
        const bullets = body.every((l) => l.startsWith('- '));
        return (
          <section key={i}>
            {hasHeading && <h2 className="text-lg font-bold text-stone-900 mb-2">{lines[0]}</h2>}
            {bullets ? (
              <ul className="space-y-1.5">
                {body.map((l, j) => (
                  <li key={j} className="flex gap-2.5 text-[15px] leading-relaxed text-stone-700">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-brand-500 shrink-0" aria-hidden="true" />
                    {l.slice(2)}
                  </li>
                ))}
              </ul>
            ) : (
              body.map((l, j) => <p key={j} className="text-[15px] leading-relaxed text-stone-700">{l}</p>)
            )}
          </section>
        );
      })}
    </div>
  );
};
