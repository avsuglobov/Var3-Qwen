"use client";

import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ru } from "@/lib/i18n/ru";

/**
 * «Нет доступа» (этап 10, честность роли): страница прямого захода наблюдателя в раздел,
 * который его роли недоступен (/integrations, /settings). Короткий текст и ссылка «Обзор» —
 * без карточек, вкладок и каких-либо контролов: интерфейс не показывает функции, которые
 * сервер всё равно отклонит (guardApi 403 — серверное поведение не менялось).
 */
export function NoAccessView({ section, description }: { section: "integrations" | "settings"; description: string }) {
  return (
    <div className="min-w-0 space-y-6" data-testid="no-access">
      <PageHeader title={ru.noAccess.title} description={description} />
      <p className="max-w-[560px] text-sm text-muted-foreground">{ru.noAccess[section]}</p>
      <Link href="/overview" className="transition-ui inline-flex min-h-6 items-center py-0.5 text-[13px] text-primary hover:underline" data-testid="no-access-overview">
        {ru.noAccess.toOverview} →
      </Link>
    </div>
  );
}
