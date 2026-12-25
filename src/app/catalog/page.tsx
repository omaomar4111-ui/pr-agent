'use client';

import { useCallback, useEffect, useState } from 'react';
import { BinIcon, PenIcon, PlusIcon } from '@/components/icons';
import { OfferEditor, type Offer } from '@/components/OfferEditor';
import { Page } from '@/components/Page';
import { toast } from '@/components/ui/Toast';
import { answersText, priceText } from '@/lib/catalog/details';

export default function CatalogPage() {
  const [products, setProducts] = useState<Offer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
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

  const add = <button onClick={() => setEditing('new')} className="btn btn-pen"><PlusIcon size={18} /> إضافة</button>;

  return (
    <Page title="المنتجات والخدمات" hint="المساعد بيرد من القايمة دي بس، ومش بيقول سعر مش مكتوب هنا." actions={products?.length ? add : undefined}>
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
                {(p.description || p.details.answers.length > 0) && <p className="line-clamp-2 text-[0.9375rem]">{p.description || answersText(p.details.answers)}</p>}
                <p className="text-sm text-muted">
                  {[p.category !== 'عام' && p.category, p.sizes.length > 0 && `المقاسات: ${p.sizes.join('، ')}`, p.colors.length > 0 && `الألوان: ${p.colors.join('، ')}`].filter(Boolean).join(' / ')}
                </p>
              </div>
              <p className="text-lg font-bold text-pen">{priceText(p.price, p.details.unit)}</p>
              <div className="-ms-3 flex gap-1 md:ms-0">
                {deleting === p.id ? (
                  <>
                    <button onClick={() => remove(p.id)} className="btn bg-stamp text-white">أيوه، امسحه</button>
                    <button onClick={() => setDeleting(null)} className="btn btn-plain">لأ</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setEditing(p)} className="btn btn-plain"><PenIcon size={18} /> تعديل</button>
                    <button onClick={() => setDeleting(p.id)} className="btn btn-stamp"><BinIcon size={18} /> مسح</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <OfferEditor offer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
      )}
    </Page>
  );
}
