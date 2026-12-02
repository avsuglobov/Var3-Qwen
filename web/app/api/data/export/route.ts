import { errorResponse } from "@/lib/server/store";
import { guardApi } from "@/lib/server/auth";
import { exportSnapshotWithPrefs } from "@/lib/server/prefs";

/** GET /api/data/export — снимок в формате прототипа (`version: 1` + коллекции + USER_PREFS) текстом JSON. */
export async function GET(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  try {
    const text = await exportSnapshotWithPrefs();
    return new Response(text, { headers: { "content-type": "application/json; charset=utf-8" } });
  } catch (e) {
    return errorResponse(e);
  }
}
