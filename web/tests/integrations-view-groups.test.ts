import { describe, expect, it } from "vitest";
import {
  INTEGRATION_ANCHORS,
  INTEGRATION_BLOCKS,
  INTEGRATIONS_TABS,
  initialIntegrationsTab,
  matchesGroup,
  groupOfReference,
  type IntegrationsTab
} from "@/lib/integrations/view-groups";
import { INTEGRATIONS } from "@/lib/mock-data/reference";
import { MANAGED_IN_SETTINGS } from "@/lib/integrations/managed";

describe("вкладки страницы «Каналы и интеграции» (UX-правка витрины)", () => {
  it("четыре вкладки: Все (по умолчанию) и три группы", () => {
    expect(INTEGRATIONS_TABS.map((t) => t.id)).toEqual(["all", "channels", "crm-cal", "ai-api"]);
    expect(INTEGRATIONS_TABS[0].label).toBe("Все");
    expect(INTEGRATIONS_TABS.map((t) => t.label)).toEqual(["Все", "Каналы связи", "CRM и календари", "AI, голос и API"]);
  });

  it("deep-link ?tab=: известные значения проходят, неизвестные — «Все»", () => {
    expect(initialIntegrationsTab("channels")).toBe("channels");
    expect(initialIntegrationsTab("crm-cal")).toBe("crm-cal");
    expect(initialIntegrationsTab("ai-api")).toBe("ai-api");
    expect(initialIntegrationsTab("all")).toBe("all");
    expect(initialIntegrationsTab(undefined)).toBe("all");
    expect(initialIntegrationsTab(null)).toBe("all");
    expect(initialIntegrationsTab("nonsense")).toBe("all");
    expect(initialIntegrationsTab("")).toBe("all");
  });

  it("matchesGroup: «Все» показывает всё, группа — только свою (без группы — только «Все»)", () => {
    expect(matchesGroup("all", null)).toBe(true);
    expect(matchesGroup("all", "channels")).toBe(true);
    expect(matchesGroup("channels", "channels")).toBe(true);
    expect(matchesGroup("channels", "crm-cal")).toBe(false);
    expect(matchesGroup("channels", null)).toBe(false);
  });

  it("группы карточек справочника: каналы / CRM и календари / AI и API", () => {
    expect(groupOfReference("int-tg")).toBe("channels");
    expect(groupOfReference("int-wa")).toBe("channels");
    expect(groupOfReference("int-amocrm")).toBe("crm-cal");
    expect(groupOfReference("int-bitrix")).toBe("crm-cal");
    expect(groupOfReference("int-cal")).toBe("crm-cal");
    expect(groupOfReference("int-api")).toBe("ai-api");
    // без группы — только на «Все»
    expect(groupOfReference("int-docs")).toBeNull();
    expect(groupOfReference("int-phone")).toBeNull();
    // справочник не разошёлся с картой: у каждой карточки либо группа, либо «только Все»
    for (const it of INTEGRATIONS) {
      expect(["channels", "crm-cal", "ai-api", null]).toContain(groupOfReference(it.id));
    }
  });

  it("якорные карточки Волны 5: ВКонтакте, Авито, STT, Веб-виджет — с валидными блоками", () => {
    expect(INTEGRATION_ANCHORS.map((a) => a.key)).toEqual(["vk", "avito", "stt", "widget"]);
    const blockIds = new Set(INTEGRATION_BLOCKS.map((b) => b.id));
    for (const a of INTEGRATION_ANCHORS) {
      // кнопка «Настроить» ведёт на существующий блок той же группы
      expect(blockIds.has(a.blockId)).toBe(true);
      const block = INTEGRATION_BLOCKS.find((b) => b.id === a.blockId);
      expect(block?.group).toBe(a.group);
    }
    // распределение по вкладкам задачи: ВК/Авито/Виджет — «Каналы связи», STT — «AI, голос и API»
    expect(INTEGRATION_ANCHORS.find((a) => a.key === "vk")?.group).toBe("channels");
    expect(INTEGRATION_ANCHORS.find((a) => a.key === "avito")?.group).toBe("channels");
    expect(INTEGRATION_ANCHORS.find((a) => a.key === "widget")?.group).toBe("channels");
    expect(INTEGRATION_ANCHORS.find((a) => a.key === "stt")?.group).toBe("ai-api");
  });

  it("блоки настроек: id уникальны, все три группы покрыты, развёрнутые блоки Волны 5 на месте", () => {
    const ids = INTEGRATION_BLOCKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groups = new Set(INTEGRATION_BLOCKS.map((b) => b.group));
    expect(groups).toEqual(new Set(["channels", "crm-cal", "ai-api"]));
    expect(INTEGRATION_BLOCKS.map((b) => b.key)).toEqual(
      expect.arrayContaining(["ai-provider", "ai-gateway", "web-search", "stt", "crm", "vk", "avito", "widget", "messenger"])
    );
  });

  it("карточки, управляемые в «Настройках» (Telegram, Календари), попадают на свои вкладки", () => {
    const managedIds = Object.keys(MANAGED_IN_SETTINGS);
    expect(managedIds).toEqual(expect.arrayContaining(["int-tg", "int-cal"]));
    expect(groupOfReference("int-tg")).toBe("channels");
    expect(groupOfReference("int-cal")).toBe("crm-cal");
  });

  it("на вкладке группы верхняя витрина не пуста (нет вкладки-тупика)", () => {
    const tabs: IntegrationsTab[] = ["all", "channels", "crm-cal", "ai-api"];
    for (const tab of tabs) {
      const visible = INTEGRATIONS.filter(
        (it) => (it.available || it.id in MANAGED_IN_SETTINGS) && matchesGroup(tab, groupOfReference(it.id))
      );
      const anchors = INTEGRATION_ANCHORS.filter((a) => matchesGroup(tab, a.group));
      expect(visible.length + anchors.length).toBeGreaterThan(0);
    }
  });
});
