export type DataScope = "own" | "team" | "org";
export interface PermissionGrant {
  permission: string;
  scope: DataScope;
  teamId?: string | null;
}
export interface PermissionSubject {
  userId: string;
  recordOwnerId?: string | null;
  subjectTeamIds: readonly string[];
  recordTeamId?: string | null;
}

/** RBAC grants the atomic action; ABAC constrains which records the action can touch. No role inheritance. */
export function evaluatePermission(input: {
  permission: string;
  grants: readonly PermissionGrant[];
  subject: PermissionSubject;
}): boolean {
  if (!/^[a-z][a-z0-9_.-]{1,119}$/.test(input.permission)) return false;
  return input.grants.some((grant) => {
    if (grant.permission !== input.permission) return false;
    if (grant.scope === "org") return true;
    if (grant.scope === "own") return input.subject.recordOwnerId === input.subject.userId;
    if (grant.scope === "team") {
      return Boolean(grant.teamId && input.subject.recordTeamId === grant.teamId &&
        input.subject.subjectTeamIds.includes(grant.teamId));
    }
    return false;
  });
}

/** Role names are labels only. Permission grants must be explicitly assigned; no implicit preset powers. */
export function permissionsForRole(
  roleCode: string,
  rolePermissions: Readonly<Record<string, readonly string[]>>
): readonly string[] {
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(roleCode)) return [];
  return rolePermissions[roleCode] ?? [];
}
