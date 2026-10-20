import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../lib/database.types';

export type AdminClient = SupabaseClient<Database>;

/**
 * Client with write access to the `events` table. Uses the secret key, which bypasses Row Level
 * Security – it must only ever run on the scraper side (local machine / GitHub Actions).
 *
 * Environment: SUPABASE_URL, SUPABASE_SECRET_KEY (legacy name SUPABASE_SERVICE_ROLE_KEY also works)
 */
export function createAdminClient(): AdminClient {
  const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Chybí SUPABASE_URL nebo SUPABASE_SECRET_KEY (viz .env.example).');
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * A client that can only be trusted to read: the admin client when the secret key is set (CI has nothing else),
 * otherwise the publishable key from `.env`, so a dry run works without the secret. RLS lets everyone read the
 * tables, so the data is the same either way.
 */
export function createReadClient(): AdminClient {
  if (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY) return createAdminClient();
  const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Chybí SUPABASE_URL a EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (nebo SUPABASE_SECRET_KEY), viz .env.example.');
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
