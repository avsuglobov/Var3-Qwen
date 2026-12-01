import { ApiError } from "@/lib/api/types";
import { CHANNEL_IDS } from "@/lib/schemas";
import { withV1 } from "@/lib/server/api-keys";
import { readJsonBody, getServerStore } from "@/lib/server/store";

/**
 * Открытый API v1 (этап 28): лида. GET — список (viewer+), POST — создание (manager+).
 * Аутентификация X-API-Key / Bearer (guardV1: ключ → роль владельца), лимит 60 запросов/мин,
 * каждый вызов — в аудит. Формат ответа — массив записей / созданная запись (как REST /api/*,
 * но без колокольчика-событий: внешние системы не должны триггерить шину уведомлений).
 */

export const GET = withV1("/api/v1/leads", ["admin", "manager", "viewer"], async () => {
  const leads = await getServerStore().api.leads.list();
  return Response.json({ items: leads });
});

export const POST = withV1("/api/v1/leads", ["admin", "manager"], async (_ctx, req) => {
  const body = (await readJsonBody(req)) as Record<string, unknown>;
  const store = getServerStore();
  const leads = await store.api.leads.list();
  let max = 0;
  for (const lead of leads) {
    const m = /^LD-(\d+)$/.exec(lead.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw new ApiError("validation", "Укажите name лида");
  const created = await store.api.leads.create({
    id: `LD-${String(max + 1).padStart(4, "0")}`,
    name: name.slice(0, 300),
    // Канал из запроса, если валидный channelId; иначе "site"
    channel: (typeof body.channel === "string" && (CHANNEL_IDS as readonly string[]).includes(body.channel) ? body.channel : "site") as (typeof CHANNEL_IDS)[number],
    stageId: "new",
    funnelId: "fn-sales",
    agentId: "ag-sales",
    value: typeof body.value === "number" ? body.value : null,
    lastActivity: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
    note: typeof body.note === "string" ? body.note.slice(0, 1900) : `Создан через открытый API (этап 28)`,
    email: typeof body.email === "string" && body.email ? body.email : undefined,
    events: [{ t: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), actor: "ai", text: "Создан через открытый API v1" }]
  });
  return Response.json(created, { status: 201 });
});
