import type { NextRequest } from 'next/server';
import { gate } from '@/lib/auth/gate';
import { refreshSessionCookies } from '@/lib/auth/refresh';

export async function proxy(request: NextRequest) {
  // The refresh updates request.cookies, so the gate sees the current session.
  const response = await refreshSessionCookies(request);
  return gate(request) ?? response;
}

export const config = {
  // Pages and dashboard APIs. Auth, webhook, public and static paths are left out.
  matcher: ['/((?!api/auth|api/webhooks|api/public|c/|_next/static|_next/image|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml)$).*)'],
};
