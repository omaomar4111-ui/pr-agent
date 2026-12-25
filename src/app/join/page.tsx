'use client';

import { useCallback, useEffect, useState } from 'react';
import { Page } from '@/components/Page';

type Invite = { memberId: string; shop: string };
const NEXT = ['/join', '/onboarding', '/dashboard'];

/** A shop invited this person: nothing changes until they pick one of the two buttons. */
export default function JoinPage() {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/invite');
      if (res.status === 401) return window.location.assign('/login');
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!data.invite) return window.location.assign('/onboarding');
      setInvite(data.invite);
    } catch {
      setError('معرفناش نجيب الدعوة. راجع النت وجرب تاني.');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch, not during the effect
    void load();
  }, [load]);

  const answer = async (accept: boolean) => {
    if (!invite) return;
    setBusy(accept ? 'accept' : 'decline');
    setError('');
    try {
      const res = await fetch('/api/auth/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: invite.memberId, accept }),
      });
      if (res.status === 401) return window.location.assign('/login');
      const data = await res.json();
      if (res.ok && NEXT.includes(data.next)) return window.location.assign(data.next);
      if (res.status === 409) {
        setError('الدعوة اتغيرت. راجعها تاني.');
        setInvite(null);
        await load();
      } else setError('معرفناش نحفظ اختيارك. جرب تاني.');
    } catch {
      setError('مفيش اتصال دلوقتي. راجع النت وجرب تاني.');
    }
    setBusy(null);
  };

  return (
    <Page narrow title={invite ? `${invite.shop} عايزك في فريقه` : 'دعوة لفريق'} hint={invite ? 'لو انضميت هتشتغل على محلهم. لو لأ هنفتحلك محل ليك.' : undefined}>
      <meta name="robots" content="noindex, nofollow" />
      {error && <p role="alert" className="note-error">{error}</p>}
      {invite ? (
        <div className="sheet flex flex-col gap-3 p-5 sm:flex-row">
          <button type="button" disabled={!!busy} onClick={() => answer(true)} className="btn btn-pen btn-lg flex-1">
            {busy === 'accept' ? 'بنضمك...' : 'انضم للفريق'}
          </button>
          <button type="button" disabled={!!busy} onClick={() => answer(false)} className="btn btn-line btn-lg flex-1">
            {busy === 'decline' ? 'بنجهزلك محلك...' : 'لأ، عايز أعمل محل ليا'}
          </button>
        </div>
      ) : error ? (
        <button type="button" onClick={() => { setError(''); void load(); }} className="btn btn-line">جرب تاني</button>
      ) : (
        <p role="status" className="text-muted">بنجيب الدعوة...</p>
      )}
    </Page>
  );
}
