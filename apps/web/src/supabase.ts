import { createClient } from '@supabase/supabase-js';

export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Zen365';
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export function getConfigurationError(): string | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return 'O dashboard ainda não foi configurado com o Supabase.';
  try {
    const url = new URL(SUPABASE_URL);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return 'A URL do Supabase deve usar HTTPS.';
  } catch {
    return 'A URL do Supabase é inválida.';
  }
  return null;
}

export const supabase = createClient(SUPABASE_URL || 'https://placeholder.supabase.co', SUPABASE_ANON_KEY || 'placeholder', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});