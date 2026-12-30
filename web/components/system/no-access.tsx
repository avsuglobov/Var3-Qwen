"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import { ru } from "@/lib/i18n/ru";

/**
 * Ожидаемое состояние 403 для роли без доступа к разделу.
 * Это только presentation: серверный guard и авторизация остаются неизменными.
 */
export function NoAccessView({ section, description }: { section: "integrations" | "settings"; description: string }) {
  return (
    <EmptyState
      testId="no-access"
      variant="forbidden"
      title={ru.noAccess.title}
      hint={description}
      details={ru.noAccess[section]}
      action={
        <Button asChild variant="secondary" className="min-h-11 px-5">
          <Link href="/overview" data-testid="no-access-overview">
            {ru.noAccess.toOverview}
          </Link>
        </Button>
      }
    />
  );
}
