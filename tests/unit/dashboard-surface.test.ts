import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import nextConfig from '../../next.config';
import { chatLink } from '@/lib/chatLink';
import { toInboxMessage } from '@/lib/inbox/messageStatus';

const root = path.resolve(__dirname, '../..');
const REMOVED = ['analytics', 'fleet', 'flows', 'pipeline', 'broadcast', 'comments', 'agents'];

describe('unfinished pages are not reachable', () => {
  it('redirects every removed area to /dashboard', async () => {
    const rules = await nextConfig.redirects!();
    for (const d of REMOVED) {
      expect(rules).toContainEqual({ source: `/${d}/:path*`, destination: '/dashboard', permanent: false });
      expect(fs.existsSync(path.join(root, 'src/app', d))).toBe(false);
    }
  });
  it('no navigation links to them', () => {
    for (const f of ['AppNavigation', 'MobileBottomBar', 'CommandPalette']) {
      const src = fs.readFileSync(path.join(root, `src/components/${f}.tsx`), 'utf8');
      for (const d of REMOVED) expect(src).not.toContain(`"/${d}`);
    }
  });
});

describe('chat link', () => {
  it('builds origin/c/slug', () => {
    expect(chatLink('https://x.test', 'my-store')).toBe('https://x.test/c/my-store');
    expect(chatLink('https://x.test/', 'متجر')).toBe('https://x.test/c/%D9%85%D8%AA%D8%AC%D8%B1');
  });
});

describe('staff messages', () => {
  it('show as human, AI messages as bot', () => {
    const row = { id: 'm', conversation_id: 'c', direction: 'outbound', content: 'x' };
    const staff = toInboxMessage({ ...row, sender_type: 'system' });
    expect(staff).toMatchObject({ senderType: 'human', outbound: true });
    expect(toInboxMessage({ ...row, sender_type: 'agent' }).senderType).toBe('bot');
  });
});
