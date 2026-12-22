import type { Metadata, Viewport } from "next";
import { Cairo, Inter, Tajawal } from "next/font/google";
import "./globals.css";
import { getSiteUrl } from "@/lib/seo";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import { AppNavigation } from "@/components/AppNavigation";
import { MobileBottomBar } from "@/components/MobileBottomBar";
import { ToastContainer } from "@/components/ui/Toast";
import { CommandPalette } from "@/components/CommandPalette";
import { DeviceTelemetryTracker } from "@/components/DeviceTelemetryTracker";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600"],
  variable: "--font-cairo",
  display: "swap",
});
const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["300", "400", "500", "700", "800"],
  variable: "--font-tajawal",
});

export const metadata: Metadata = {
  title: {
    default: "PR Agent | مساعد واتساب للمتاجر",
    template: "%s | PR Agent",
  },
  description:
    "PR Agent بيرد على عملاء واتساب بالعامية المصرية من كتالوج منتجاتك، بيسجّل الأوردرات، وبيحوّل لك أي حاجة محتاجة إنسان.",
  applicationName: "PR Agent",
  keywords: [
    "PR Agent",
    "رد تلقائي واتساب",
    "بوت واتساب للمتاجر",
    "خدمة عملاء واتساب",
    "تسجيل أوردرات واتساب",
    "فحص إيصالات إنستاباي",
  ],
  authors: [{ name: "PR Agent Team" }],
  creator: "PR Agent",
  publisher: "PR Agent",
  metadataBase: new URL(getSiteUrl()),
  openGraph: {
    title: "PR Agent | مساعد واتساب للمتاجر",
    description: "بيرد على عملاء واتساب وبيسجّل الأوردرات، وبيحوّل لك أي حاجة محتاجة إنسان.",
    url: "/",
    siteName: "PR Agent",
    locale: "ar_EG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PR Agent | مساعد واتساب للمتاجر",
    description: "بيرد على عملاء واتساب وبيسجّل الأوردرات، وبيحوّل لك أي حاجة محتاجة إنسان.",
  },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PR Agent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0F17",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className={`${inter.variable} ${tajawal.variable} ${cairo.variable} dark`}>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="bg-[#0B0F17] text-white font-sans antialiased min-h-screen pb-16 md:pb-0">
        <AppNavigation />
        {children}
        <MobileBottomBar />
        <DeviceTelemetryTracker />
        <PwaInstallPrompt />
        <ToastContainer />
        <CommandPalette />
      </body>
    </html>
  );
}
