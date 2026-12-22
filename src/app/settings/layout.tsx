import type { Metadata } from "next";
import { PRIVATE_METADATA } from "@/lib/seo";

export const metadata: Metadata = PRIVATE_METADATA;

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
