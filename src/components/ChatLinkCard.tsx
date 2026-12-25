'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon } from '@/components/icons';
import { chatLink } from '@/lib/chatLink';
import { toast } from '@/components/ui/Toast';

/** Shows the merchant's public chat link. Render only with a slug loaded on the client. */
export function ChatLinkCard({ slug }: { slug?: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!slug || typeof window === 'undefined') return null;
  const url = chatLink(window.location.origin, slug);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('error', 'معرفناش ننسخ، انسخ الرابط بإيدك');
    }
  };

  return (
    <section className="sheet flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <h2 className="font-sans text-lg font-bold">رابط الشات بتاعك</h2>
        <p className="text-[0.9375rem] text-muted">ابعته لعملائك أو حطه في البايو، ورسايلهم هتوصلك هنا.</p>
        <a href={url} target="_blank" rel="noreferrer" dir="ltr" className="mt-1 block truncate text-right font-semibold text-pen underline underline-offset-4">
          {url}
        </a>
      </div>
      <button onClick={copy} className="btn btn-pen shrink-0">
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied ? 'اتنسخ' : 'نسخ الرابط'}
      </button>
    </section>
  );
}
