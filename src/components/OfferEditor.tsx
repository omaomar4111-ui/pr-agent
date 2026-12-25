'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckIcon, CrossIcon, RetryIcon } from '@/components/icons';
import { matchOptions, SuggestInput } from '@/components/SuggestInput';
import { toast } from '@/components/ui/Toast';
import { UNIT_KEYS, UNITS, type Answer, type Details, type Unit } from '@/lib/catalog/details';

export interface Offer {
  id: string; name: string; price: number; category: string; inStock: boolean;
  sizes: string[]; colors: string[]; description: string; details: Details;
}
interface Question { q: string; options: string[] }

/** Used when the AI cannot be reached, so the form always works. */
const PLAIN_QUESTIONS: Question[] = [
  { q: 'إيه اللي داخل في السعر؟', options: [] },
  { q: 'بياخد وقت قد إيه؟', options: ['نفس اليوم', 'يومين لتلاتة', 'أسبوع', 'حسب الطلب'] },
  { q: 'مناسب لمين؟', options: [] },
  { q: 'حاجة مهمة العميل لازم يعرفها؟', options: [] },
];

/** «S، M,L» as the list it stands for. */
export const splitList = (v: string): string[] => v.split(/[،,]/).map((x) => x.trim()).filter(Boolean);

async function ask<T>(body: Record<string, unknown>): Promise<T | null> {
  try {
    const r = await fetch('/api/catalog/assist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    return r.ok && d?.success ? (d as T) : null;
  } catch {
    return null;
  }
}

/** Name first. Only then the price and the questions that fit exactly that product or service. */
export function OfferEditor({ offer, onClose, onSaved }: { offer: Offer | null; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const [name, setName] = useState(offer?.name ?? '');
  const [offers, setOffers] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>(offer?.details.answers ?? []);
  const [kind, setKind] = useState<Details['kind']>(offer?.details.kind ?? 'service');
  const [unit, setUnit] = useState<Unit>(offer?.details.unit ?? 'fixed');
  const [price, setPrice] = useState(offer && offer.price > 0 ? String(offer.price) : '');
  const [description, setDescription] = useState(offer?.description ?? '');
  const [writing, setWriting] = useState(false);
  const [inStock, setInStock] = useState(offer?.inStock ?? true);
  const [saving, setSaving] = useState(false);
  // Only products that already have sizes or colors keep them.
  const variants = !!(offer?.sizes.length || offer?.colors.length);
  const [sizes, setSizes] = useState(offer?.sizes.join('، ') ?? '');
  const [colors, setColors] = useState(offer?.colors.join('، ') ?? '');

  // What this trade usually sells, once per opening.
  useEffect(() => {
    void ask<{ names: string[] }>({ action: 'offers' }).then((d) => { if (d) setOffers((o) => [...new Set([...o, ...d.names])]); });
  }, []);

  // Not enough matches for what is being typed: ask for closer ones after a short pause.
  useEffect(() => {
    const typed = name.trim();
    if (questions || typed.length < 3 || matchOptions(offers, typed).length >= 3) return;
    let live = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      const d = await ask<{ names: string[] }>({ action: 'names', name: typed });
      if (!live) return;
      setSearching(false);
      if (d) setOffers((o) => [...new Set([...d.names, ...o])]);
    }, 600);
    return () => { live = false; clearTimeout(timer); setSearching(false); };
    // offers is left out on purpose: new suggestions must not ask again for the same text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, questions]);

  const loadQuestions = useCallback(async (forName: string, keepUnit: boolean) => {
    if (!forName.trim()) return;
    setAsking(true);
    const d = await ask<{ kind: Details['kind']; unit: Unit; questions: Question[] }>({ action: 'questions', name: forName.trim() });
    setQuestions(d?.questions ?? PLAIN_QUESTIONS);
    if (d && !keepUnit) { setKind(d.kind); setUnit(d.unit); }
    setAsking(false);
  }, []);

  // Editing opens with the questions of the saved product.
  const editing = useRef(offer?.name);
  useEffect(() => {
    if (!editing.current) return;
    const t = setTimeout(() => void loadQuestions(editing.current!, true), 0);
    return () => clearTimeout(t);
  }, [loadQuestions]);

  const answerOf = (q: string) => answers.find((x) => x.q === q)?.a ?? [];
  const setAnswer = (q: string, a: string[]) => setAnswers((all) => [...all.filter((x) => x.q !== q), ...(a.length ? [{ q, a }] : [])]);
  const toggle = (q: string, o: string) => { const a = answerOf(q); setAnswer(q, a.includes(o) ? a.filter((x) => x !== o) : [...a, o]); };
  const own = (q: Question) => answerOf(q.q).find((x) => !q.options.includes(x)) ?? '';
  const setOwn = (q: Question, v: string) => setAnswer(q.q, [...answerOf(q.q).filter((x) => q.options.includes(x)), ...(v ? [v] : [])]);

  const write = async () => {
    setWriting(true);
    const d = await ask<{ text: string }>({ action: 'compose', name: name.trim(), details: { answers } });
    setWriting(false);
    if (d) setDescription(d.text);
    else toast('error', 'معرفناش نكتبها دلوقتي. احفظ عادي، والمساعد هيستخدم إجاباتك.');
  };

  const dirty = name.trim() !== (offer?.name ?? '') || description !== (offer?.description ?? '')
    || price !== (offer && offer.price > 0 ? String(offer.price) : '') || JSON.stringify(answers) !== JSON.stringify(offer?.details.answers ?? [])
    || sizes !== (offer?.sizes.join('، ') ?? '') || colors !== (offer?.colors.join('، ') ?? '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questions) return void loadQuestions(name, false);
    if (saving) return;
    if (unit !== 'quote' && !(Number(price) > 0)) return toast('error', 'اكتب السعر، أو اختار «حسب الطلب»');
    setSaving(true);
    try {
      const res = await fetch('/api/products', {
        method: offer ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: offer?.id, name: name.trim(), price: unit === 'quote' ? 0 : Number(price), description, inStock,
          category: offer?.category,
          sizes: variants ? splitList(sizes) : offer?.sizes, colors: variants ? splitList(colors) : offer?.colors, details: { kind, unit, answers },
        }),
      });
      if (!res.ok) return toast('error', res.status === 400 ? 'راجع البيانات، فيه حاجة مش مظبوطة' : res.status === 403 ? 'حسابك مايقدرش يعدّل المنتجات' : 'معرفناش نحفظ، جرب تاني');
      toast('success', 'اتحفظ، والمساعد هيستخدمه من الرد الجاي');
      onSaved();
    } catch {
      toast('error', 'معرفناش نحفظ، اتأكد من النت');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // Escape or the phone's back button must not throw away what was typed; the X still closes.
      onCancel={(e) => { if (dirty) e.preventDefault(); }}
      aria-label="بيانات المنتج أو الخدمة"
      className="m-0 mt-auto max-h-[94dvh] min-h-[60dvh] w-full max-w-none rounded-t-2xl bg-paper p-5 text-ink backdrop:bg-ink/50 sm:m-auto sm:max-w-2xl sm:rounded-lg sm:p-6"
    >
      <form onSubmit={save} noValidate className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl">{offer ? 'تعديل' : 'إضافة جديدة'}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="btn btn-plain -me-3"><CrossIcon /></button>
        </div>

        {!questions ? (
          <>
            <SuggestInput
              label="بتبيع أو بتقدم إيه؟"
              hint="اكتب أول كلمة واختار من الاقتراحات."
              placeholder="مثال: إدارة سوشيال ميديا"
              value={name}
              options={offers}
              busy={searching}
              autoFocus
              maxLength={200}
              onChange={setName}
              onPick={(o) => void loadQuestions(o, false)}
            />
            <button type="submit" disabled={!name.trim() || asking} className="btn btn-pen btn-lg w-full">{asking ? 'بنجهز أسئلة تناسبها...' : 'كمّل'}</button>
          </>
        ) : (
          <>
            <div className="flex items-end gap-2">
              <label className="field-label flex-1">
                الاسم
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className="field" />
              </label>
              {!offer && <button type="button" onClick={() => { setQuestions(null); setAnswers([]); setDescription(''); }} className="btn btn-line">غيّرها</button>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">
                طريقة السعر
                <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className="field">
                  {UNIT_KEYS.map((u) => <option key={u} value={u}>{UNITS[u]}</option>)}
                </select>
              </label>
              {unit !== 'quote' && (
                <label className="field-label">
                  السعر بالجنيه
                  <input type="number" inputMode="decimal" min="0.01" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className="field" />
                </label>
              )}
            </div>

            {variants && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field-label">
                  المقاسات
                  <input value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="مثال: S، M، L" className="field" />
                </label>
                <label className="field-label">
                  الألوان
                  <input value={colors} onChange={(e) => setColors(e.target.value)} placeholder="مثال: أبيض، أسود" className="field" />
                </label>
              </div>
            )}

            <div className="space-y-6 border-t-2 border-ink pt-5">
              <p className="text-muted">اختار اللي ينطبق عليك. اللي مش عارفه سيبه.</p>
              {questions.map((q) => (
                <fieldset key={q.q}>
                  <legend className="mb-2 font-semibold">{q.q}</legend>
                  <div className="flex flex-wrap gap-2">
                    {q.options.map((o) => {
                      const on = answerOf(q.q).includes(o);
                      return (
                        <button key={o} type="button" aria-pressed={on} onClick={() => toggle(q.q, o)}
                          className={`flex min-h-11 items-center gap-1.5 rounded-md border-2 px-3 text-start text-[0.9375rem] font-semibold transition-colors ${on ? 'border-pen bg-pen-soft text-pen' : 'border-line hover:border-muted'}`}>
                          {on && <CheckIcon size={16} />}{o}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    value={own(q)}
                    onChange={(e) => setOwn(q, e.target.value)}
                    maxLength={200}
                    placeholder={q.options.length ? 'أو اكتب إجابتك' : 'اكتب إجابتك'}
                    aria-label={`إجابتك: ${q.q}`}
                    className="field mt-2"
                  />
                </fieldset>
              ))}
            </div>

            <div className="space-y-3 border-t-2 border-ink pt-5">
              <label className="field-label">
                اللي المساعد هيقوله للعميل
                <textarea rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="دوس «اكتبهالي» وهتتكتب من إجاباتك، وعدّل فيها براحتك." className="field" />
              </label>
              <button type="button" onClick={write} disabled={writing || !answers.length} className="btn btn-line w-full sm:w-auto">
                {description && <RetryIcon size={18} />}{writing ? 'بنكتب...' : description ? 'اكتبها بشكل تاني' : 'اكتبهالي'}
              </button>
            </div>

            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} className="size-5" /> متاح دلوقتي
            </label>
            <button type="submit" disabled={saving || !name.trim()} className="btn btn-pen btn-lg w-full">{saving ? 'بنحفظ...' : 'حفظ'}</button>
          </>
        )}
      </form>
    </dialog>
  );
}
