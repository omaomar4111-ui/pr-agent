'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckIcon } from '@/components/icons';
import { toast } from '@/components/ui/Toast';
import { CHANNEL_NAME } from '@/lib/channels/names';

interface Asset { provider: string; id: string; label: string }
interface Linked { id: string; provider: string; label: string | null; status: string; callback?: string; verifyToken?: string }
type Result = Asset & { state: 'on' | 'taken' | 'webhook' | 'register' | 'pin' | 'failed' };
const RETRY: Result['state'][] = ['pin', 'register', 'failed'];

const KINDS = ['cloud_api', 'messenger', 'instagram'];
const ERRORS: Record<string, string> = {
  bad_format: 'المفتاحين مش مكتوبين صح. انسخهم كاملين من غير مسافات.',
  bad_token: 'ميتا رفضت مفتاح الدخول (Token). اعمل واحد جديد وحطه.',
  bad_secret: 'مفتاح التطبيق (App Secret) مش بتاع نفس التطبيق. راجعه.',
  meta_down: 'ميتا مش بترد دلوقتي. جرب كمان دقيقة.',
  forbidden: 'صاحب الحساب أو المدير بس يقدر يربط.',
  bad_pin: 'رقم الأمان لازم يكون 6 أرقام.',
};
const STATE: Record<Result['state'], string> = {
  on: 'اتربط. المساعد هيرد هنا',
  taken: 'مربوط بمحل تاني على PR Agent. افصله من هناك الأول',
  webhook: 'فاضل خطوة واحدة تحت',
  pin: 'رقم الأمان بتاع واتساب مش مظبوط. اكتبه تحت وجرب تاني',
  register: 'ميتا ماقبلتش تشغّل الرقم. اتأكد إنه متأكد في WhatsApp Manager، وجرب تاني',
  failed: 'ميتا ماسمحتش. راجع صلاحيات المفتاح في الخطوة 4، وجرب تاني',
};

