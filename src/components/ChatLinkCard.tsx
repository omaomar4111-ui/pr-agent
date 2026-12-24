'use client';

import { useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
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
    <div className="rounded-2xl bg-purple-950/20 border border-purple-500/30 p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-bold flex items-center gap-2 text-slate-100">
          <Link2 size={15} className="text-purple-400" /> رابط الشات بتاعك
        </h2>
        <p className="text-xs text-slate-400">ابعته لعملائك أو حطه في البايو، ورسايلهم هتوصلك في صندوق المحادثات.</p>
        <a href={url} target="_blank" rel="noreferrer" dir="ltr" className="block truncate text-xs font-mono text-purple-300 hover:underline">
          {url}
        </a>
      </div>
      <button
        onClick={copy}
        className="shrink-0 flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white transition"
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? 'اتنسخ' : 'نسخ الرابط'}
      </button>
    </div>
  );
}
