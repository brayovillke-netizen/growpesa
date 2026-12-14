import { createClient } from '@supabase/supabase-js';

let rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
if (rawUrl && !rawUrl.startsWith('http')) {
  rawUrl = `https://${rawUrl}`;
}

const supabaseUrl = rawUrl.startsWith('http') ? rawUrl : 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

// Attach JWT from localStorage to every Supabase request.
// Supabase PostgREST verifies Authorization with the project JWT secret and
// uses the decoded claims (phone, app_role, okoa_creator_id) in RLS policies.
const customFetch: typeof fetch = (input, init) => {
  if (typeof window !== 'undefined') {
    try {
      const token = localStorage.getItem('growpesa_jwt');
      if (token) {
        const headers = new Headers(init?.headers || {});
        headers.set('Authorization', `Bearer ${token}`);
        return fetch(input, { ...init, headers });
      }
    } catch {}
  }
  return fetch(input, init);
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: customFetch,
  },
});