import type { Metadata } from "next";
import LoginClient from "@/components/pages/LoginClient";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "تسجيل الدخول",
  description: "ادخل على لوحة تحكم PR Agent بكود بيوصلك على الإيميل، من غير كلمة سر.",
  path: "/login",
});

export default function LoginPage() {
  return <LoginClient />;
}
