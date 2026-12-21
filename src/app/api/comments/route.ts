import { NextResponse } from 'next/server';
import { instagramEnabled } from '@/lib/features';
import { sessionTenant, unauthorized, notImplemented } from '@/lib/apiAuth';

/** Comment-to-DM is Instagram/Facebook only: 404 unless FEATURE_INSTAGRAM=true; real handler lands post-launch. */
export async function POST() {
  if (!instagramEnabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  return notImplemented('comment_to_dm');
}
