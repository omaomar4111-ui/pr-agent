'use client';

import { useCallback, useEffect, useState } from 'react';
import { Package, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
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
const field = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-base md:text-sm text-white focus:outline-none focus:border-purple-500';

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

  return (
    <div className="min-h-screen bg-[#07040D] text-white p-6 md:p-10 font-sans pb-24" dir="rtl">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold">المنتجات والخدمات</h1>
            <p className="text-sm text-slate-400 mt-1">المساعد بيرد على عملائك من القايمة دي بس، ومش بيقول سعر مش مكتوب هنا.</p>
          </div>
          <button onClick={() => setForm(EMPTY)} className="flex items-center gap-2 px-4 min-h-11 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-semibold transition">
            <Plus size={16} /> إضافة
          </button>
        </div>

        {failed ? (
          <div className="p-8 text-center rounded-2xl border border-red-500/20 space-y-3">
            <p className="text-sm text-red-300">مقدرناش نحمّل القايمة.</p>
            <button onClick={load} className="px-4 min-h-11 rounded-xl bg-white/5 text-sm">جرب تاني</button>
          </div>
        ) : !products ? (
          <div className="py-12 text-center text-sm text-slate-400">
            <RefreshCw size={22} className="animate-spin mx-auto mb-2" /> بنحمّل...
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-dashed border-white/10">
            <Package size={36} className="text-slate-600 mx-auto mb-3" />
            <h2 className="text-base font-bold text-slate-300">لسه مفيش حاجة هنا</h2>
            <p className="text-sm text-slate-400 mt-1">ضيف أول منتج أو خدمة بسعرها، عشان المساعد يعرف يرد على الأسعار.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map((p) => (
              <article key={p.id} className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-sm font-bold break-words min-w-0">{p.name}</h2>
                  <span className="text-sm font-bold text-emerald-400 shrink-0">{p.price.toLocaleString('en-US')} ج.م</span>
                </div>
                <p className="text-xs text-slate-400">{p.category} · {p.inStock ? 'متاح' : 'غير متاح'}</p>
                {p.description && <p className="text-xs text-slate-300 line-clamp-3">{p.description}</p>}
                {p.sizes.length > 0 && <p className="text-xs text-slate-400">المقاسات: {p.sizes.join('، ')}</p>}
                {p.colors.length > 0 && <p className="text-xs text-slate-400">الألوان: {p.colors.join('، ')}</p>}
                <div className="mt-auto pt-3 border-t border-white/5 flex gap-2 text-xs">
                  {deleting === p.id ? (
                    <>
                      <button onClick={() => remove(p.id)} className="flex-1 min-h-11 rounded-xl bg-red-600 font-semibold">أيوه، امسحه</button>
                      <button onClick={() => setDeleting(null)} className="flex-1 min-h-11 rounded-xl bg-white/5">لأ</button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => edit(p)} className="flex-1 min-h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center gap-1.5"><Pencil size={14} /> تعديل</button>
                      <button onClick={() => setDeleting(p.id)} className="flex-1 min-h-11 rounded-xl bg-white/5 hover:bg-white/10 text-red-300 flex items-center justify-center gap-1.5"><Trash2 size={14} /> مسح</button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="بيانات المنتج">
          <form onSubmit={save} className="bg-[#110B22] border border-white/10 rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[92dvh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{form.id ? 'تعديل' : 'إضافة منتج أو خدمة'}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="إغلاق" className="min-h-11 min-w-11 flex items-center justify-center text-slate-400"><X size={18} /></button>
            </div>
            <label className="block text-xs text-slate-300 space-y-1">
              <span>الاسم</span>
              <input required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: كشف، بيتزا مارجريتا، اشتراك شهري" className={field} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-slate-300 space-y-1">
                <span>السعر (ج.م)</span>
                <input required type="number" inputMode="decimal" min="0.01" step="any" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={field} />
              </label>
              <label className="block text-xs text-slate-300 space-y-1">
                <span>القسم (اختياري)</span>
                <input maxLength={100} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field} />
              </label>
            </div>
            <label className="block text-xs text-slate-300 space-y-1">
              <span>تفاصيل يقولها المساعد (اختياري)</span>
              <textarea rows={3} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={field} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-slate-300 space-y-1">
                <span>المقاسات (لو فيه)</span>
                <input value={form.sizes} onChange={(e) => setForm({ ...form, sizes: e.target.value })} placeholder="M، L" className={field} />
              </label>
              <label className="block text-xs text-slate-300 space-y-1">
                <span>الألوان (لو فيه)</span>
                <input value={form.colors} onChange={(e) => setForm({ ...form, colors: e.target.value })} placeholder="أسود، أبيض" className={field} />
              </label>
            </div>
            <label className="flex items-center gap-3 min-h-11 text-sm">
              <input type="checkbox" checked={form.inStock} onChange={(e) => setForm({ ...form, inStock: e.target.checked })} className="w-5 h-5 accent-purple-600" /> متاح دلوقتي
            </label>
            <button type="submit" disabled={saving} className="w-full min-h-12 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-bold disabled:opacity-50">
              {saving ? 'بنحفظ...' : 'حفظ'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
