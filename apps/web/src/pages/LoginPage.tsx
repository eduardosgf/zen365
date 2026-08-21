import { type FormEvent, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { NavigateFunction } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { APP_NAME, getConfigurationError, supabase } from '../supabase';

export default function LoginPage({ session, navigate }: { session: Session | null; navigate: NavigateFunction }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const configError = getConfigurationError();

  useEffect(() => {
    if (session) navigate('/dashboard', { replace: true });
  }, [session, navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (authError) setError(authError.message);
    // Success is handled by the onAuthStateChange listener in App.
  }

  return (
    <div className="auth-layout">
      <div className="auth-card">
        <h1>{APP_NAME}</h1>
        <p className="subtitle">Entre para acessar o seu dashboard de apostas na nuvem.</p>
        {configError ? (
          <p className="form-msg error">{configError}</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Senha</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error && <p className="form-msg error">{error}</p>}
            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? 'Entrando…' : 'Entrar'}
            </button>
          </form>
        )}
        <div className="link-row">
          Ainda não tem conta? <Link to="/signup">Criar uma conta</Link>
        </div>
      </div>
    </div>
  );
}