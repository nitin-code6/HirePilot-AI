import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, AlertCircle, Compass, HeartHandshake, Clock3, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getErrorMessage } from '../utils/formatters';

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@hirepilot.ai', password: 'admin123' },
  { label: 'HR Manager', email: 'hr@hirepilot.ai', password: 'hr123' },
  { label: 'Recruiter', email: 'recruiter@hirepilot.ai', password: 'recruiter123' },
];

const PERKS = [
  { icon: Clock3, text: 'Spend less time on admin and more time talking to people.' },
  { icon: HeartHandshake, text: 'Fair, explainable resume matching for every applicant.' },
  { icon: ShieldCheck, text: 'Nothing goes out without your OK. You stay in charge.' },
];

const inputClass =
  'w-full bg-white border border-stone-300 rounded-xl pl-10 pr-4 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 transition';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('admin@hirepilot.ai');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(getErrorMessage(err, "That email and password didn't match. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 grid lg:grid-cols-2">
      {/* Welcome panel */}
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-brand-900 p-12 text-brand-50">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent-400/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />

        <div className="relative flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-accent-400 flex items-center justify-center">
            <Compass className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-extrabold text-white">HirePilot</span>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-4xl font-extrabold leading-tight text-white">
            Hiring is about people. <span className="text-accent-300">We'll handle the busywork.</span>
          </h1>
          <ul className="mt-8 space-y-4">
            {PERKS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-brand-100">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon className="h-4 w-4 text-accent-300" />
                </span>
                <span className="pt-1.5 text-sm leading-relaxed">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-brand-300">Made for recruiters, hiring managers and HR teams.</p>
      </section>

      {/* Sign-in form */}
      <section className="flex flex-col justify-center px-5 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="lg:hidden mb-8 flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-accent-400 flex items-center justify-center">
              <Compass className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-extrabold text-stone-900">HirePilot</span>
          </div>

          <h2 className="text-2xl font-extrabold text-stone-900">Welcome back 👋</h2>
          <p className="mt-1.5 text-sm text-stone-500">Sign in to see who's waiting to hear from you today.</p>

          {error && (
            <div role="alert" className="mt-6 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-stone-700 mb-1.5">Work email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-3.5" />
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required
                  autoComplete="email" placeholder="you@company.com" className={inputClass} />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-stone-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-3.5" />
                <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
                  autoComplete="current-password" placeholder="••••••••" className={inputClass} />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60"
            >
              {loading ? 'Signing you in…' : 'Sign in'}
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="mt-8 rounded-2xl border border-dashed border-stone-300 bg-white p-4">
            <p className="text-xs font-semibold text-stone-500">Just exploring? Try a demo account:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {DEMO_ACCOUNTS.map((acct) => {
                const active = email === acct.email;
                return (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => { setEmail(acct.email); setPassword(acct.password); }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      active
                        ? 'bg-brand-50 text-brand-800 border-brand-300'
                        : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {acct.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
