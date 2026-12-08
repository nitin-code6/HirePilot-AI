import React, { useState, useEffect } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertTriangle, ArrowRight, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';
import { getErrorMessage } from '../utils/formatters';
import { Job, ScreeningReport } from '../types';

export const ResumeScreeningPage: React.FC = () => {
  const { notify } = useToast();
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState<ScreeningReport | null>(null);

  useEffect(() => {
    const fetchJobs = async () => {
      try {
        const res = await api.get<Job[]>('/jobs');
        // Only open requisitions can receive applications
        const open = res.data.filter((j) => j.status === 'published' || j.status === 'draft');
        setJobs(open);
        if (open.length > 0) {
          setSelectedJobId(open[0].id);
        }
      } catch (err) {
        setJobsError(getErrorMessage(err, "We couldn't load your jobs."));
      }
    };
    fetchJobs();
  }, []);

  const handleUploadAndScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !selectedJobId) return;

    setUploading(true);
    setReport(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('job_id', selectedJobId);

    try {
      const res = await api.post('/resumes/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      // Fetch resulting screening report
      const reportRes = await api.get(`/resumes/${res.data.id}/report`);
      setReport(reportRes.data);
      notify('Resume screened successfully.', 'success');
    } catch (err) {
      notify(getErrorMessage(err, 'Resume upload and screening failed.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">Screen a resume</h1>
        <p className="text-sm text-stone-500 mt-1">
          Upload a resume and we'll show how well it fits the job, and exactly why.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Form */}
        <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-4 sm:p-6 space-y-5 min-w-0">
          <h2 className="text-base font-semibold text-stone-900">1. Pick a job and a resume</h2>

          <form onSubmit={handleUploadAndScreen} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-stone-700 mb-1.5">
                Which job?
              </label>
              <select
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-lg px-4 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-brand-500"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} ({j.department})
                  </option>
                ))}
              </select>
              {jobsError && <p className="mt-1.5 text-xs text-rose-700">{jobsError}</p>}
              {!jobsError && jobs.length === 0 && (
                <p className="mt-1.5 text-xs text-stone-500">No open jobs yet. Post one first.</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-stone-700 mb-1.5">
                Their resume (PDF, DOCX or TXT)
              </label>
              <div className="border-2 border-dashed border-stone-200 hover:border-stone-300 rounded-xl p-8 text-center transition-colors">
                <UploadCloud className="w-10 h-10 text-stone-500 mx-auto mb-2" />
                <p className="text-xs text-stone-600 mb-2">Choose a PDF, DOCX or TXT resume (max 10 MB)</p>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  required
                  onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)}
                  className="text-xs text-stone-600 file:mr-4 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-brand-600 file:text-white hover:file:bg-brand-700 cursor-pointer"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={uploading || !file}
              className="w-full bg-brand-600 hover:bg-brand-700 text-white font-medium py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 transition-all shadow-lg shadow-brand-900/10 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{uploading ? 'Reading the resume…' : 'Check the fit'}</span>
            </button>
          </form>
        </div>

        {/* Screening Results Report Card */}
        <div className="bg-white border border-stone-200/80 rounded-2xl shadow-card p-6">
          <h2 className="text-base font-semibold text-stone-900 mb-4">2. How well they fit</h2>

          {!report ? (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 border border-stone-200 rounded-xl bg-stone-50">
              <FileText className="w-8 h-8 text-stone-400 mb-2" />
              <p className="text-xs text-stone-500">Your match report will appear here, with the skills they have and what's missing.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-stone-50 rounded-xl border border-stone-200">
                <div>
                  <span className="text-xs text-stone-600">Deterministic Match Score</span>
                  <div className="text-3xl font-extrabold text-brand-700 mt-0.5">{report.overall_score}%</div>
                </div>
                <div className="text-right text-xs space-y-1 text-stone-600">
                  <div>Skills Match: <strong className="text-stone-800">{report.skills_score}%</strong></div>
                  <div>Experience: <strong className="text-stone-800">{report.experience_score}%</strong></div>
                  <div>Education: <strong className="text-stone-800">{report.education_score}%</strong></div>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">Skills they have</p>
                <div className="flex flex-wrap gap-1.5">
                  {report.matching_skills.map((s, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                      ✓ {s}
                    </span>
                  ))}
                </div>
              </div>

              {report.missing_skills.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-stone-700 uppercase tracking-wider mb-1.5">Gaps to ask about</p>
                  <div className="flex flex-wrap gap-1.5">
                    {report.missing_skills.map((s, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium">
                        ✗ {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3.5 bg-stone-50 rounded-lg border border-stone-200 text-xs text-stone-700 leading-relaxed">
                <strong className="text-brand-700 block mb-1">Explainable AI Summary:</strong>
                {report.explanation}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