const STEPS: { t: string; d: string; href?: string }[] = [
  { t: 'اعمل تطبيق في ميتا', d: 'افتح الرابط، دوس Create App، واختار واتساب وماسنجر وإنستجرام، واربطه بالبيزنس بتاعك.', href: 'https://developers.facebook.com/apps' },
  { t: 'انسخ مفتاح التطبيق', d: 'جوه التطبيق: App settings، بعدها Basic، ودوس Show جنب App Secret.' },
  { t: 'اعمل مستخدم للنظام', d: 'افتح الرابط، دوس Add واختار Admin. بعدها Assign assets، وادّيله التطبيق والصفحة وحساب إنستجرام وحساب واتساب.', href: 'https://business.facebook.com/settings/system-users' },
  { t: 'اعمل مفتاح الدخول', d: 'من نفس المكان دوس Generate token، واختار التطبيق، ومدته Never، وعلّم على الصلاحيات دي:' },
];
const SCOPES = ['whatsapp_business_messaging', 'whatsapp_business_management', 'pages_show_list', 'pages_messaging', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_messages', 'business_management'];

/** Links WhatsApp, Messenger and Instagram: two keys once, then the merchant ticks what to link. */
export function MetaConnect() {
  const [linked, setLinked] = useState<Linked[] | null>(null);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState('');
  const [secret, setSecret] = useState('');
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [results, setResults] = useState<Result[] | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(() => fetch('/api/channels/connect').then((r) => r.json())
    .then((d) => setLinked((d.connections ?? []).filter((c: Linked) => KINDS.includes(c.provider)))).catch(() => setLinked([])), []);
  useEffect(() => { void load(); }, [load]);

  const call = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/channels/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token.trim(), secret: secret.trim(), ...body }) });
      const d = await r.json();
      if (r.ok) return d;
      setError(r.status === 429 ? 'جربت كتير. استنى شوية وجرب تاني.' : ERRORS[d?.error] ?? 'معرفناش نكمل، جرب تاني.');
    } catch {
      setError('معرفناش نكمل، اتأكد من النت.');
    } finally {
      setBusy(false);
    }
    return null;
  };
  const keyOf = (a: Asset) => `${a.provider}:${a.id}`;

  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = await call({ action: 'find' });
    if (!d) return;
    setAssets(d.assets);
    setPicked(d.assets.map(keyOf));
  };
  const close = () => {
    setOpen(false);
    setAssets(null);
    setResults(null);
    setError('');
    setPin('');
    setToken('');
    setSecret('');
  };
  const connect = async () => {
    const d = await call({ action: 'connect', picks: assets!.filter((a) => picked.includes(keyOf(a))), ...(pin ? { pin } : {}) });
    if (!d) return;
    const again = (d.results as Result[]).filter((r) => RETRY.includes(r.state)).map(keyOf);
    // Something to retry: stay here with the keys. Otherwise drop them from the page.
    if (again.length) setPicked(again);
    else close();
    setResults(d.results);
    void load();
  };
  const unlink = async (id: string) => {
    const r = await fetch('/api/channels/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'disconnect', connectionId: id }) }).catch(() => null);
    toast(r?.ok ? 'success' : 'error', r?.ok ? 'اتفصل. المساعد مش هيرد هنا تاني' : 'معرفناش نفصله، جرب تاني');
    setRemoving(null);
    void load();
  };

  const askPin = !!results?.some((r) => r.state === 'pin');
  // What is still to be pasted in Meta, once per app. Comes from the server, so it survives a reload.
  const steps = [...new Map((linked ?? []).filter((c) => c.status === 'pending' && c.callback).map((c) => [c.callback, c])).values()];

  return (
    <section className="sheet">
      <ul className="divide-y divide-line">
        {KINDS.map((k) => {
          const mine = (linked ?? []).filter((c) => c.provider === k);
          const on = mine.some((c) => c.status === 'active');
          const half = !on && mine.some((c) => c.status === 'pending');
          return (
            <li key={k} className="px-5 py-4">
              <p className="flex items-center justify-between gap-3">
                <b className="text-lg">{CHANNEL_NAME[k]}</b>
                <span className={on ? 'flex items-center gap-1 font-semibold text-pen' : half ? 'font-semibold' : 'text-muted'}>{on ? <><CheckIcon /> المساعد بيرد</> : half ? 'فاضل خطوة' : linked ? 'مش مربوط' : '...'}</span>
              </p>
              {mine.map((c) => (
                <p key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-muted">
                  <span className="min-w-0 break-words"><span dir="auto">{c.label}</span>{on && c.status === 'pending' && <b className="text-ink"> (فاضل خطوة)</b>}</span>
                  {removing === c.id ? (
                    <span className="flex gap-1">
                      <button onClick={() => void unlink(c.id)} className="btn bg-stamp text-white">أيوه، افصله</button>
                      <button onClick={() => setRemoving(null)} className="btn btn-plain">لأ</button>
                    </span>
                  ) : <button onClick={() => setRemoving(c.id)} className="btn btn-stamp">افصله</button>}
                </p>
              ))}
            </li>
          );
        })}
      </ul>

      <div className="space-y-5 border-t border-line p-5">
        {results && (
          <ul role="status" className="note space-y-1">
            {results.map((r) => <li key={keyOf(r)}><b>{CHANNEL_NAME[r.provider]}</b> <span dir="auto">{r.label}</span>: {STATE[r.state]}</li>)}
          </ul>
        )}
        {steps.map((c) => (
          <div key={c.callback} className="space-y-2">
            {c.verifyToken ? (
              <>
                <p>فاضل خطوة: افتح التطبيق في ميتا، وادخل على Webhooks، وحط الاتنين دول، وعلّم على messages. وبعدها ابعت رسالة تجربة.</p>
                <label className="field-label">Callback URL<input readOnly dir="ltr" value={c.callback} onFocus={(e) => e.target.select()} className="field" /></label>
                <label className="field-label">Verify token<input readOnly dir="ltr" value={c.verifyToken} onFocus={(e) => e.target.select()} className="field" /></label>
              </>
            ) : <p>فاضل خطوة في ميتا. صاحب الحساب أو المدير يقدر يكملها من هنا.</p>}
          </div>
        ))}

        {!open ? (
          <button onClick={() => { setOpen(true); setResults(null); }} className="btn btn-pen btn-lg w-full">{linked?.length ? 'اربط حساب تاني' : 'اربط واتساب وماسنجر وإنستجرام'}</button>
        ) : assets ? (
          <div className="space-y-4">
            <h2 className="text-2xl">{assets.length ? 'المساعد يرد على إيه؟' : 'ملقيناش حاجة نربطها'}</h2>
            {!assets.length && <p className="text-muted">المفتاحين شغالين، بس مالهمش صلاحية على صفحة أو رقم. ارجع للخطوة 3 وادّي المستخدم الصفحة وحساب واتساب، واعمل مفتاح دخول جديد.</p>}
            {assets.map((a) => (
              <label key={keyOf(a)} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" checked={picked.includes(keyOf(a))} onChange={() => setPicked((p) => (p.includes(keyOf(a)) ? p.filter((x) => x !== keyOf(a)) : [...p, keyOf(a)]))} className="size-5 accent-pen" />
                <span><b>{CHANNEL_NAME[a.provider]}</b> <span dir="auto">{a.label}</span></span>
              </label>
            ))}
            {askPin && (
              <div className="space-y-1">
                <label className="field-label">رقم الأمان بتاع واتساب (6 أرقام)<input inputMode="numeric" autoComplete="off" dir="ltr" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="field" /></label>
                <p className="text-sm text-muted">هتلاقيه في WhatsApp Manager، اختار الرقم، بعدها Two-step verification.</p>
              </div>
            )}
            {error && <p role="alert" className="note-error">{error}</p>}
            <div className="flex gap-2">
              {assets.length > 0 && <button disabled={busy || !picked.length || (pin.length > 0 && pin.length < 6)} onClick={() => void connect()} className="btn btn-pen">{busy ? 'بنربط...' : 'اربط وشغّل المساعد'}</button>}
              <button onClick={() => { setAssets(null); setResults(null); setPin(''); }} className="btn btn-plain">رجوع</button>
            </div>
          </div>
        ) : (
          <form onSubmit={find} noValidate className="space-y-5">
            <ol className="space-y-4">
              {STEPS.map((s, i) => (
                <li key={s.t} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-pen font-bold text-pen">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="font-bold">{s.t}</p>
                    <p className="text-muted">{s.d}</p>
                    {s.href && <a href={s.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-pen underline underline-offset-4">افتح ميتا</a>}
                    {i === 3 && <p dir="ltr" className="mt-1 break-words text-start text-sm">{SCOPES.join(', ')}</p>}
                  </div>
                </li>
              ))}
            </ol>
            <label className="field-label">مفتاح التطبيق (App Secret)<input type="password" autoComplete="off" dir="ltr" value={secret} onChange={(e) => setSecret(e.target.value)} className="field" /></label>
            <label className="field-label">مفتاح الدخول (Token)<input type="password" autoComplete="off" dir="ltr" value={token} onChange={(e) => setToken(e.target.value)} className="field" /></label>
            {error && <p role="alert" className="note-error">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !token.trim() || !secret.trim()} className="btn btn-pen">{busy ? 'بندوّر...' : 'هات صفحاتي وأرقامي'}</button>
              <button type="button" onClick={close} className="btn btn-plain">إلغاء</button>
            </div>
            <p className="text-sm text-muted">المفتاحين بيتحفظوا مشفّرين، ومحدش يقدر يشوفهم تاني من هنا.</p>
          </form>
        )}

        <details open={open} className="border-t border-line pt-4">
          <summary className="min-h-11 cursor-pointer font-semibold">اعرف قبل ما تربط</summary>
          <ul className="list-disc space-y-2 ps-5 text-muted">
            <li><b className="text-ink">واتساب:</b> استخدم رقم جديد. الرقم اللي بتربطه بالطريقة دي مش هيفتح على تطبيق واتساب في الموبايل.</li>
            <li><b className="text-ink">تكلفة واتساب:</b> ميتا بتدّي أول 1,000 رد في الشهر ببلاش لكل رقم، وبعدها بتحاسبك هي على كل رد.</li>
            <li><b className="text-ink">إنستجرام:</b> لازم حساب بيزنس مربوط بصفحة فيسبوك. وافتح من إعدادات الرسايل «السماح بالوصول إلى الرسائل».</li>
            <li><b className="text-ink">ماسنجر وإنستجرام:</b> ميتا ممكن تطلب مراجعة التطبيق قبل ما المساعد يرد على كل الناس. لحد ساعتها هيرد على حسابات فريقك بس.</li>
          </ul>
        </details>
      </div>
    </section>
  );
}
