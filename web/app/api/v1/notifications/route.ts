import { withV1 } from "@/lib/server/api-keys";
import { getServerStore } from "@/lib/server/store";

/**
 * Открытый API v1 (этап 28): уведомления колокольчика, только чтение (viewer+).
 * Внешняя система может забрать «что нового» без доступа к колокольчику в UI.
 */

export const GET = withV1("/api/v1/notifications", ["admin", "manager", "viewer"], async () => {
  const notifications = await getServerStore().api.notifications.list();
  return Response.json({ items: notifications });
});
