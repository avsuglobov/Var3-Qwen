export interface RouteIntegrationGates {
  approvedTenantWorkspaceMapping: boolean;
  approvedIdentityRoleCrosswalk: boolean;
  tcTargetRowsProvisioned: boolean;
  deploymentTacProvisioned: boolean;
  migrationChangeApproved: boolean;
  dedicatedRuntimePoolVerified: boolean;
  runtimeExplicitlyEnabled: boolean;
  routeContractReviewed: boolean;
  routeNegativeTestsPassed: boolean;
}

/** No SaaS route may call Transaction Manager until every independent gate is true. */
export function assertRouteIntegrationReady(gates: RouteIntegrationGates): void {
  const failed = Object.entries(gates).filter(([, value]) => value !== true).map(([key]) => key);
  if (failed.length) throw new Error(`Transaction Manager route integration blocked: ${failed.join(", ")}`);
}
