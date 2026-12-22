import { errorResponse } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";
import { importSnapshotWithPrefs } from "@/lib/server/prefs";

/** POST /api/data/import — снимок текстом в теле запроса; валидные коллекции заменяются, битые отбрасываются; USER_PREFS заменяет настройки. */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const text = await req.text();
    return Response.json((await importSnapshotWithPrefs(text)).result);
  } catch (e) {
    return errorResponse(e);
  }
}
