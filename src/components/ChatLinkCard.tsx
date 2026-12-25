'use client';

import { useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from '@/components/icons';
import { chatLink } from '@/lib/chatLink';
import { copyText } from '@/lib/copyText';

/** The merchant's public chat link. Render only with a slug loaded on the client. */
export function ChatLinkCard({ slug, shopName }: { slug?: string | null; shopName?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const field = useRef<HTMLInputElement>(null);
  if (!slug || typeof window === 'undefined') return null;
  const url = chatLink(window.location.origin, slug);

  const copy = async () => {
    if (await copyText(url)) {
      setState('copied');
      setTimeout(() => setState('idle'), 2500);
    } else {
      setState('manual');
      field.current?.focus();
      field.current?.select();
    }
  };
  const message = `كلمنا هنا وهنرد عليك على طول: ${url}`;
  const share = () => navigator.share({ title: shopName ?? 'الشات', text: 'كلمنا هنا وهنرد عليك على طول', url }).catch(() => {});

  return (
    <section className="sheet space-y-4 p-5">
      <div>
        <h2 className="font-sans text-lg font-bold">رابط الشات بتاعك</h2>
        <p className="text-[0.9375rem] text-muted">ابعته لعملائك أو حطه في البايو، ورسايلهم هتوصلك هنا.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input ref={field} readOnly dir="ltr" value={url} aria-label="رابط الشات" onFocus={(e) => e.target.select()} className="field min-w-0 flex-1 font-semibold text-pen" />
        <button onClick={copy} className="btn btn-pen shrink-0">
          {state === 'copied' ? <CheckIcon /> : <CopyIcon />}
          {state === 'copied' ? 'اتنسخ' : 'نسخ الرابط'}
        </button>
      </div>
      {state === 'manual' && <p role="status" className="note">الرابط متعلّم قدامك. اضغط عليه مطوّل واختار «نسخ».</p>}
      <div className="-ms-3 flex flex-wrap">
        <a href={url} target="_blank" rel="noreferrer" className="btn btn-plain">جرّب الشات</a>
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="btn btn-plain">ابعته على واتساب</a>
        {'share' in navigator && <button onClick={share} className="btn btn-plain">مشاركة</button>}
      </div>
    </section>
  );
}
