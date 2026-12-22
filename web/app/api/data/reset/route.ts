import { errorResponse, getServerStore } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";

/** POST /api/data/reset — полная очистка данных (этап 31): чистый старт с пустыми разделами. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    await getServerStore().api.data.reset();
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
