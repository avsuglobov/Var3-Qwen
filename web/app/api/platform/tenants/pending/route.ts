import { sessionContextOf, guardStrictPlatformOperatorApi } from "@/lib/server/auth";
import { listRuntimePendingTenants } from "@/lib/server/tenant-context-store";

export async function GET(req: Request): Promise<Response> {
  const denied = await guardStrictPlatformOperatorApi(req);
  if (denied) return denied;

  const actor = sessionContextOf(req);
  if (!actor || actor.user.id === "pending-pin") {
    return Response.json({ code: "authentication_required" }, { status: 401 });
  }

  const url = new URL(req.url);
  const rawLimit = url.searchParams.get("limit");
  const limit = rawLimit === null ? 20 : Number(rawLimit);
  const query = url.searchParams.get("q");
  const after = url.searchParams.get("after");

  if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
      (query !== null && query.length > 100) ||
      (after !== null && after.length > 512)) {
    return Response.json({ code: "validation", message: "Некорректные параметры очереди Tenant" }, { status: 400 });
  }

  try {
    const page = await listRuntimePendingTenants({ limit, after, query });
    return Response.json(page);
  } catch (error) {
    if (error instanceof Error && error.message === "Invalid pending Tenant cursor") {
      return Response.json({ code: "validation", message: "Некорректный курсор очереди Tenant" }, { status: 400 });
    }
    console.error("[platform/tenants/pending] list failed", error);
    return Response.json({ code: "unavailable", message: "Очередь Tenant временно недоступна" }, { status: 503 });
  }
}
