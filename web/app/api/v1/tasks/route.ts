import { ApiError } from "@/lib/api/types";
import { withV1 } from "@/lib/server/api-keys";
import { readJsonBody, getServerStore } from "@/lib/server/store";

/**
 * Открытый API v1 (этап 28): задачи. GET — список (viewer+), POST — создание (manager+).
 * Те же гарантии, что у /api/v1/leads: ключ → роль владельца, лимит, аудит; события шины
 * из внешних вызовов не публикуются (task.due приходит только от внутреннего планировщика).
 */

export const GET = withV1("/api/v1/tasks", ["admin", "manager", "viewer"], async () => {
  const tasks = await getServerStore().api.tasks.list();
  return Response.json({ items: tasks });
});

export const POST = withV1("/api/v1/tasks", ["admin", "manager"], async (_ctx, req) => {
  const body = (await readJsonBody(req)) as Record<string, unknown>;
  const store = getServerStore();
  const tasks = await store.api.tasks.list();
  let max = 0;
  for (const task of tasks) {
    const m = /^TK-(\d+)$/.exec(task.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) throw new ApiError("validation", "Укажите title задачи");
  const created = await store.api.tasks.create({
    id: `TK-${max + 1}`,
    title: title.slice(0, 1000),
    done: false,
    priority: body.priority === "high" || body.priority === "low" ? body.priority : "med",
    due: typeof body.due === "string" && body.due ? body.due : null,
    assignee: typeof body.assignee === "string" && body.assignee ? body.assignee : null,
    tag: "api"
  });
  return Response.json(created, { status: 201 });
});
