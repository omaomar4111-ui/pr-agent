import localFont from "next/font/local";

/** Headings: the weight of a painted shop sign. */
export const lalezar = localFont({ src: "./lalezar-arabic-400-normal.woff2", variable: "--font-lalezar", display: "swap" });
export const lalezarLatin = localFont({ src: "./lalezar-latin-400-normal.woff2", variable: "--font-lalezar-la", display: "swap", preload: false });
/** Everything else. Arabic and Latin come as separate files. */
export const plexArabic = localFont({
  src: [
    { path: "./ibm-plex-sans-arabic-arabic-400-normal.woff2", weight: "400" },
    { path: "./ibm-plex-sans-arabic-arabic-600-normal.woff2", weight: "600" },
    { path: "./ibm-plex-sans-arabic-arabic-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-plex-ar",
  display: "swap",
});
export const plexLatin = localFont({
  src: [
    { path: "./ibm-plex-sans-arabic-latin-400-normal.woff2", weight: "400" },
    { path: "./ibm-plex-sans-arabic-latin-600-normal.woff2", weight: "600" },
    { path: "./ibm-plex-sans-arabic-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-plex-la",
  display: "swap",
  preload: false,
});
