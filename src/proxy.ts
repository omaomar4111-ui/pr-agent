import type { NextRequest } from 'next/server';
import { refreshSessionCookies } from '@/lib/auth/refresh';

export function proxy(request: NextRequest) {
  return refreshSessionCookies(request);
}

export const config = {
  // Pages and dashboard APIs. Auth, webhook, public and static paths are left out.
  matcher: ['/((?!api/auth|api/webhooks|api/public|c/|_next/static|_next/image|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml)$).*)'],
};
