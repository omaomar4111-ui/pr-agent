import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '@/lib/supabaseClient';

export interface SessionUser {
  userId: string;
  email: string;
}

/** Parses the PLATFORM_OWNER_EMAILS allowlist (comma list, case-insensitive). Empty => nobody. */
export function parseOwnerEmails(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isPlatformOwnerEmail(email: string | null | undefined, raw = process.env.PLATFORM_OWNER_EMAILS): boolean {
  if (!email) return false;
  return parseOwnerEmails(raw).has(email.trim().toLowerCase());
}

/** Authenticated user from the session cookie (no tenant needed). Null when not signed in. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const store = await cookies();
    const token =
      store.get('sb-access-token')?.value || store.get('supabase-auth-token')?.value || store.get('auth_token')?.value;
    if (!token) return null;
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await client.auth.getUser(token);
    const u = data?.user;
    if (!u?.id || !u.email) return null;
    return { userId: u.id, email: u.email };
  } catch {
    return null;
  }
}
