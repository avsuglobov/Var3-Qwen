/**
 * Лимитер частоты (R4B, пункт 1.4): скользящее окно в памяти процесса — max=3: три вызова
 * подряд ok, четвёртый отклоняется с retryAfterMs > 0; по истечении окна слоты освобождаются;
 * ключи независимы; resetRateLimits() чистит всё (тесты).
 */

import { describe, expect, it } from "vitest";
import { limit, resetRateLimits } from "@/lib/rate-limit";

describe("скользящее окно limit()", () => {
  it("max=3: 3 вызова ok, 4-й — нет с retryAfterMs > 0", () => {
    resetRateLimits();
    const t0 = 1_000_000;
    expect(limit("k", 3, 60_000, t0).ok).toBe(true);
    expect(limit("k", 3, 60_000, t0 + 1).ok).toBe(true);
    expect(limit("k", 3, 60_000, t0 + 2).ok).toBe(true);
    const fourth = limit("k", 3, 60_000, t0 + 3);
    expect(fourth.ok).toBe(false);
    expect(fourth.retryAfterMs).toBeGreaterThan(0);
    // Превышающий вызов не записывается: окно «не съедается» неудачными попытками
    expect(limit("k", 3, 60_000, t0 + 4).ok).toBe(false);
  });

  it("после выхода окна вызовы снова ok (скользящее окно, а не фиксированное)", () => {
    resetRateLimits();
    const t0 = 2_000_000;
    for (let i = 0; i < 3; i += 1) expect(limit("w", 3, 60_000, t0 + i).ok).toBe(true);
    expect(limit("w", 3, 60_000, t0 + 5).ok).toBe(false);
    // Первый вызов вышел из окна — слоты освобождаются по мере скольжения окна
    expect(limit("w", 3, 60_000, t0 + 60_001).ok).toBe(true);
    expect(limit("w", 3, 60_000, t0 + 60_002).ok).toBe(true);
    expect(limit("w", 3, 60_000, t0 + 60_003).ok).toBe(true);
    expect(limit("w", 3, 60_000, t0 + 60_004).ok).toBe(false);
  });

  it("ключи независимы; сброс чистит счётчики", () => {
    resetRateLimits();
    const t0 = 3_000_000;
    for (let i = 0; i < 3; i += 1) expect(limit("a", 3, 60_000, t0).ok).toBe(true);
    expect(limit("a", 3, 60_000, t0).ok).toBe(false);
    expect(limit("b", 3, 60_000, t0).ok).toBe(true); // другой ключ не задет
    resetRateLimits();
    expect(limit("a", 3, 60_000, t0).ok).toBe(true);
  });
});
