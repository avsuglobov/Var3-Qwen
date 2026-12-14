type Ctx = { params: Promise<{ workspaceId: string }> };

/**
 * Legacy-вход вебхука Avito (этап 2, §5 задания): POST /api/webhooks/avito/<workspaceId>
 * БОЛЬШЕ не обрабатывает payload — единственной защитой этого URL был workspaceId в пути,
 * который не является секретом (виден в UI, логах и подписке). Обработка перенесена в
 * защищённый маршрут POST /api/webhooks/avito/<workspaceId>/<token> (токен — обязательный
 * сегмент URL, timing-safe сверка). Маршрут оставлен на переходный период: действующие
 * интеграции получают честную 404 с подсказкой переподписать вебхук (однократное нажатие
 * «Проверить подключение и подписать вебхук» в карточке «Авито»), а не молчаливый обрыв.
 * Инструкция по переподписке — DEPLOY.md §5 (действующие интеграции Avito).
 */
export async function POST(_req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return Response.json({ ok: false, error: "Некорректный workspace в адресе вебхука" }, { status: 404 });
  }
  return Response.json(
    { ok: false, error: "Схема вебхука Avito обновлена — требуется однократно переподписать вебхук: откройте «Интеграции → Авито» и нажмите «Проверить подключение и подписать вебхук» (новый URL содержит токен)" },
    { status: 404 }
  );
}
