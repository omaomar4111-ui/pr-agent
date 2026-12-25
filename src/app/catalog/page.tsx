'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BinIcon, CrossIcon, PenIcon, PlusIcon } from '@/components/icons';
import { Page } from '@/components/Page';
import { toast } from '@/components/ui/Toast';

interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  inStock: boolean;
  sizes: string[];
  colors: string[];
  description: string;
}

const EMPTY = { id: '', name: '', price: '', category: '', sizes: '', colors: '', description: '', inStock: true };
type Form = typeof EMPTY;

const split = (s: string) => s.split(/[,،]/).map((x) => x.trim()).filter(Boolean);

export default function CatalogPage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(() =>
    fetch('/api/products')
      .then((r) => r.json())
      .then((d) => {
        if (!d?.success) throw new Error('load_failed');
        setProducts(d.products);
        setFailed(false);
      })
      .catch(() => setFailed(true)), []);

  useEffect(() => { void load(); }, [load]);

  // The native dialog gives focus trapping, Escape and focus return.
  const dialog = useRef<HTMLDialogElement>(null);
  const isOpen = form !== null;
  useEffect(() => { if (isOpen) dialog.current?.showModal(); }, [isOpen]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || saving) return;
    if (!(Number(form.price) > 0)) return toast('error', 'اكتب سعر أكبر من صفر');
    setSaving(true);
    try {
      const res = await fetch('/api/products', {
        method: form.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, price: Number(form.price), sizes: split(form.sizes), colors: split(form.colors) }),
      });
      if (!res.ok) {
        toast('error', res.status === 400 ? 'راجع البيانات، فيه حاجة مش مظبوطة' : 'معرفناش نحفظ، جرب تاني');
        return;
      }
      toast('success', 'اتحفظ، والمساعد هيستخدمه في الردود الجديدة');
      setForm(null);
      await load();
    } catch {
      toast('error', 'معرفناش نحفظ، اتأكد من النت');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const res = await fetch(`/api/products?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete_failed');
      setProducts((p) => p?.filter((x) => x.id !== id) ?? p);
      toast('success', 'اتمسح');
    } catch {
      toast('error', 'معرفناش نمسح، جرب تاني');
    } finally {
      setDeleting(null);
    }
  };

  const edit = (p: Product) =>
    setForm({ id: p.id, name: p.name, price: String(p.price), category: p.category, sizes: p.sizes.join('، '), colors: p.colors.join('، '), description: p.description, inStock: p.inStock });

  const add = <button onClick={() => setForm(EMPTY)} className="btn btn-pen"><PlusIcon size={18} /> إضافة</button>;

  return (
    <Page title="المنتجات والأسعار" hint="المساعد بيرد من القايمة دي بس، ومش بيقول سعر مش مكتوب هنا." actions={products?.length ? add : undefined}>
      {failed ? (
        <div role="alert" className="note-error flex flex-wrap items-center justify-between gap-3">
          مقدرناش نحمّل القايمة.
          <button onClick={load} className="btn btn-line">جرب تاني</button>
        </div>
      ) : !products ? (
        <p className="py-10 text-muted">بنحمّل القايمة...</p>
      ) : products.length === 0 ? (
        <div className="sheet p-6 md:p-10">
          <h2 className="text-2xl">لسه مفيش حاجة هنا</h2>
          <p className="mb-5 max-w-md text-muted">ضيف أول منتج أو خدمة بسعرها، عشان المساعد يعرف يرد لما حد يسأل بكام.</p>
          {add}
        </div>
      ) : (
        <ul className="sheet divide-y divide-line">
          {products.map((p) => (
            <li key={p.id} data-testid="product" className="grid gap-x-6 gap-y-3 p-4 md:grid-cols-[1fr_auto_auto] md:items-center md:px-5">
              <div className="min-w-0">
                <h2 className="break-words font-sans text-lg font-bold">
                  {p.name}
                  {!p.inStock && <span className="ms-2 rounded-sm bg-stamp-soft px-2 py-0.5 text-sm text-stamp">مش متاح</span>}
                </h2>
                {p.description && <p className="line-clamp-2 text-[0.9375rem]">{p.description}</p>}
                <p className="text-sm text-muted">
                  {[p.category, p.sizes.length > 0 && `المقاسات: ${p.sizes.join('، ')}`, p.colors.length > 0 && `الألوان: ${p.colors.join('، ')}`].filter(Boolean).join(' / ')}
                </p>
              </div>
              <p className="text-lg font-bold text-pen">{p.price.toLocaleString('en-US')} جنيه</p>
              <div className="-ms-3 flex gap-1 md:ms-0">
                {deleting === p.id ? (
                  <>
                    <button onClick={() => remove(p.id)} className="btn bg-stamp text-white">أيوه، امسحه</button>
                    <button onClick={() => setDeleting(null)} className="btn btn-plain">لأ</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => edit(p)} className="btn btn-plain"><PenIcon size={18} /> تعديل</button>
                    <button onClick={() => setDeleting(p.id)} className="btn btn-stamp"><BinIcon size={18} /> مسح</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <dialog
          ref={dialog}
          onClose={() => setForm(null)}
          aria-label="بيانات المنتج"
          className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-2xl bg-paper p-5 text-ink backdrop:bg-ink/50 sm:m-auto sm:max-w-lg sm:rounded-lg sm:p-6"
        >
          <form onSubmit={save} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl">{form.id ? 'تعديل' : 'منتج أو خدمة جديدة'}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="إغلاق" className="btn btn-plain -me-3"><CrossIcon /></button>
            </div>
            <label className="field-label">
              الاسم
              <input required autoFocus maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: كشف، بيتزا مارجريتا، اشتراك شهري" className="field" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">
                السعر بالجنيه
                <input required type="number" inputMode="decimal" min="0.01" step="any" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="field" />
              </label>
              <label className="field-label">
                القسم (اختياري)
                <input maxLength={100} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="field" />
              </label>
            </div>
            <label className="field-label">
              تفاصيل يقولها المساعد (اختياري)
              <textarea rows={3} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="field" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">
                المقاسات (لو فيه)
                <input value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} placeholder="M، L" className="field" />
              </label>
              <label className="field-label">
                الألوان (لو فيه)
                <input value={form.colors} onChange={(e) => setForm({ ...form, colors: e.target.value })} placeholder="أسود، أبيض" className="field" />
              </label>
            </div>
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" checked={form.inStock} onChange={(e) => setForm({ ...form, inStock: e.target.checked })} className="size-5" /> متاح دلوقتي
            </label>
            <button type="submit" disabled={saving} className="btn btn-pen btn-lg w-full">{saving ? 'بنحفظ...' : 'حفظ'}</button>
          </form>
        </dialog>
      )}
    </Page>
  );
}
