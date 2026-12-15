/**
 * Лимитер частоты запросов (R4B, пункт 1.4): скользящее окно в памяти процесса. Для каждого
 * ключа хранится массив timestamp-ов вызовов; устаревшие (старше окна) вычищаются при каждом
 * вызове. Лимитер per-process — приложение рассчитано на один инстанс процесса на каталог
 * данных (планировщики in-process, см. этап 14), поэтому общего хранилища счётчиков не нужно:
 * после перезапуска счётчики пустые, что допустимо для защиты публичных эндпоинтов оплаты.
 */

/** Окно по ключам: timestamp-и вызовов внутри текущего окна. */
const hits = new Map<string, number[]>();

export interface RateLimitResult {
  /** false — лимит исчерпан, запрос нужно отклонять (429). */
  ok: boolean;
  /** Сколько мс осталось до освобождения слота (для заголовка Retry-After). */
  retryAfterMs: number;
}

/**
 * Регистрирует вызов ключа и проверяет лимит скользящего окна: не более max вызовов за
 * windowMs. Вызов, превысивший лимит, НЕ записывается (не вытесняет будущие слоты).
 */
export function limit(key: string, max: number, windowMs: number, now = Date.now()): RateLimitResult {
  const fresh = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (fresh.length >= max) {
    hits.set(key, fresh);
    // Самый старый из живых вызовов выйдет из окна через это время — тогда снова ok.
    const oldest = fresh[0] ?? now;
    return { ok: false, retryAfterMs: Math.max(1, windowMs - (now - oldest)) };
  }
  fresh.push(now);
  hits.set(key, fresh);
  // Карта не должна расти бесконечно: ключи без живых вызовов выбрасываются.
  if (hits.size > 1000) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }
  return { ok: true, retryAfterMs: 0 };
}

/** Сброс всех счётчиков (юнит-тесты и административные действия). */
export function resetRateLimits(): void {
  hits.clear();
}
