/**
 * Общие константы интерфейса (блок 3.3). Роли пользователей раньше были захардкожены
 * строками в клиентских компонентах — теперь отображаемые названия берутся отсюда
 * (id ролей — значения API, они не меняются; меняются только подписи в UI).
 */

export interface UserRoleOption {
  /** Ролевой id — значение API (не менять: сервер, e2e, хранилище). */
  id: "admin" | "manager" | "viewer";
  /** Отображаемое название роли в интерфейсе. */
  label: string;
}

/** Роли пользователей приложения: id + русские названия для бейджей, селектов и подписей. */
export const USER_ROLES: readonly UserRoleOption[] = [
  { id: "admin", label: "Администратор" },
  { id: "manager", label: "Менеджер" },
  { id: "viewer", label: "Наблюдатель" }
] as const;

export type UserRole = UserRoleOption["id"];

/** Русское название роли по id; неизвестное значение возвращается как есть (честно, без «???»). */
export function userRoleLabel(role: string): string {
  return USER_ROLES.find((r) => r.id === role)?.label ?? role;
}
