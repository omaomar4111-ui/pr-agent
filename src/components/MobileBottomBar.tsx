"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isMerchantPage, MERCHANT_NAV } from "@/lib/merchantPages";
import { NAV_ICONS } from "@/components/AppNavigation";

export function MobileBottomBar() {
  const pathname = usePathname();
  if (!isMerchantPage(pathname)) return null;

  return (
    <>
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden" aria-hidden="true" />
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="الصفحات">
        <ul className="grid h-16 grid-cols-5">
          {MERCHANT_NAV.map(({ href, label }) => {
            const Icon = NAV_ICONS[href];
            const active = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-full flex-col items-center justify-center gap-0.5 border-t-[3px] text-xs font-semibold ${
                    active ? "border-pen text-pen" : "border-transparent text-muted"
                  }`}
                >
                  <Icon size={22} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
