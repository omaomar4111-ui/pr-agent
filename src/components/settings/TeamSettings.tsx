'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/components/ui/Toast';

type Role = 'owner' | 'admin' | 'agent' | 'reviewer' | 'viewer';
interface Member { id: string; email: string; role: Role; status: 'active' | 'pending' | 'revoked' }

const ROLES: Record<Role, { label: string; can: string }> = {
  owner: { label: 'صاحب الحساب', can: 'كل حاجة' },
  admin: { label: 'مدير', can: 'كل حاجة، ويضيف موظفين ويغيّر الإعدادات' },
  agent: { label: 'مبيعات وخدمة عملاء', can: 'يرد على العملاء، ويأكد الطلبات، ويعدّل المنتجات' },
  reviewer: { label: 'مراجع جودة', can: 'يقرا المحادثات، ويقيّم ردود المساعد ويصححها. مايردش على العملاء' },
  viewer: { label: 'مشاهدة بس', can: 'يتفرج من غير ما يغيّر حاجة' },
};
const STAFF: Role[] = ['agent', 'reviewer', 'admin', 'viewer'];
const ERRORS: Record<string, string> = {
  already_added: 'الإيميل ده متضاف قبل كده',
  invalid_request: 'الإيميل مش مظبوط، راجعه',
  forbidden: 'صاحب الحساب أو المدير بس يقدر يعمل كده',
};

export function TeamSettings() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [me, setMe] = useState<{ email: string; role: Role } | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(() =>
    fetch('/api/settings/team')
      .then((r) => r.json())
      .then((d) => { if (!d.success) throw new Error('load_failed'); setMembers(d.members); setMe(d.me); setFailed(false); })
      .catch(() => setFailed(true)), []);
  useEffect(() => { void load(); }, [load]);

  /** Sends a change and says why when it is refused. */
  const send = async (init: RequestInit, query = ''): Promise<{ mailed?: boolean } | null> => {
    setBusy(true);
    try {
      const r = await fetch(`/api/settings/team${query}`, { headers: { 'Content-Type': 'application/json' }, ...init });
      const d = await r.json();
      if (!r.ok) { toast('error', ERRORS[d?.error] ?? 'معرفناش نحفظ، جرب تاني'); return null; }
      await load();
      return d;
    } catch {
      toast('error', 'معرفناش نحفظ، اتأكد من النت');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const d = await send({ method: 'POST', body: JSON.stringify({ email, role }) });
    if (!d) return;
    setEmail('');
    toast('success', d.mailed ? 'اتضاف، وبعتناله إيميل فيه طريقة الدخول' : 'اتضاف. قوله يدخل على الموقع بالإيميل ده');
  };

  if (failed) return <p role="alert" className="note-error">مقدرناش نحمّل الفريق، حدّث الصفحة وجرب تاني.</p>;
  if (!members) return <p className="text-muted">بنحمّل...</p>;
  const manage = me?.role === 'owner' || me?.role === 'admin';

  return (
    <div className="space-y-6">
      {manage && (
        <form onSubmit={invite} noValidate className="sheet space-y-5 p-5 md:p-6">
          <h2 className="text-2xl">ضيف موظف</h2>
          <label className="field-label">
            إيميله
            <input type="email" dir="ltr" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" className="field" />
          </label>
          <fieldset>
            <legend className="mb-2 font-semibold">شغله إيه؟</legend>
            <div className="grid gap-2">
              {STAFF.map((r) => (
                <label key={r} className={`cursor-pointer rounded-md border-2 px-4 py-2 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen ${role === r ? 'border-pen bg-pen-soft' : 'border-line hover:border-muted'}`}>
                  <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                  <span className="block font-semibold">{ROLES[r].label}</span>
                  <span className="block text-sm text-muted">{ROLES[r].can}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={busy || !email.trim()} className="btn btn-pen w-full sm:w-auto">{busy ? 'بنضيفه...' : 'ضيفه للفريق'}</button>
          <p className="text-sm text-muted">هيدخل بالإيميل ده بكود، من غير كلمة سر. لازم يكون إيميل ماعملش محل على PR Agent قبل كده.</p>
        </form>
      )}

      <section className="sheet">
        <h2 className="border-b border-line p-5 text-2xl">الفريق</h2>
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p dir="ltr" className="break-all text-start font-semibold">{m.email}</p>
                <p className="text-sm text-muted">{ROLES[m.role]?.label ?? m.role}{m.status === 'pending' && '، لسه ما دخلش'}</p>
              </div>
              {manage && m.role !== 'owner' && m.email !== me?.email && (
                removing === m.id ? (
                  <div className="flex gap-1">
                    <button disabled={busy} onClick={async () => { if (await send({ method: 'DELETE' }, `?memberId=${m.id}`)) toast('success', 'اتشال من الفريق'); setRemoving(null); }} className="btn bg-stamp text-white">أيوه، شيله</button>
                    <button onClick={() => setRemoving(null)} className="btn btn-plain">لأ</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <select aria-label={`شغل ${m.email}`} disabled={busy} value={m.role} onChange={async (e) => { if (await send({ method: 'PATCH', body: JSON.stringify({ memberId: m.id, newRole: e.target.value }) })) toast('success', 'اتغير'); }} className="field !w-auto">
                      {STAFF.map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
                    </select>
                    <button onClick={() => setRemoving(m.id)} className="btn btn-stamp">شيله</button>
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
