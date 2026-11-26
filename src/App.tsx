import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { api, type SessionResponse } from './lib/api';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OverviewPage } from './pages/OverviewPage';
import { LivePage } from './pages/LivePage';
import { NeedsAttentionPage } from './pages/NeedsAttentionPage';
import { FieldMapPage } from './pages/FieldMapPage';
import { GalleryPage } from './pages/GalleryPage';
import { PlantDetailPage } from './pages/PlantDetailPage';
import { InsightsPage } from './pages/InsightsPage';
import { InsightsPrintPage } from './pages/InsightsPrintPage';
import { AdminPage } from './pages/AdminPage';
import { PreflightPage } from './pages/PreflightPage';
import { StagePage } from './pages/StagePage';
import type { SessionUser } from './lib/types';

function RemovedScreen() {
  return (
    <div className="min-h-screen bg-[#F4FAF6] flex items-center justify-center p-6">
      <div className="kd-card max-w-md w-full p-8 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#0B1A10]">Your access has been removed</h1>
        <p className="text-sm text-[#55665B]">
          The presenter has removed your access to this live demo session. Please contact the presenter if you believe this was a mistake.
        </p>
        <Link
          to="/"
          className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#0B5D33] text-white text-sm font-semibold"
        >
          Return home
        </Link>
      </div>
    </div>
  );
}

function RequireUser({
  session,
  loading,
  children,
}: {
  session: SessionResponse | null;
  loading: boolean;
  children: (user: SessionUser) => ReactNode;
}) {
  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-[#55665B] font-mono text-sm">
        Loading Kdroid session…
      </div>
    );
  }
  if (session?.removed) {
    return <RemovedScreen />;
  }
  if (!session?.user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children(session.user)}</>;
}

function RequireAdmin({
  session,
  loading,
  children,
}: {
  session: SessionResponse | null;
  loading: boolean;
  children: (user: SessionUser) => ReactNode;
}) {
  return (
    <RequireUser session={session} loading={loading}>
      {(user) => {
        if (!user.isAdmin) {
          return <Navigate to="/dashboard/live" replace />;
        }
        return <>{children(user)}</>;
      }}
    </RequireUser>
  );
}

export default function App() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const s = await api.getSession();
      setSession(s);
    } catch {
      setSession({ user: null, profile: null, mode: 'local-demo' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage mode="login" onAuthSuccess={refreshSession} />} />
        <Route path="/signup" element={<AuthPage mode="signup" onAuthSuccess={refreshSession} />} />

        <Route
          path="/dashboard"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <OverviewPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/live"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <LivePage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/needs-attention"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <NeedsAttentionPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/field-map"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <FieldMapPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/gallery"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <GalleryPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/plants/:id"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <PlantDetailPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/insights"
          element={
            <RequireUser session={session} loading={loading}>
              {(user) => <InsightsPage user={user} />}
            </RequireUser>
          }
        />
        <Route
          path="/dashboard/insights/print"
          element={
            <RequireUser session={session} loading={loading}>
              {() => <InsightsPrintPage />}
            </RequireUser>
          }
        />

        {/* Legacy control route redirects cleanly into Admin Console */}
        <Route path="/dashboard/control" element={<Navigate to="/dashboard/admin" replace />} />

        <Route
          path="/dashboard/admin"
          element={
            <RequireAdmin session={session} loading={loading}>
              {(user) => <AdminPage user={user} />}
            </RequireAdmin>
          }
        />
        <Route
          path="/dashboard/preflight"
          element={
            <RequireAdmin session={session} loading={loading}>
              {(user) => <PreflightPage user={user} />}
            </RequireAdmin>
          }
        />
        <Route
          path="/dashboard/stage"
          element={
            <RequireAdmin session={session} loading={loading}>
              {() => <StagePage />}
            </RequireAdmin>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
