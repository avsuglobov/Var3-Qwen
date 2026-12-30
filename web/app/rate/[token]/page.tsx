import type { Metadata } from "next";
import { RateForm } from "@/components/widget/rate-form";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { notFound } from "next/navigation";

/**
 * Публичная страница оценки качества /rate/<token> (Волна 3, Шаг 9) — короткая ссылка,
 * которую клиент получает после закрытия диалога: inline-кнопки 👍/👎 в Telegram ведут
 * сюда (с ?score=5 / ?score=1), мессенджеры — текстовой ссылкой, веб-виджет ставит оценку
 * прямо в чате (но ссылка тоже работает). Без входа: токен разрешается через реестр
 * публичных маршрутов (kind "rate"), данные читаются в контексте арендатора. Не индексируется.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Оценка качества",
  robots: { index: false, follow: false }
};

export default async function RatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const identity = await publicRouteTenantIdentity("rate", token);
  if (!identity) notFound();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <RateForm token={token} />
    </main>
  );
}
