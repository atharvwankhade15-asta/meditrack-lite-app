import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import AnalyticsPage from "./pages/AnalyticsPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import CaregiverPage from "./pages/CaregiverPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import InsightsPage from "./pages/InsightsPage.jsx";
import LabAnalyzerPage from "./pages/LabAnalyzerPage.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import PassportPage from "./pages/PassportPage.jsx";
import PublicPassportPage from "./pages/PublicPassportPage.jsx";
import SchedulePage from "./pages/SchedulePage.jsx";
import TimelinePage from "./pages/TimelinePage.jsx";

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Loading MediTrack Lite...
          </p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      {/* Public QR Health Passport route (works unauthenticated) */}
      <Route path="/passport/:token" element={<PublicPassportPage />} />

      {/* Auth */}
      <Route path="/login" element={<AuthPage />} />

      {/* Protected app routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="lab-analyzer" element={<LabAnalyzerPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="timeline" element={<TimelinePage />} />
        <Route path="caregiver" element={<CaregiverPage />} />
        <Route path="passport" element={<PassportPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
