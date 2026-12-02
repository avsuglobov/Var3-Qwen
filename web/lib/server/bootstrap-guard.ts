import { ApiError } from "@/lib/api/types";

/**
 * Ограничение частоты проверки кода установки (R4A): не более 5 попыток в минуту на IP,
 * иначе 429. In-memory окно (перебор кода не должен быть бесплатным); после перезапуска
 * счётчики пустые — файл .data/setup-token с 0600 и одноразовость кода ограничивают ущерб.
 */

export const BOOTSTRAP_ATTEMPTS_LIMIT = 5;
export const BOOTSTRAP_WINDOW_MS = 60 * 1000;

const attempts = new Map<string, number[]>();

/** Отчищает окно и выбрасывает 429, если с этого IP за минуту было уже 5 проверок кода. */
export function assertSetupCodeRate(ip: string, now = Date.now()): void {
  const fresh = (attempts.get(ip) ?? []).filter((t) => now - t < BOOTSTRAP_WINDOW_MS);
  if (fresh.length >= BOOTSTRAP_ATTEMPTS_LIMIT) {
    attempts.set(ip, fresh);
    throw new ApiError("rate_limit", "Слишком много попыток ввода кода установки — подождите минуту");
  }
  fresh.push(now);
  attempts.set(ip, fresh);
  // Карта не должна расти бесконечно: адреса без свежих попыток выбрасываются.
  if (attempts.size > 1000) {
    for (const [key, times] of attempts) {
      if (times.every((t) => now - t >= BOOTSTRAP_WINDOW_MS)) attempts.delete(key);
    }
  }
}

/** Сброс счётчиков (юнит-тесты и админ-действия). */
export function resetSetupCodeRate(): void {
  attempts.clear();
}
