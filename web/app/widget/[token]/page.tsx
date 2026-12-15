import type { Metadata } from "next";
import { WidgetChat } from "@/components/widget/widget-chat";
import { readWidgetBlock } from "@/lib/server/secrets";
import { publicRouteWorkspace } from "@/lib/server/workspaces";
import { DEFAULT_WORKSPACE_ID, runWithWorkspace } from "@/lib/server/workspaces/context";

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
  const workspaceId = await publicRouteWorkspace("widget", token);
  const body = workspaceId && workspaceId !== DEFAULT_WORKSPACE_ID ? runWithWorkspace(workspaceId, () => widgetBody(token)) : widgetBody(token);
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
