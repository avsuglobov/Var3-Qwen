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

  it("обе группы согласованы с kind; «В разработке» пуста после Волны 4 (Шаг 15)", () => {
    // Волна 4 (Шаг 15): последние три пункта «В разработке» реализованы — группа пуста,
    // механизм сохранён: новый пункт появится записью в WIP_ITEMS с kind "wip".
    expect(WIP_FEATURES).toHaveLength(0);
    expect(SETUP_FEATURES.length).toBeGreaterThan(0);
    expect(WIP_FEATURES.every((item) => item.kind === "wip")).toBe(true);
    expect(SETUP_FEATURES.every((item) => item.kind === "setup")).toBe(true);
    expect(WIP_FEATURES.length + SETUP_FEATURES.length).toBe(WIP_ITEMS.length);
  });

  it("ключевые ограничения присутствуют в реестре (маркеры разделов и инвентарь)", () => {
    const ids = [
      // «ai-provider», «amocrm-live», «adapters», «email-support» — группа «Требует настройки»
      "ai-provider", // LLM: честная 503 без провайдера
      "amocrm-live", // amoCRM: ждёт аккаунта и HTTPS
      "adapters", // Интеграции без адаптера
      "email-support" // Email поддержки: подключается на бэкенде
    ];
    for (const id of ids) expect(wipItem(id).id, id).toBe(id);
  });

  it("реализованные пункты убраны из реестра (Волна 4, Шаг 15)", () => {
    // Профиль учётной записи, онлайн-оплата (ЮKassa) и блок поддержки реализованы —
    // пункты реестра стали ложью и убраны; обращение по старому id — понятная ошибка.
    for (const id of ["account-profile", "billing-external", "support-chat", "agent-knowledge", "agent-channels", "training-chat", "web-search"]) {
      expect(() => wipItem(id)).toThrow(/Неизвестный пункт реестра/);
    }
  });

  it("wipItem бросает понятную ошибку на неизвестном id (не молчаливый undefined)", () => {
    expect(() => wipItem("nope")).toThrow(/Неизвестный пункт реестра/);
  });

  it("бета-разделы (R5, пункт 3; Волна 3, Шаг 11): «Команда» и «Снабжение» обкатаны — бейдж снят", () => {
    // Волна 3 (Шаг 11): базовые сценарии работают — пометка «Бета» снята с team и supply.
    expect([...BETA_SECTION_IDS]).toEqual([]);
    expect(BETA_LABEL).toBe("Бета");
    expect(BETA_NOTE.length).toBeGreaterThan(10);
    // Механизм сохранён: isBetaSection отвечает согласованно с реестром (сейчас — никого).
    for (const id of ["team", "supply", "crm", "dialogs", "storage", "help", "settings"]) expect(isBetaSection(id)).toBe(false);
  });

  it("устаревших отсылок «вместе с разделом …» в реестре нет (этап 32 их убрал)", () => {
    for (const item of WIP_ITEMS) {
      expect(item.marker).not.toMatch(/вместе с разделом/);
      expect(item.note).not.toMatch(/вместе с разделом/);
    }
  });
});
