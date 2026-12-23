export type MockPlatformOperatorGrant = {
  userId: string;
  status: "active" | "revoked";
};

/**
 * Test-only in-memory authority source. This helper is under web/tests and is
 * never imported by application runtime code. Tests must inject/mock this
 * reader explicitly; there is deliberately no environment flag or seed path
 * that can grant production authority.
 */
export function createMockPlatformOperatorGrantReader(
  grants: readonly MockPlatformOperatorGrant[]
): (userId: string) => Promise<boolean> {
  const snapshot = new Map(grants.map((grant) => [grant.userId, grant.status]));
  return async (userId: string) => snapshot.get(userId) === "active";
}
