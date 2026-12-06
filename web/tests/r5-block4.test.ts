import { describe, expect, it } from "vitest";
import { INTEGRATIONS } from "@/lib/mock-data/reference";
import { MANAGED_IN_SETTINGS, managedElsewhere } from "@/lib/integrations/managed";
import { initialSettingsTab } from "@/lib/selectors/system";

/**
 * R5, пункт 4 (консолидация интеграций): карточки-каналы, чья настройка реализована во
 * вкладках «Настроек» (Telegram — этап 22, Календари — этап 21/22), больше не помечаются
 * «В разработке · Скоро» — они честно ведут на свою вкладку (deep-link /settings?tab=…).
 * Тесты держат карту управляемых карточек согласованной со справочником и вкладками.
 */
describe("R5 пункт 4: консолидация интеграций", () => {
  it("карточки-каналы в «Настройках» существуют в справочнике и не имеют адаптера", () => {
    const ids = Object.keys(MANAGED_IN_SETTINGS);
    expect(ids.sort()).toEqual(["int-cal", "int-tg"]);
    for (const id of ids) {
      const card = INTEGRATIONS.find((it) => it.id === id);
      expect(card, id).toBeDefined();
      expect(card?.available, `${id}: без адаптера`).toBe(false);
    }
  });

  it("карточки ведут на вкладку «Каналы и интеграции» (этап 35: Telegram/Календарь — секции внутри)", () => {
    for (const [id, m] of Object.entries(MANAGED_IN_SETTINGS)) {
      expect(initialSettingsTab(m.tab), `${id}: вкладка ${m.tab}`).toBe("channels");
    }
  });

  it("карточка без записи managedElsewhere ведёт себя как раньше (справочник/адаптер)", () => {
    expect(managedElsewhere("int-amocrm")).toBeNull();
    expect(managedElsewhere("int-wa")).toBeNull();
    expect(managedElsewhere("nope")).toBeNull();
  });

  it("initialSettingsTab: текущий tab — вкладка, легаси — по карте этапа 35, неизвестный/пустой — undefined", () => {
    expect(initialSettingsTab("profile")).toBe("profile");
    expect(initialSettingsTab("telegram")).toBe("channels"); // легаси-вкладка — секция «Telegram»
    expect(initialSettingsTab("calendar")).toBe("channels"); // легаси-вкладка — секция «Календарь»
    expect(initialSettingsTab("hooks")).toBe("automation"); // легаси-вкладка — секция «Вебхуки»
    expect(initialSettingsTab("integrations")).toBeUndefined(); // легаси — перехватывает legacyRedirect
    expect(initialSettingsTab("nope")).toBeUndefined();
    expect(initialSettingsTab(undefined)).toBeUndefined();
    expect(initialSettingsTab(null)).toBeUndefined();
    expect(initialSettingsTab("")).toBeUndefined();
  });
});
