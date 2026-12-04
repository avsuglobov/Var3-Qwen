import { describe, expect, it } from "vitest";
import { BETA_LABEL, BETA_NOTE, BETA_SECTION_IDS, SETUP_FEATURES, WIP_FEATURES, WIP_ITEMS, isBetaSection, wipItem } from "@/lib/wip";

/**
 * Этап 32 «Инвентарь "В разработке"»: реестр lib/wip.ts — единственный источник
 * правды по ограничениям версии. Тесты держат структуру честной: уникальные id,
 * непустые поля, обе группы, отсутствие устаревших отсылок.
 */
describe("этап 32: реестр «В разработке» (lib/wip.ts)", () => {
  it("идентификаторы уникальны, обязательные поля непустые, kind допустимы", () => {
    const ids = WIP_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
    for (const item of WIP_ITEMS) {
      expect(["wip", "setup"], `kind ${item.id}`).toContain(item.kind);
      for (const field of [item.area, item.title, item.marker, item.note] as const) {
        expect(field.length, `поле ${item.id}`).toBeGreaterThan(0);
      }
    }
  });

  it("обе группы непусты и согласованы с kind", () => {
    expect(WIP_FEATURES.length).toBeGreaterThan(0);
    expect(SETUP_FEATURES.length).toBeGreaterThan(0);
    expect(WIP_FEATURES.every((item) => item.kind === "wip")).toBe(true);
    expect(SETUP_FEATURES.every((item) => item.kind === "setup")).toBe(true);
    expect(WIP_FEATURES.length + SETUP_FEATURES.length).toBe(WIP_ITEMS.length);
  });

  it("ключевые ограничения присутствуют в реестре (маркеры разделов и инвентарь)", () => {
    const ids = [
      "agent-channels", // AI-сотрудники → Каналы: «Подключить канал»
      "agent-knowledge", // AI-сотрудники → Знания: «Добавить источник»
      "support-chat", // Справка → бейдж чата поддержки (блок 3.3)
      "training-chat", // Справка → ответы чата обучения (блок 3.3)
      "account-profile", // Настройки → Профиль: сохранение полей
      "billing-external", // Тариф/Счета клиентам: внешний сервис (блок 3.3)
      // «inbound-webhooks» удалён (R5, пункт 3): входящие вебхуки и выгрузка лидов
      // по расписанию реализованы этапом 34 — пункт реестра стал ложью и убран
      "ai-provider", // LLM: честная 503 без провайдера
      "amocrm-live", // amoCRM: ждёт аккаунта и HTTPS
      "adapters", // Интеграции без адаптера
      "email-support" // Email поддержки: подключается на бэкенде
    ];
    for (const id of ids) expect(wipItem(id).id, id).toBe(id);
  });

  it("wipItem бросает понятную ошибку на неизвестном id (не молчаливый undefined)", () => {
    expect(() => wipItem("nope")).toThrow(/Неизвестный пункт реестра/);
  });

  it("бета-разделы (R5, пункт 3): «Цепочки» и «Снабжение», источник пометки — BETA_LABEL из этого файла", () => {
    expect([...BETA_SECTION_IDS].sort()).toEqual(["supply", "team"]);
    expect(BETA_LABEL).toBe("Бета");
    expect(BETA_NOTE.length).toBeGreaterThan(10);
    for (const id of BETA_SECTION_IDS) expect(isBetaSection(id)).toBe(true);
    // не бета-разделы: несколько id из lib/nav.ts
    for (const id of ["crm", "dialogs", "storage", "help", "settings"]) expect(isBetaSection(id)).toBe(false);
  });

  it("устаревших отсылок «вместе с разделом …» в реестре нет (этап 32 их убрал)", () => {
    for (const item of WIP_ITEMS) {
      expect(item.marker).not.toMatch(/вместе с разделом/);
      expect(item.note).not.toMatch(/вместе с разделом/);
    }
  });
});
