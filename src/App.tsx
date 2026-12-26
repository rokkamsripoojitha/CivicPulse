import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { ROLE_HOME_ROUTE } from '@/lib/constants';
import { supabaseConfigError } from '@/lib/supabase';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import type { UserRole } from '@/types/database';

// Keep landing, auth & role layouts eager or lightweight so first paint stays snappy
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';

// Route-level code-split layouts & portal pages (keeps initial JS bundle lean)
const CitizenLayout = lazy(() =>
  import('@/layouts/CitizenLayout').then((m) => ({ default: m.CitizenLayout }))
);
const AuthorityLayout = lazy(() =>
  import('@/layouts/AuthorityLayout').then((m) => ({ default: m.AuthorityLayout }))
);
const WorkerLayout = lazy(() =>
  import('@/layouts/WorkerLayout').then((m) => ({ default: m.WorkerLayout }))
);

// Citizen Portal
const CitizenDashboard = lazy(() =>
  import('@/pages/citizen/CitizenDashboard').then((m) => ({ default: m.CitizenDashboard }))
);
const ReportIssuePage = lazy(() =>
  import('@/pages/citizen/ReportIssuePage').then((m) => ({ default: m.ReportIssuePage }))
);
const MyComplaintsPage = lazy(() =>
  import('@/pages/citizen/MyComplaintsPage').then((m) => ({ default: m.MyComplaintsPage }))
);
const NearbyIssuesPage = lazy(() =>
  import('@/pages/citizen/NearbyIssuesPage').then((m) => ({ default: m.NearbyIssuesPage }))
);
const CommunityPage = lazy(() =>
  import('@/pages/citizen/CommunityPage').then((m) => ({ default: m.CommunityPage }))
);
const CitizenNotifications = lazy(() =>
  import('@/pages/citizen/CitizenNotifications').then((m) => ({ default: m.CitizenNotifications }))
);
const ProfileSettingsPage = lazy(() =>
  import('@/pages/citizen/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage }))
);

// Authority Portal
const AuthorityOverview = lazy(() =>
  import('@/pages/authority/AuthorityOverview').then((m) => ({ default: m.AuthorityOverview }))
);
const LiveIssueMapPage = lazy(() =>
  import('@/pages/authority/LiveIssueMapPage').then((m) => ({ default: m.LiveIssueMapPage }))
);
const AllComplaintsPage = lazy(() =>
  import('@/pages/authority/AllComplaintsPage').then((m) => ({ default: m.AllComplaintsPage }))
);
const AIInsightsPage = lazy(() =>
  import('@/pages/authority/AIInsightsPage').then((m) => ({ default: m.AIInsightsPage }))
);
const DepartmentManagement = lazy(() =>
  import('@/pages/authority/DepartmentManagement').then((m) => ({ default: m.DepartmentManagement }))
);
const WorkerManagement = lazy(() =>
  import('@/pages/authority/WorkerManagement').then((m) => ({ default: m.WorkerManagement }))
);
const ResolutionVerification = lazy(() =>
  import('@/pages/authority/ResolutionVerification').then((m) => ({ default: m.ResolutionVerification }))
);
const AnalyticsReportsPage = lazy(() =>
  import('@/pages/authority/AnalyticsReportsPage').then((m) => ({ default: m.AnalyticsReportsPage }))
);
const PublicAccountability = lazy(() =>
  import('@/pages/authority/PublicAccountability').then((m) => ({ default: m.PublicAccountability }))
);
const WardIntelligencePage = lazy(() =>
  import('@/pages/authority/WardIntelligencePage').then((m) => ({ default: m.WardIntelligencePage }))
);
const AuthoritySettings = lazy(() =>
  import('@/pages/authority/AuthoritySettings').then((m) => ({ default: m.AuthoritySettings }))
);

// Worker Portal
const WorkerPortal = lazy(() =>
  import('@/pages/worker/WorkerPortal').then((m) => ({ default: m.WorkerPortal }))
);

const RouteLoadingFallback: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    className="min-h-[60vh] flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950"
  >
    <div className="flex flex-col items-center gap-3">
      <div className="h-9 w-9 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
      <p className="text-xs font-medium text-slate-500">Loading CivicPulse...</p>
    </div>
  </div>
);

