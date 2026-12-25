import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter, Tajawal } from "next/font/google";
import "./globals.css";
import { getSiteUrl } from "@/lib/seo";
import { PwaInstallPrompt } from "@/components/PwaInstallPrompt";
import { AppNavigation } from "@/components/AppNavigation";
import { MobileBottomBar } from "@/components/MobileBottomBar";
import { ToastContainer } from "@/components/ui/Toast";
import { CommandPalette } from "@/components/CommandPalette";
import { DeviceTelemetryTracker } from "@/components/DeviceTelemetryTracker";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["300", "400", "500", "700", "800"],
  variable: "--font-tajawal",
});

export const metadata: Metadata = {
  title: {
    default: "PR Agent",
    template: "%s | PR Agent",
  },
  description:
    "مساعد آلي بيرد على عملاء محلك بالعامية المصرية من رابط شات واحد، بأسعارك انت، ويحوّل المحادثة ليك وقت اللزوم.",
  applicationName: "PR Agent",
  authors: [{ name: "PR Agent Team" }],
  creator: "PR Agent",
  publisher: "PR Agent",
  metadataBase: new URL(getSiteUrl()),
  openGraph: {
    title: "PR Agent | مساعد بيرد على عملائك",
    description:
    "مساعد آلي بيرد على عملاء محلك بالعامية المصرية من رابط شات واحد، بأسعارك انت، ويحوّل المحادثة ليك وقت اللزوم.",
    url: "/",
    siteName: "PR Agent",
    locale: "ar_EG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PR Agent | مساعد بيرد على عملائك",
    description:
    "مساعد آلي بيرد على عملاء محلك بالعامية المصرية من رابط شات واحد، بأسعارك انت، ويحوّل المحادثة ليك وقت اللزوم.",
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
    <html lang="ar" dir="rtl" className={`${inter.variable} ${tajawal.variable} dark`}>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="bg-[#0B0F17] text-white font-sans antialiased min-h-screen pb-16 md:pb-0">
        {/* usePathname suspends on routes with runtime params (/c/[slug]). */}
        <Suspense fallback={null}>
          <AppNavigation />
        </Suspense>
        {children}
        <Suspense fallback={null}>
          <MobileBottomBar />
        </Suspense>
        <DeviceTelemetryTracker />
        <PwaInstallPrompt />
        <ToastContainer />
        <CommandPalette />
      </body>
    </html>
  );
}
