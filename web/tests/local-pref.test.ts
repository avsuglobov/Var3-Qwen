import { describe, expect, it } from "vitest";
import { readLocalPref, writeLocalPref } from "@/lib/local-pref";
import { CRM_DEFAULT_VIEW, CRM_VIEW_PREF_KEY, VIEW_META, loadCrmView, saveCrmView, type CrmView } from "@/lib/selectors/crm";

/* Блок 4: единый helper локальных настроек (lib/local-pref.ts) и вид CRM по умолчанию «Канбан»
   с сохранением выбора в localStorage. SSR/приватный режим/битый JSON не должны ломать приложение. */

/** Заглушка localStorage (как в тестах nav-layout): подменяется вместо реального storage. */
function memStorage(initial: Record<string, string> = {}): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k)
  };
}

describe("lib/local-pref: чтение и запись с try/catch", () => {
  it("roundtrip: save → load возвращает то же значение", () => {
    const storage = memStorage();
    writeLocalPref("test-key", "kanban", storage);
    expect(readLocalPref("test-key", "journal", ["journal", "kanban", "table"], storage)).toBe("kanban");
  });

  it("битый JSON → значение по умолчанию", () => {
    const storage = memStorage({ "test-key": "{не json" });
    expect(readLocalPref("test-key", "journal", ["journal", "kanban", "table"], storage)).toBe("journal");
  });

  it("нет localStorage (undefined) → значение по умолчанию, без исключений", () => {
    expect(readLocalPref("test-key", "journal", ["journal"], undefined)).toBe("journal");
  });

  it("значение не из допустимых → значение по умолчанию", () => {
    const storage = memStorage({ "test-key": JSON.stringify("hack") });
    expect(readLocalPref("test-key", "journal", ["journal"], storage)).toBe("journal");
  });

  it("запись в недоступный storage не бросает исключений (приватный режим)", () => {
    const throwing = { setItem: () => { throw new Error("quota"); } };
    expect(() => writeLocalPref("test-key", "kanban", throwing)).not.toThrow();
  });

  it("чтение из бросающего storage возвращает значение по умолчанию", () => {
    const throwing = { getItem: () => { throw new Error("denied"); } };
    expect(readLocalPref("test-key", "journal", ["journal"], throwing)).toBe("journal");
  });
});

describe("вид CRM: по умолчанию «Канбан», сохранение выбора (блок 4)", () => {
  it("CRM_DEFAULT_VIEW — kanban, ключ и допустимые значения согласованы с VIEW_META", () => {
    expect(CRM_DEFAULT_VIEW).toBe("kanban");
    expect(CRM_VIEW_PREF_KEY).toBe("crm-view:v1");
    expect(Object.keys(VIEW_META)).toContain(CRM_DEFAULT_VIEW);
  });

  it("нет сохранённого значения → канбан", () => {
    expect(loadCrmView(memStorage())).toBe("kanban");
    expect(loadCrmView(undefined)).toBe("kanban");
  });

  it("save → load roundtrip: сохранённый вид восстанавливается", () => {
    const storage = memStorage();
    saveCrmView("table", storage);
    expect(loadCrmView(storage)).toBe("table");
    saveCrmView("journal", storage);
    expect(loadCrmView(storage)).toBe("journal");
  });

  it("битый JSON и недопустимое значение → канбан", () => {
    expect(loadCrmView(memStorage({ [CRM_VIEW_PREF_KEY]: "table" }))).toBe("kanban"); // не JSON — как есть недопустим
    expect(loadCrmView(memStorage({ [CRM_VIEW_PREF_KEY]: JSON.stringify("list") }))).toBe("kanban");
  });

  it("заглушка-тип: все виды VIEW_META проходят сохранение", () => {
    const storage = memStorage();
    for (const v of Object.keys(VIEW_META) as CrmView[]) {
      saveCrmView(v, storage);
      expect(loadCrmView(storage)).toBe(v);
    }
  });
});
