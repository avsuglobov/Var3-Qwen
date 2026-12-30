import type { Metadata } from "next";
import { WidgetChat } from "@/components/widget/widget-chat";
import { readWidgetBlock } from "@/lib/server/secrets";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { notFound } from "next/navigation";

/**
 * Публичная страница чат-виджета /widget/<token> (Волна 2, Шаг 5) — то, что открывается в
 * iframe embed-скрипта /widget.js на сайте клиента. Без входа и без оболочки приложения:
 * токен разрешается через реестр публичных маршрутов (token → workspaceId), блок читается
 * в контексте арендатора; неизвестный токен и выключенный виджет — честное сообщение.
 * Страница не индексируется (embed-адрес не должен попадать в поисковики).
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Чат",
  robots: { index: false, follow: false }
};

type Props = { params: Promise<{ token: string }> };

function widgetBody(token: string): { ok: true } | { ok: false; message: string } {
  const block = readWidgetBlock();
  if (!block || block.token !== token) {
    return { ok: false, message: "Виджет с таким токеном не найден — проверьте токен в сниппете встраивания или создайте виджет в «Интеграциях»." };
  }
  if (block.enabled === false) {
    return { ok: false, message: "Виджет выключен в настройках воркспейса — включите его в «Интеграциях»." };
  }
  return { ok: true };
}

export default async function WidgetPage({ params }: Props) {
  const { token } = await params;
  const identity = await publicRouteTenantIdentity("widget", token);
  if (!identity) notFound();
  const body = runWithWorkspace(identity.workspaceId, () => widgetBody(token), { userId: null, role: null, tenantId: identity.tenantId, actorType: identity.tenantId ? "public_widget_anonymous" : undefined });
  if (!body.ok) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-6">
        <div className="max-w-sm rounded-card border border-border bg-card p-4 text-sm text-muted-foreground" role="status">
          {body.message}
        </div>
      </main>
    );
  }
  return <WidgetChat token={token} />;
}
