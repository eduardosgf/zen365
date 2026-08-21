import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, getConfigurationError } from './config.js';

export const AUTH_STORAGE_KEY = 'supabaseAuthSession';

const chromeStorageAdapter = {
  async getItem(key) {
    const stored = await chrome.storage.local.get([key]);
    return stored[key] ?? null;
  },
  async setItem(key, value) {
    await chrome.storage.local.set({ [key]: value });
  },
  async removeItem(key) {
    await chrome.storage.local.remove([key]);
  },
};

let client;

export function getSupabase() {
  const error = getConfigurationError();
  if (error) throw new Error(error);
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: chromeStorageAdapter,
        storageKey: AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

export async function getSession() {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function getAuthState() {
  const configurationError = getConfigurationError();
  if (configurationError) return { authenticated: false, configurationError };
  const session = await getSession();
  return {
    authenticated: Boolean(session?.user),
    email: session?.user?.email || null,
    userId: session?.user?.id || null,
    expiresAt: session?.expires_at ? session.expires_at * 1000 : null,
  };
}

export async function signUp(email, password) {
  const { data, error } = await getSupabase().auth.signUp({ email, password });
  if (error) throw error;
  return { needsEmailConfirmation: !data.session, email: data.user?.email || email };
}

export async function signIn(email, password) {
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { email: data.user.email, userId: data.user.id };
}

export async function signOut() {
  const supabase = getSupabase();
  await supabase.auth.signOut({ scope: 'local' });
  await chrome.storage.local.remove([AUTH_STORAGE_KEY]);
}

export async function refreshSessionIfNeeded() {
  const session = await getSession();
  if (!session) return null;
  const expiresSoon = !session.expires_at || session.expires_at * 1000 - Date.now() < 90_000;
  if (!expiresSoon) return session;
  const { data, error } = await getSupabase().auth.refreshSession();
  if (error) throw error;
  return data.session;
}
