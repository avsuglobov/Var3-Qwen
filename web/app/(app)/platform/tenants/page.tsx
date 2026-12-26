import type { Metadata } from "next";
import { PendingTenantsView } from "@/components/platform/pending-tenants-view";

export const metadata: Metadata = { title: "Заявки организаций · Платформа" };

/**
 * Direct Platform Operator workspace. The API remains the authority:
 * ordinary authenticated users receive 403 from the strict server guard.
 */
export default function PlatformPendingTenantsPage() {
  return <PendingTenantsView />;
}
