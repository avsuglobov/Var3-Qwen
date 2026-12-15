import { readUsageBlock, writeUsageBlock } from "@/lib/server/secrets";
import type { UsageBlock, UsagePolicy } from "@/lib/integrations/types";

/**
 * Настройки потребления воркспейса (Волна 2, Шаг 8): порог предупреждения и политика при
 * 100% лимита тарифа. Блока в секретах нет — дефолты (80%, handoff); запись — только через
 * валидацию (writeUsageBlock), чтобы «не травить» хранилище некорректным блоком.
 */

export interface UsageSettingsView {
  warnPercent: number;
  policy: UsagePolicy;
}

/** Настройки с дефолтами (для шлюза, дашборда и проверки порогов). */
export function usageSettingsView(): UsageSettingsView {
  const block = readUsageBlock();
  return { warnPercent: block?.warnPercent ?? 80, policy: block?.policy ?? "handoff" };
}

/** Сохранение настроек из «Настройки → Тариф и данные» (PUT /api/billing/usage, admin). */
export function saveUsageSettings(patch: { warnPercent?: number; policy?: UsagePolicy }): UsageSettingsView {
  const cur = readUsageBlock();
  const block: UsageBlock = {
    warnPercent: patch.warnPercent ?? cur?.warnPercent ?? 80,
    policy: patch.policy ?? cur?.policy ?? "handoff",
    ...(cur?.notified ? { notified: cur.notified } : {}),
    updatedAt: Date.now()
  };
  writeUsageBlock(block);
  return usageSettingsView();
}
