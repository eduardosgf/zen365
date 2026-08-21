export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Zen365';
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const WEB_APP_URL = import.meta.env.VITE_WEB_APP_URL || '';

export function getConfigurationError() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return 'A extensão ainda não foi configurada com o Supabase.';
  }
  try {
    const url = new URL(SUPABASE_URL);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return 'A URL do Supabase deve usar HTTPS.';
  } catch {
    return 'A URL do Supabase é inválida.';
  }
  return null;
}
