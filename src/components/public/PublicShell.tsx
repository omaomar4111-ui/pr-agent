import Link from "next/link";
import type { ReactNode } from "react";

const NAV = [
  { href: "/pricing", label: "الأسعار" },
  { href: "/about", label: "عن PR Agent" },
  { href: "/contact", label: "تواصل معنا" },
];

export function Wordmark() {
  return (
    <Link href="/" className="text-lg font-semibold tracking-tight text-pub-ink" aria-label="PR Agent، الصفحة الرئيسية">
      PR Agent
    </Link>
  );
}

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-pub bg-pub-accent px-5 text-sm font-semibold text-pub-on-accent transition-colors hover:bg-pub-accent-hover disabled:opacity-60";
export const btnQuiet =
  "inline-flex min-h-11 items-center justify-center rounded-pub border border-pub-line px-5 text-sm font-semibold text-pub-ink transition-colors hover:bg-pub-surface";
export const inputCls =
  "w-full min-h-11 rounded-pub border border-pub-line bg-pub-surface px-4 py-2.5 text-base text-pub-ink placeholder:text-[#8a8d93] focus:border-pub-accent focus:outline-none";

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div dir="rtl" className="pub flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:right-4 focus:top-4 focus:rounded-pub focus:bg-pub-surface focus:px-3 focus:py-2">
        تخطّي للمحتوى
      </a>
      <header className="border-b border-pub-line">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-5">
          <Wordmark />
          <nav aria-label="القائمة الرئيسية" className="flex items-center gap-1 text-sm">
            {NAV.map((n, i) => (
              <Link
                key={n.href}
                href={n.href}
                className={`min-h-11 items-center rounded-pub px-3 text-pub-muted hover:text-pub-ink ${i === 0 ? "flex" : "hidden sm:flex"}`}
              >
                {n.label}
              </Link>
            ))}
            <Link href="/login" className="flex min-h-11 items-center rounded-pub px-3 font-semibold text-pub-ink">
              دخول
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-pub-line">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8 text-sm text-pub-muted sm:flex-row sm:items-center sm:justify-between">
          <span>PR Agent ©&nbsp;2026</span>
          <nav aria-label="روابط التذييل" className="flex flex-wrap gap-x-6 gap-y-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-pub-ink">{n.label}</Link>
            ))}
            <Link href="/login" className="hover:text-pub-ink">دخول</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
