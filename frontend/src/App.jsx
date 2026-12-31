import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import CaregiverPage from "./pages/CaregiverPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import ForgotCredentialsPage from "./pages/ForgotCredentialsPage.jsx";
import LabAnalyzerPage from "./pages/LabAnalyzerPage.jsx";
import PassportPage from "./pages/PassportPage.jsx";
import PublicPassportPage from "./pages/PublicPassportPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import SchedulePage from "./pages/SchedulePage.jsx";
import TimelinePage from "./pages/TimelinePage.jsx";

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-500">Loading MediTrack Lite...</p>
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

      {/* Auth & Recovery */}
      <Route path="/login" element={<AuthPage />} />
      <Route path="/forgot-credentials" element={<ForgotCredentialsPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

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
        <Route path="lab-analyzer" element={<LabAnalyzerPage />} />
        <Route path="timeline" element={<TimelinePage />} />
        <Route path="caregiver" element={<CaregiverPage />} />
        <Route path="passport" element={<PassportPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
