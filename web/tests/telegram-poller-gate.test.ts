import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  telegramPollTick: vi.fn(),
  telegramPollTickTc: vi.fn(),
  readTelegramBlock: vi.fn(),
  assertTenantSideEffectAllowed: vi.fn(),
  workspaceContext: vi.fn(),
  claimWorkspaceInterval: vi.fn()
}));

vi.mock("@/lib/server/telegram/ingest", () => ({ telegramPollTick: mocks.telegramPollTick }));
vi.mock("@/lib/server/telegram/tc-poller", () => ({ telegramPollTickTc: mocks.telegramPollTickTc }));
vi.mock("@/lib/server/secrets", () => ({ readTelegramBlock: mocks.readTelegramBlock }));
vi.mock("@/lib/server/tenant-side-effect-fence", () => ({
  assertTenantSideEffectAllowed: mocks.assertTenantSideEffectAllowed
}));
vi.mock("@/lib/server/workspaces/context", () => ({ workspaceContext: mocks.workspaceContext }));
vi.mock("@/lib/server/workspace-poller-state", () => ({
  claimWorkspaceInterval: mocks.claimWorkspaceInterval
}));

import { telegramPollTickSafe } from "@/lib/server/telegram/poller";

describe("Telegram poller runtime routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("AIWS_TXCORE_RUNTIME_ENABLED", "");
    vi.stubEnv("AIWS_TXCORE_TELEGRAM_POLLER_ENABLED", "");
    mocks.readTelegramBlock.mockReturnValue({
      bots: [{ id: "bot-a" }], pollIntervalSec: 10, lastError: {}, lastOkAt: {}
    });
    mocks.workspaceContext.mockReturnValue({ workspaceId: "workspace-a" });
    mocks.claimWorkspaceInterval.mockReturnValue(true);
    mocks.assertTenantSideEffectAllowed.mockResolvedValue(undefined);
    mocks.telegramPollTick.mockResolvedValue(undefined);
    mocks.telegramPollTickTc.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("keeps the legacy poller as the default when the TC-specific gate is absent", async () => {
    await telegramPollTickSafe();

    expect(mocks.telegramPollTick).toHaveBeenCalledOnce();
    expect(mocks.telegramPollTickTc).not.toHaveBeenCalled();
  });

  it("routes to TC only when both the global runtime and Telegram gates are enabled", async () => {
    vi.stubEnv("AIWS_TXCORE_RUNTIME_ENABLED", "true");
    vi.stubEnv("AIWS_TXCORE_TELEGRAM_POLLER_ENABLED", "true");

    await telegramPollTickSafe();

    expect(mocks.telegramPollTickTc).toHaveBeenCalledOnce();
    expect(mocks.telegramPollTick).not.toHaveBeenCalled();
  });

  it("fails closed when the Telegram gate is enabled without the global TC runtime gate", async () => {
    vi.stubEnv("AIWS_TXCORE_TELEGRAM_POLLER_ENABLED", "true");

    await telegramPollTickSafe();

    expect(mocks.telegramPollTickTc).not.toHaveBeenCalled();
    expect(mocks.telegramPollTick).not.toHaveBeenCalled();
  });

  it("does not poll when the Workspace interval has not elapsed", async () => {
    mocks.claimWorkspaceInterval.mockReturnValue(false);

    await telegramPollTickSafe();

    expect(mocks.telegramPollTick).not.toHaveBeenCalled();
    expect(mocks.telegramPollTickTc).not.toHaveBeenCalled();
    expect(mocks.assertTenantSideEffectAllowed).not.toHaveBeenCalled();
  });

  it("does not poll without configured Telegram bots", async () => {
    mocks.readTelegramBlock.mockReturnValue({ bots: [], pollIntervalSec: 10 });

    await telegramPollTickSafe();

    expect(mocks.telegramPollTick).not.toHaveBeenCalled();
    expect(mocks.telegramPollTickTc).not.toHaveBeenCalled();
  });
});
