import { describe, expect, it } from "vitest";
import { canReadIntegrationRuns } from "@/lib/selectors/nav-indicators";

describe("canReadIntegrationRuns role contract", () => {
  it("allows the legacy open-mode admin context unless an explicit viewer role is present", () => {
    expect(canReadIntegrationRuns(null, "open")).toBe(true);
    expect(canReadIntegrationRuns("admin", "open")).toBe(true);
    expect(canReadIntegrationRuns("viewer", "open")).toBe(false);
  });

  it("allows only admin and manager roles in authenticated mode", () => {
    expect(canReadIntegrationRuns("admin", "users")).toBe(true);
    expect(canReadIntegrationRuns("manager", "users")).toBe(true);
    expect(canReadIntegrationRuns("viewer", "users")).toBe(false);
    expect(canReadIntegrationRuns(null, "users")).toBe(false);
    expect(canReadIntegrationRuns("viewer")).toBe(false);
  });
});
