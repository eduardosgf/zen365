import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import DashboardPage from './pages/DashboardPage';
import AnalysisPage from './pages/AnalysisPage';
import ManagementPage from './pages/ManagementPage';
import { useTheme } from './hooks/useTheme';

function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setBooted(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, booted };
}

function RequireAuth({ session, children }: { session: Session | null; children: ReactNode }) {
  if (!session) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  const { session, booted } = useSession();
  // Inicializa o useTheme no root só para garantir que o efeito de aplicar o
  // tema ao <html> rode assim que o React monta — o index.html já fez isso
  // antes do root aparecer, então isto é só uma segunda camada de defesa.
  useTheme();
  const navigate = useNavigate();

  if (!booted) {
    return <div className="container">Carregando…</div>;
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to={session ? '/dashboard' : '/login'} replace />} />
      <Route path="/login" element={<LoginPage session={session} navigate={navigate} />} />
      <Route path="/signup" element={<SignupPage session={session} navigate={navigate} />} />
      <Route path="/auth/callback" element={<AuthCallbackPage navigate={navigate} />} />
      <Route
        path="/dashboard"
        element={
          <RequireAuth session={session}>
            <DashboardPage session={session} />
          </RequireAuth>
        }
      />
      <Route
        path="/analysis"
        element={
          <RequireAuth session={session}>
            <AnalysisPage session={session} />
          </RequireAuth>
        }
      />
      <Route
        path="/gestao"
        element={
          <RequireAuth session={session}>
            <ManagementPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}