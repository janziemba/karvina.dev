import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

let client: SupabaseClient<Database> | undefined;

/**
 * Read-only client for the app. Uses the publishable key, which is safe to ship:
 * Row Level Security only allows reading the `events` table.
 *
 * Created lazily so a missing configuration shows up as a normal, displayable error
 * (instead of crashing at import time, including during server rendering).
 */
export function getSupabase(): SupabaseClient<Database> {
  if (client) return client;

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Chybí konfigurace Supabase (EXPO_PUBLIC_SUPABASE_URL a EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).',
    );
  }

  // The app has no user accounts, so there is no session to persist or refresh.
  client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
