"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { isMerchantPage, MERCHANT_NAV } from "@/lib/merchantPages";
import { NAV_ICONS } from "@/components/AppNavigation";
import { SearchIcon } from "@/components/icons";

/** Ctrl+K page switcher, only inside the merchant app. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || !isMerchantPage(window.location.pathname)) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="انتقال سريع"
      overlayClassName="fixed inset-0 z-50 bg-ink/50"
      contentClassName="fixed inset-x-4 top-24 z-50 mx-auto max-w-lg overflow-hidden rounded-lg border border-line bg-paper"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <SearchIcon className="text-muted" />
        <Command.Input placeholder="عايز تروح فين؟" className="h-14 w-full bg-transparent text-base outline-none" />
      </div>
      <Command.List className="max-h-80 overflow-y-auto p-2">
        <Command.Empty className="p-4 text-muted">مفيش صفحة بالاسم ده.</Command.Empty>
        {MERCHANT_NAV.map(({ href, label }) => {
          const Icon = NAV_ICONS[href];
          return (
            <Command.Item
              key={href}
              onSelect={() => { setOpen(false); router.push(href); }}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-3 font-semibold data-[selected=true]:bg-pen-soft data-[selected=true]:text-pen"
            >
              <Icon /> {label}
            </Command.Item>
          );
        })}
      </Command.List>
    </Command.Dialog>
  );
}
