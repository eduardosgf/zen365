import { useEffect } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';

// Handles the email-confirmation / /auth/callback redirect.
export default function AuthCallbackPage(_props: { navigate: NavigateFunction }) {
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      navigate(data.session ? '/dashboard' : '/login', { replace: true });
    });
  }, [navigate]);

  return <div className="container">Confirmando o seu acesso…</div>;
}