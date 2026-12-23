import { describe, it, expect } from 'vitest';
import { inboxNotice } from '@/lib/inbox/messageStatus';

describe('inboxNotice', () => {
  it('maps state to Arabic messages', () => {
    expect(inboxNotice({})).toBeNull();
    expect(inboxNotice({ channelDisconnected: true })?.title).toBe('القناة مفصولة');
    expect(inboxNotice({ credits: 0 })?.title).toBe('رصيدك خلص');
    expect(inboxNotice({ credits: 5 })?.title).toBe('رصيدك قرّب يخلص');
    expect(inboxNotice({ credits: 500 })).toBeNull();
    expect(inboxNotice({ failedSend: true, channelDisconnected: true })?.title).toBe('الرسالة ماتبعتتش');
  });
});
