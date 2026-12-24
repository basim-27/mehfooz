import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DataBackendMode } from '../types/mehfooz';

const rawUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

function normalizeSupabaseOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url.replace(/\/+$/, '');
  }
}

export const isSupabaseConfigured = Boolean(
  rawUrl &&
    rawAnonKey &&
    /^https?:\/\//i.test(rawUrl) &&
    !rawUrl.includes('MY_SUPABASE_URL') &&
    !rawAnonKey.includes('MY_SUPABASE_ANON_KEY')
);

const normalizedUrl = isSupabaseConfigured ? normalizeSupabaseOrigin(rawUrl) : '';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !normalizedUrl) {
    return null;
  }
  if (!client) {
    try {
      client = createClient(normalizedUrl, rawAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      });
    } catch {
      return null;
    }
  }
  return client;
}

export function getDataBackendMode(): DataBackendMode {
  return getSupabaseClient() ? 'SUPABASE_LIVE' : 'DEMO_LOCAL_MODE';
}
