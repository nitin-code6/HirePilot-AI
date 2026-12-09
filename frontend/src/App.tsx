import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLayout } from './layouts/AppLayout';
import { LoginPage } from './pages/LoginPage';

// Each page is its own chunk, so the first load only downloads what it shows
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage })));
const JobsPage = lazy(() => import('./pages/JobsPage').then((m) => ({ default: m.JobsPage })));
const CreateJobPage = lazy(() => import('./pages/CreateJobPage').then((m) => ({ default: m.CreateJobPage })));
const CandidatesPage = lazy(() => import('./pages/CandidatesPage').then((m) => ({ default: m.CandidatesPage })));
const ResumeScreeningPage = lazy(() => import('./pages/ResumeScreeningPage').then((m) => ({ default: m.ResumeScreeningPage })));
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const NewJobPage = lazy(() => import('./pages/NewJobPage').then((m) => ({ default: m.NewJobPage })));
const JobDetailPage = lazy(() => import('./pages/JobDetailPage').then((m) => ({ default: m.JobDetailPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const CareersPage = lazy(() => import('./pages/careers/CareersPage').then((m) => ({ default: m.CareersPage })));
const FeedbackPage = lazy(() => import('./pages/careers/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));
const CareerJobPage = lazy(() => import('./pages/careers/CareerJobPage').then((m) => ({ default: m.CareerJobPage })));
const AgentActivityPage = lazy(() => import('./pages/AgentActivityPage').then((m) => ({ default: m.AgentActivityPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const FullScreenLoading: React.FC = () => (
  <div className="min-h-screen bg-stone-50 flex items-center justify-center text-stone-600">Loading HirePilot...</div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullScreenLoading />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Suspense fallback={<FullScreenLoading />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {/* Public pages for candidates: no login */}
              <Route path="/careers" element={<CareersPage />} />
              <Route path="/careers/:slug" element={<CareerJobPage />} />
              <Route path="/feedback/:token" element={<FeedbackPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="assistant" element={<AIAssistantPage />} />
                <Route path="jobs" element={<JobsPage />} />
                <Route path="jobs/new" element={<NewJobPage />} />
                <Route path="jobs/new/manual" element={<CreateJobPage />} />
                <Route path="jobs/:id" element={<JobDetailPage />} />
                <Route path="candidates" element={<CandidatesPage />} />
                <Route path="screening" element={<ResumeScreeningPage />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="approvals" element={<ApprovalsPage />} />
                <Route path="activity" element={<AgentActivityPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
};

export default App;
