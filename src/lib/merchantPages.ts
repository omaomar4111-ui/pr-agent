/** Pages of a merchant who finished setup: they show the app navigation. */
export const isMerchantPage = (pathname: string): boolean => /^\/(dashboard|inbox|catalog|channels|settings|admin)(\/|$)/.test(pathname);

/** The app's pages, named the same way in the top bar, the phone bar and quick search. */
export const MERCHANT_NAV = [
  { href: "/dashboard", label: "الرئيسية" },
  { href: "/inbox", label: "المحادثات" },
  { href: "/catalog", label: "المنتجات" },
  { href: "/channels", label: "الرابط" },
  { href: "/settings", label: "الإعدادات" },
] as const;
