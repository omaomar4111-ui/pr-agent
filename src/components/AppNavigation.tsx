"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isMerchantPage, MERCHANT_NAV } from "@/lib/merchantPages";
import { Logo } from "@/components/Logo";
import { ChatIcon, DialIcon, LinkIcon, PadIcon, TagIcon } from "@/components/icons";

export const NAV_ICONS = { "/dashboard": PadIcon, "/inbox": ChatIcon, "/catalog": TagIcon, "/channels": LinkIcon, "/settings": DialIcon };

export function AppNavigation() {
  const pathname = usePathname();
  if (!isMerchantPage(pathname)) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-8 px-4 md:h-16">
        <Logo href="/dashboard" />
        <nav className="hidden h-full items-stretch gap-1 md:flex" aria-label="الصفحات">
          {MERCHANT_NAV.map(({ href, label }) => {
            const Icon = NAV_ICONS[href];
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 border-b-[3px] px-3 pt-[3px] text-[0.9375rem] font-semibold transition-colors ${
                  active ? "border-pen text-pen" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <Icon size={18} />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
