'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckIcon } from '@/components/icons';
import { toast } from '@/components/ui/Toast';

interface Linked { id: string; provider: string; label: string | null; status: string }

const CHANNELS = [
  { key: 'whatsapp', provider: 'cloud_api', name: 'واتساب', needs: 'رقمك يفضل شغال على موبايلك عادي. لازم يكون على تطبيق «واتساب بيزنس»، وهتمسح كود بالموبايل.' },
  { key: 'instagram', provider: 'instagram', name: 'إنستجرام', needs: 'لازم الحساب يكون بيزنس أو كريتور.' },
  { key: 'facebook', provider: 'messenger', name: 'ماسنجر', needs: 'ادخل بالحساب اللي ماسك الصفحة، واختار الصفحة.' },
  { key: 'tiktok', provider: 'tiktok', name: 'تيك توك', needs: 'لازم حساب بيزنس موثّق عند تيك توك. لو مش موثّق، الرسايل مش هتوصل للمساعد.' },
];
const ERRORS: Record<string, string> = {
  full: 'وصلنا لأقصى عدد حسابات مربوطة دلوقتي. كلمنا من صفحة المساعدة ونفتحلك مكان.',
  forbidden: 'صاحب الحساب أو المدير بس يقدر يربط.',
  link_failed: 'الربط مش بيرد دلوقتي. جرب كمان دقيقة.',
};

/** One button per channel: sign in on the platform, come back linked. */
export function LinkChannels() {
  const [linked, setLinked] = useState<Linked[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState('');

  const [who, setWho] = useState<{ replyAll: boolean; history: string | null } | null>(null);

  const load = useCallback(async () => {
    void fetch('/api/channels/link').then((r) => r.json()).then((d) => setWho(d.whatsapp ?? null)).catch(() => {});
    const d = await fetch('/api/channels/connect').then((r) => r.json()).catch(() => null);
    setLinked((d?.connections ?? []).filter((c: Linked) => c.status === 'active'));
  }, []);
  const call = useCallback(async (body: Record<string, unknown>) => {
    try {
      const r = await fetch('/api/channels/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (r.ok) return d;
      setError(ERRORS[d?.error] ?? (r.status === 429 ? 'جربت كتير. استنى شوية وجرب تاني.' : 'معرفناش نربط، جرب تاني.'));
    } catch {
      setError('معرفناش نربط، اتأكد من النت.');
    }
    return null;
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const back = q.get('linked');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    if (!back) { void load(); return; }
    window.history.replaceState(null, '', '/channels');
    void (async () => {
      const d = await call({ action: 'sync' });
      const want = CHANNELS.find((c) => c.key === back)?.provider;
      if (d?.providers.includes(want)) toast('success', 'اتربط، والمساعد هيرد من دلوقتي');
      else if (d) setError(d.full ? ERRORS.full : 'الربط ماكملش. جرب تاني، ووافق على كل الصلاحيات اللي بتظهر.');
      await load();
    })();
  }, [load, call]);

  const start = async (platform: string) => {
    setBusy(platform);
    setError('');
    const d = await call({ action: 'start', platform });
    if (d?.url) window.location.assign(d.url);
    else setBusy('');
  };
  const unlink = async (id: string) => {
    const r = await fetch('/api/channels/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'disconnect', connectionId: id }) }).catch(() => null);
    toast(r?.ok ? 'success' : 'error', r?.ok ? 'اتفصل. المساعد مش هيرد هنا تاني' : 'معرفناش نفصله، جرب تاني');
    setRemoving('');
    void load();
  };

  return (
    <>
      {error && <p role="alert" className="note-error">{error}</p>}
      <ul className="sheet divide-y divide-line">
        {CHANNELS.map((c) => {
          const on = (linked ?? []).filter((l) => l.provider === c.provider);
          return (
            <li key={c.key} className="space-y-2 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-sans text-lg font-bold">{c.name}</h2>
                {on.length > 0
                  ? <span className="flex items-center gap-1 font-semibold text-pen"><CheckIcon /> المساعد بيرد</span>
                  : <button disabled={!linked || !!busy} onClick={() => void start(c.key)} className="btn btn-pen">{busy === c.key ? 'بنفتح...' : `اربط ${c.name}`}</button>}
              </div>
              {on.length === 0 && <p className="text-muted">{c.needs}</p>}
              {on.map((l) => (
                <p key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-muted">
                  <span dir="auto" className="min-w-0 break-words">{l.label}</span>
                  {removing === l.id ? (
                    <span className="flex gap-1">
                      <button onClick={() => void unlink(l.id)} className="btn bg-stamp text-white">أيوه، افصله</button>
                      <button onClick={() => setRemoving('')} className="btn btn-plain">لأ</button>
                    </span>
                  ) : <button onClick={() => setRemoving(l.id)} className="btn btn-stamp">افصله</button>}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      {who && (
        <fieldset className="sheet space-y-2 px-5 py-4">
          <legend className="sr-only">المساعد يرد على مين في واتساب؟</legend>
          <h2 className="font-sans text-lg font-bold">المساعد يرد على مين في واتساب؟</h2>
          {[
            { all: false, t: 'الناس الجديدة بس', d: 'اللي كلمتهم في آخر 6 شهور، زي أهلك وأصحابك، رسايلهم مش بتدخل هنا خالص. بتفضل على موبايلك بس.' },
            { all: true, t: 'كل الناس', d: 'أي حد يبعت على الرقم. اختارها لو الرقم للشغل بس.' },
          ].map((o) => (
            <label key={String(o.all)} className={`block cursor-pointer rounded-md border-2 px-4 py-2 has-focus-visible:outline-3 has-focus-visible:outline-pen ${who.replyAll === o.all ? 'border-pen bg-pen-soft' : 'border-line'}`}>
              <input type="radio" name="who" className="sr-only" checked={who.replyAll === o.all} onChange={async () => { if (await call({ action: 'who', replyAll: o.all })) { setWho({ ...who, replyAll: o.all }); toast('success', 'اتحفظ'); } }} />
              <span className="block font-semibold">{o.t}</span>
              <span className="block text-sm text-muted">{o.d}</span>
            </label>
          ))}
          {!who.replyAll && who.history !== 'imported' && (
            <p className="note">{who.history === 'requested'
              ? 'واتساب لسه بيبعت محادثاتك القديمة عشان نعرف مين جديد. لحد ما يخلص، المساعد مش هيرد على حد.'
              : 'واتساب مابعتش محادثاتك القديمة، فمش عارفين مين جديد ومين قديم، والمساعد ساكت. افصل الرقم واربطه تاني ووافق على مشاركة المحادثات، أو اختار «كل الناس».'}</p>
          )}
          <p className="text-sm text-muted">لو رديت بنفسك من موبايلك، المساعد بيسكت في المحادثة دي. ترجّعه من صفحة «المحادثات».</p>
        </fieldset>
      )}
    </>
  );
}
