import { errorResponse, getServerStore } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";

/** POST /api/data/demo — демо-режим (этап 31): явная загрузка демонстрационных данных (флаг demoMode в профиле). */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    await getServerStore().api.data.loadDemo();
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
