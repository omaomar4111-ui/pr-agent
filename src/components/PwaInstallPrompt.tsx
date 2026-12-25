"use client";

import { useEffect, useState } from "react";
import { CrossIcon } from "@/components/icons";
import { isMerchantPage } from "@/lib/merchantPages";

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<(Event & { prompt: () => void; userChoice: Promise<{ outcome: string }> }) | null>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Only merchants who are already using the app: not visitors, and not a store's customers.
    if (!isMerchantPage(window.location.pathname)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as NonNullable<typeof deferredPrompt>);
      setShow(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setShow(false);
    setDeferredPrompt(null);
  };

  if (!show) return null;

  return (
    <div className="sheet fixed inset-x-4 bottom-20 z-30 flex items-center gap-2 p-3 md:inset-x-auto md:bottom-6 md:left-6">
      <p className="flex-1 text-[0.9375rem] font-semibold">حط PR Agent على شاشة موبايلك</p>
      <button onClick={handleInstall} className="btn btn-pen">تثبيت</button>
      <button onClick={() => setShow(false)} className="btn btn-plain" aria-label="إغلاق"><CrossIcon /></button>
    </div>
  );
}
