import Link from "next/link";
import { Logo } from "@/components/Logo";

/** Header and footer shared by every public page. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-3" aria-label="الموقع">
            <Link href="/pricing" className="btn btn-plain">الأسعار</Link>
            <Link href="/login" className="btn btn-line">دخول</Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-5 py-6 text-[0.9375rem] text-muted">
          <span>© 2026 PR Agent</span>
          <nav className="flex flex-wrap gap-x-6" aria-label="روابط">
            {[["/pricing", "الأسعار"], ["/help", "المساعدة"], ["/about", "عن PR Agent"], ["/contact", "كلمنا"]].map(([href, label]) => (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center hover:text-pen">{label}</Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** Question list ruled like a ledger, used on the landing and pricing pages. */
export function Questions({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="border-t-2 border-ink">
      {items.map((f) => (
        <details key={f.q} className="group border-b border-line">
          <summary className="flex min-h-14 list-none items-center justify-between gap-4 py-3 text-lg font-semibold hover:text-pen [&::-webkit-details-marker]:hidden">
            {f.q}
            <span className="relative size-4 shrink-0 before:absolute before:inset-x-0 before:top-[7px] before:h-0.5 before:bg-current after:absolute after:inset-y-0 after:right-[7px] after:w-0.5 after:bg-current group-open:after:hidden" />
          </summary>
          <p className="max-w-2xl pb-5 text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
