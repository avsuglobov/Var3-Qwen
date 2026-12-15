import { describe, expect, it } from "vitest";
import { AGENT_TEMPLATES, agentTemplateById } from "@/lib/agent-templates";
import { buildAgentFromWizard } from "@/lib/selectors/agents";
import type { Agent } from "@/lib/schemas";

/**
 * Волна 3, Шаг 11: галерея готовых ролевых шаблонов AI-сотрудников в мастере создания.
 * Четыре обязательных шаблона (продажи, первая линия поддержки, онлайн-запись, снабжение);
 * каждый предзаполняет системный промпт с тоном общения, безопасный режим согласования
 * «approve» и подсказку, какие документы загрузить в Базу знаний; «Администратор
 * онлайн-записи» дополнительно включает инструмент bookSlot.
 */

const EXISTING: Agent[] = [];

describe("волна 3, шаг 11: состав галереи шаблонов", () => {
  it("четыре обязательных шаблона с уникальными id", () => {
    expect(AGENT_TEMPLATES.map((t) => t.id)).toEqual(["sales-manager", "support-firstline", "booking-admin", "supply-manager"]);
    expect(new Set(AGENT_TEMPLATES.map((t) => t.id)).size).toBe(AGENT_TEMPLATES.length);
  });

  it("у каждого шаблона непустые название, тон, промпт, описание и подсказки БЗ", () => {
    for (const t of AGENT_TEMPLATES) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.tone.length).toBeGreaterThan(0);
      expect(t.instruction.length).toBeGreaterThan(50);
      expect(t.description.length).toBeGreaterThan(0);
      expect(t.knowledgeHints.length).toBeGreaterThan(0);
      // Тон общения включён в системный промпт (предзаполняет и поле, и поведение).
      expect(t.instruction).toContain(t.tone);
    }
  });

  it("профили ролей соответствуют шаблонам; неизвестный id — null без падения", () => {
    expect(agentTemplateById("sales-manager")?.role).toBe("sales");
    expect(agentTemplateById("support-firstline")?.role).toBe("support");
    expect(agentTemplateById("booking-admin")?.role).toBe("support");
    expect(agentTemplateById("supply-manager")?.role).toBe("supply");
    expect(agentTemplateById("nope")).toBeNull();
  });

  it("шаблон записи включает bookSlot, остальные — нет", () => {
    expect(agentTemplateById("booking-admin")?.booking).toBe(true);
    for (const id of ["sales-manager", "support-firstline", "supply-manager"]) {
      expect(agentTemplateById(id)?.booking).toBeUndefined();
    }
  });

  it("шаблонный промпт продаж содержит квалификацию, прайс, контакты и воронку", () => {
    const sales = agentTemplateById("sales-manager")!;
    expect(sales.instruction).toMatch(/квалифицир/i);
    expect(sales.instruction).toMatch(/прайс/i);
    expect(sales.instruction).toMatch(/контакт/i);
    expect(sales.instruction).toMatch(/воронк/i);
  });

  it("промпт поддержки содержит регламенты, типовые проблемы и эскалацию", () => {
    const support = agentTemplateById("support-firstline")!;
    expect(support.instruction).toMatch(/регламент/i);
    expect(support.instruction).toMatch(/типов/i);
    expect(support.instruction).toMatch(/эскал|переда[йя]т диалог менеджеру/i);
  });
});

describe("волна 3, шаг 11: buildAgentFromWizard с шаблоном", () => {
  it("шаблон предзаполняет сотрудника: имя, промпт с тоном, безопасный approve", () => {
    const t = agentTemplateById("support-firstline")!;
    const agent = buildAgentFromWizard({ name: t.name, role: t.role, instruction: t.instruction, knowledge: [t.knowledgeHints[0]!], channels: ["telegram", "site"] }, EXISTING);
    expect(agent.name).toBe(t.name);
    expect(agent.instruction).toBe(t.instruction);
    expect(agent.instruction).toContain(t.tone);
    // Безопасный режим согласования: «Любые действия ИИ» — approve (не auto).
    expect(agent.approvals).toHaveLength(1);
    expect(agent.approvals[0]).toMatchObject({ action: "Любые действия ИИ", mode: "approve" });
    expect(agent.booking).toBeUndefined();
  });

  it("booking-шаблон создаёт сотрудника с включённым тумблером «Онлайн-запись» (bookSlot)", () => {
    const t = agentTemplateById("booking-admin")!;
    const agent = buildAgentFromWizard({ name: t.name, role: t.role, instruction: t.instruction, knowledge: [], channels: [], booking: t.booking === true }, EXISTING);
    expect(agent.booking).toBe(true);
    expect(agent.approvals[0]?.mode).toBe("approve");
  });

  it("без шаблона booking-флаг не ставится (обратная совместимость мастера)", () => {
    const agent = buildAgentFromWizard({ name: "Ручной сотрудник", role: "sales", instruction: "Своё", knowledge: [], channels: [] }, EXISTING);
    expect(agent.booking).toBeUndefined();
    expect(agent.approvals[0]?.mode).toBe("approve");
  });
});
