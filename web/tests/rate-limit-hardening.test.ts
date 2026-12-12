import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { middleware, webhookWorkspaceSegmentOf } from "@/middleware";
import { resetRateLimits } from "@/lib/rate-limit";

/**
 * Rate limiting публичных эндпоинтов (Волна 6, Шаг 22): middleware вешает скользящее окно
 * lib/rate-limit.ts на POST /api/auth/login (10 в минуту на IP) и публичные вебхуки
 * /api/hook/*, /api/webhooks/* (120 в минуту на пару IP + workspaceId из пути). Излишек —
 * честный 429 с Retry-After и no-store; окна разных IP и разных workspaceId независимы;
 * обычные API-маршруты лимитом не задеты.
 */

function reqOf(url: string, method = "POST", ip = "203.0.113.7"): NextRequest {
  return new NextRequest(`http://app.local${url}`, {
    method,
    headers: { "x-forwarded-for": ip }
  });
}

const is429 = (res: NextResponse): boolean => res.status === 429;

beforeEach(() => {
  resetRateLimits();
});

describe("webhookWorkspaceSegmentOf (ключ пары IP + workspaceId)", () => {
  it("workspaceId из пути вебхуков", () => {
    expect(webhookWorkspaceSegmentOf("/api/webhooks/vk/ws-123")).toBe("ws-123");
    expect(webhookWorkspaceSegmentOf("/api/webhooks/avito/ws-abc")).toBe("ws-abc");
    expect(webhookWorkspaceSegmentOf("/api/hook/messenger/ws-1/ch-9")).toBe("ws-1");
    expect(webhookWorkspaceSegmentOf("/api/hook/telegram/ws-2/bot-3")).toBe("ws-2");
    expect(webhookWorkspaceSegmentOf("/api/hook/payments/ws-4")).toBe("ws-4");
  });

  it("id endpoint'а /api/hook/<id> (соответствие 1:1 с воркспейсом); базовые маршруты и не-вебхуки — null", () => {
    expect(webhookWorkspaceSegmentOf("/api/hook/wh-77")).toBe("wh-77");
    expect(webhookWorkspaceSegmentOf("/api/hook/telegram")).toBeNull();
    expect(webhookWorkspaceSegmentOf("/api/hook/messenger")).toBeNull();
    expect(webhookWorkspaceSegmentOf("/api/hook")).toBeNull();
    expect(webhookWorkspaceSegmentOf("/api/auth/login")).toBeNull();
    expect(webhookWorkspaceSegmentOf("/api/agents")).toBeNull();
  });
});

describe("лимит входа /api/auth/login (10 в минуту на IP)", () => {
  it("10 запросов проходят, 11-й — 429 с Retry-After", () => {
    for (let i = 0; i < 10; i++) {
      expect(is429(middleware(reqOf("/api/auth/login")))).toBe(false);
    }
    const over = middleware(reqOf("/api/auth/login"));
    expect(over.status).toBe(429);
    expect(over.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(Number(over.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(over.headers.get("Cache-Control")).toContain("no-store");
  });

  it("окна разных IP независимы; GET тоже считается (перебор не проходит другим методом)", () => {
    for (let i = 0; i < 10; i++) expect(is429(middleware(reqOf("/api/auth/login", "POST", "198.51.100.5")))).toBe(false);
    // другой IP — свой лимит
    expect(is429(middleware(reqOf("/api/auth/login", "POST", "198.51.100.6")))).toBe(false);
    // тот же IP другим методом — тот же ключ
    expect(is429(middleware(reqOf("/api/auth/login", "GET", "198.51.100.5")))).toBe(true);
  });
});

describe("лимит публичных вебхуков (120 в минуту на IP + workspaceId)", () => {
  it("120 запросов проходят, 121-й — 429; соседний workspaceId не задет", () => {
    for (let i = 0; i < 120; i++) expect(is429(middleware(reqOf("/api/webhooks/vk/ws-a")))).toBe(false);
    expect(is429(middleware(reqOf("/api/webhooks/vk/ws-a")))).toBe(true);
    // другой workspaceId — свой окно (важно: многоарендность не должна ронять лимит соседям)
    expect(is429(middleware(reqOf("/api/webhooks/vk/ws-b")))).toBe(false);
    expect(is429(middleware(reqOf("/api/hook/wh-1")))).toBe(false);
  });

  it("лимит стоит на /api/hook/messenger и /api/hook/payments (workspaceId в ключе)", () => {
    for (let i = 0; i < 120; i++) expect(is429(middleware(reqOf("/api/hook/messenger/ws-x/ch-1")))).toBe(false);
    expect(is429(middleware(reqOf("/api/hook/messenger/ws-x/ch-1")))).toBe(true);
    expect(is429(middleware(reqOf("/api/hook/payments/ws-y")))).toBe(false);
  });

  it("обычные API-маршруты лимитом вебхуков не задеты", () => {
    for (let i = 0; i < 50; i++) expect(is429(middleware(reqOf("/api/leads", "GET")))).toBe(false);
    expect(is429(middleware(reqOf("/api/collections/agents", "GET")))).toBe(false);
  });
});
