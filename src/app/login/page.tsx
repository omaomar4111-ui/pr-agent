import type { Metadata } from "next";
import LoginClient from "@/components/pages/LoginClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تسجيل الدخول",
  description: "سجّل دخولك إلى لوحة تحكم PR Agent بالبريد الإلكتروني وكود التحقق لإدارة محادثات وطلبات متجرك.",
  path: "/login",
});

export default function LoginPage() {
  return <LoginClient />;
}
