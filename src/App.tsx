import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ROLE_HOME_ROUTE } from '@/lib/constants';
import { supabaseConfigError } from '@/lib/supabase';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import type { UserRole } from '@/types/database';

// Layouts
import { CitizenLayout } from '@/layouts/CitizenLayout';
import { AuthorityLayout } from '@/layouts/AuthorityLayout';
import { WorkerLayout } from '@/layouts/WorkerLayout';

// Public & Auth
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';

// Citizen Portal
import { CitizenDashboard } from '@/pages/citizen/CitizenDashboard';
import { ReportIssuePage } from '@/pages/citizen/ReportIssuePage';
import { MyComplaintsPage } from '@/pages/citizen/MyComplaintsPage';
import { NearbyIssuesPage } from '@/pages/citizen/NearbyIssuesPage';
import { CommunityPage } from '@/pages/citizen/CommunityPage';
import { CitizenNotifications } from '@/pages/citizen/CitizenNotifications';
import { ProfileSettingsPage } from '@/pages/citizen/ProfileSettingsPage';

// Authority Portal
import { AuthorityOverview } from '@/pages/authority/AuthorityOverview';
import { LiveIssueMapPage } from '@/pages/authority/LiveIssueMapPage';
import { AllComplaintsPage } from '@/pages/authority/AllComplaintsPage';
import { AIInsightsPage } from '@/pages/authority/AIInsightsPage';
import { DepartmentManagement } from '@/pages/authority/DepartmentManagement';
import { WorkerManagement } from '@/pages/authority/WorkerManagement';
import { ResolutionVerification } from '@/pages/authority/ResolutionVerification';
import { AnalyticsReportsPage } from '@/pages/authority/AnalyticsReportsPage';
import { PublicAccountability } from '@/pages/authority/PublicAccountability';
import { AuthoritySettings } from '@/pages/authority/AuthoritySettings';

// Worker Portal
import { WorkerPortal } from '@/pages/worker/WorkerPortal';

/** Strict Role-Based Route Guard */
const RequireRole: React.FC<{ allow: UserRole[]; children: React.ReactNode }> = ({
  allow,
  children,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950">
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
              </BrowserRouter>
              <Toaster position="bottom-left" richColors closeButton />
            </DataProvider>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