/** Strict Role-Based Route Guard */
const RequireRole: React.FC<{ allow: UserRole[]; children: React.ReactNode }> = ({
  allow,
  children,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="text-xs font-medium text-slate-500">Loading CivicPulse...</p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!allow.includes(user.role)) {
    return <Navigate to={ROLE_HOME_ROUTE[user.role]} replace />;
  }
  return <>{children}</>;
};

const ThemedToaster: React.FC = () => {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="bottom-left"
      richColors
      closeButton
      toastOptions={{
        className: 'cp-toast',
      }}
    />
  );
};

export function App() {
  if (supabaseConfigError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6 dark:bg-slate-950">
        <div className="max-w-lg w-full rounded-2xl border border-red-200 bg-white p-6 shadow-xl dark:border-red-900 dark:bg-slate-900 space-y-3">
          <h1 className="text-lg font-bold text-red-700 dark:text-red-400">
            Supabase Configuration Error
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {supabaseConfigError}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Check your <code className="font-mono">.env.local</code> file (see{' '}
            <code className="font-mono">.env.example</code> and{' '}
            <code className="font-mono">docs/SUPABASE_SETUP.md</code>). Set{' '}
            <code className="font-mono">VITE_DATA_MODE=demo</code> explicitly to use local Demo Mode.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <DataProvider>
                <BrowserRouter>
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <Routes>
                      {/* Public */}
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/login" element={<LoginPage />} />
                      <Route path="/register" element={<RegisterPage />} />

                      {/* Citizen Portal (strictly citizens) */}
                      <Route
                        path="/citizen"
                        element={
                          <RequireRole allow={['citizen']}>
                            <CitizenLayout />
                          </RequireRole>
                        }
                      >
                        <Route index element={<CitizenDashboard />} />
                        <Route path="report" element={<ReportIssuePage />} />
                        <Route path="complaints" element={<MyComplaintsPage />} />
                        <Route path="nearby" element={<NearbyIssuesPage />} />
                        <Route path="community" element={<CommunityPage />} />
                        <Route path="accountability" element={<PublicAccountability />} />
                        <Route path="notifications" element={<CitizenNotifications />} />
                        <Route path="profile" element={<ProfileSettingsPage />} />
                      </Route>

                      {/* Municipal Authority Portal (strictly admin / dept manager) */}
                      <Route
                        path="/authority"
                        element={
                          <RequireRole allow={['admin', 'department_manager']}>
                            <AuthorityLayout />
                          </RequireRole>
                        }
                      >
                        <Route index element={<AuthorityOverview />} />
                        <Route path="map" element={<LiveIssueMapPage />} />
                        <Route path="complaints" element={<AllComplaintsPage />} />
                        <Route path="ai-insights" element={<AIInsightsPage />} />
                        <Route path="departments" element={<DepartmentManagement />} />
                        <Route path="workers" element={<WorkerManagement />} />
                        <Route path="verification" element={<ResolutionVerification />} />
                        <Route path="analytics" element={<AnalyticsReportsPage />} />
                        <Route path="wards" element={<WardIntelligencePage />} />
                        <Route path="accountability" element={<PublicAccountability />} />
                        <Route
                          path="settings"
                          element={
                            <RequireRole allow={['admin']}>
                              <AuthoritySettings />
                            </RequireRole>
                          }
                        />
                      </Route>

                      {/* Field Worker Portal */}
                      <Route
                        path="/worker"
                        element={
                          <RequireRole allow={['worker']}>
                            <WorkerLayout />
                          </RequireRole>
                        }
                      >
                        <Route index element={<WorkerPortal />} />
                      </Route>

                      {/* Fallback */}
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </BrowserRouter>
                <ThemedToaster />
              </DataProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
