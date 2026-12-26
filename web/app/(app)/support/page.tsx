import type { Metadata } from "next";
import { SupportView } from "@/components/support/support-view";

export const metadata: Metadata = { title: "Поддержка" };

/** Tenant-scoped Support consumer; the CORE API remains authoritative for access and visibility. */
export default function SupportPage() {
  return <SupportView />;
}
