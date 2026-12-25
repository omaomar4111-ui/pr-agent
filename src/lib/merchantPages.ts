/** Pages of a merchant who finished setup: they show the app navigation. */
export const isMerchantPage = (pathname: string): boolean => /^\/(dashboard|inbox|catalog|channels|settings|admin)(\/|$)/.test(pathname);
