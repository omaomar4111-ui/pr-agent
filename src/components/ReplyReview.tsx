'use client';

import { useState } from 'react';
import { toast } from '@/components/ui/Toast';

export interface Review { message_id: string; verdict: 'good' | 'bad'; correction: string }

/** Quality check under one of the assistant's replies. A correction teaches it. */
export function ReplyReview({ messageId, review, onSaved }: { messageId: string; review?: Review; onSaved: (r: Review) => void }) {
  const [editing, setEditing] = useState(false);
  const [correction, setCorrection] = useState(review?.correction ?? '');
  const [busy, setBusy] = useState(false);

  const save = async (verdict: Review['verdict'], text = '') => {
    setBusy(true);
    try {
      const r = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId, verdict, correction: text }) });
      if (!r.ok) throw new Error('save_failed');
      onSaved({ message_id: messageId, verdict, correction: text });
      setEditing(false);
      if (text) toast('success', 'اتحفظ، والمساعد هيمشي عليه من الرد الجاي');
    } catch {
      toast('error', 'معرفناش نحفظ التقييم، جرب تاني');
    } finally {
      setBusy(false);
    }
  };

  if (editing)
    return (
      <form onSubmit={(e) => { e.preventDefault(); void save('bad', correction.trim()); }} className="mt-2 w-full max-w-md space-y-2">
        <label className="field-label">
          كان المفروض يقول إيه؟
          <textarea autoFocus rows={3} maxLength={1000} value={correction} onChange={(e) => setCorrection(e.target.value)} className="field" />
        </label>
        <div className="flex gap-1">
          <button type="submit" disabled={busy || !correction.trim()} className="btn btn-pen">علّم المساعد</button>
          <button type="button" disabled={busy} onClick={() => void save('bad')} className="btn btn-plain">غلط بس، من غير تصحيح</button>
          <button type="button" onClick={() => setEditing(false)} className="btn btn-plain">إلغاء</button>
        </div>
      </form>
    );
  return (
    <span className="flex items-center" role="group" aria-label="تقييم الرد">
      <button disabled={busy} aria-pressed={review?.verdict === 'good'} onClick={() => void save('good')} className={`min-h-11 px-2 text-sm font-semibold ${review?.verdict === 'good' ? 'text-pen underline underline-offset-4' : 'text-muted hover:text-pen'}`}>رد مظبوط</button>
      <button disabled={busy} aria-pressed={review?.verdict === 'bad'} onClick={() => setEditing(true)} className={`min-h-11 px-2 text-sm font-semibold ${review?.verdict === 'bad' ? 'text-stamp underline underline-offset-4' : 'text-muted hover:text-stamp'}`}>{review?.correction ? 'اتصحح' : 'محتاج تصليح'}</button>
    </span>
  );
}
