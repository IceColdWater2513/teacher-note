import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { APP_CONFIG, isSupabaseConfigured } from '../config.js';

let client = null;

export function getSupabase() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!client) {
    client = createClient(
      APP_CONFIG.SUPABASE_URL,
      APP_CONFIG.SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          storageKey: APP_CONFIG.AUTH_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      },
    );
  }
  return client;
}
