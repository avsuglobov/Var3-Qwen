import { isCritical } from "@/lib/selectors/crm";
import type { Conversation, Lead } from "@/lib/schemas";

/**
 * Чистые функции раздела «Аналитика» — этапы 3 и 7, этап 33: «Разбор диалогов» и
 * «Качество цепочки» считаются по реальным диалогам из хранилища (демо-фикстура
 * DIALOG_REVIEW удалена). Правила скрипта детерминированные (без LLM, e2e зовёт
 * только заглушку) и формулируются честно в подсказках KPI:
 *  1) «Нет ответа на последнее сообщение клиента» — последнее сообщение в диалоге от клиента;
 *  2) «Нет встречного вопроса на вопрос клиента» — клиент задал вопрос («?»),
 *     но сотрудник (ИИ/человек) ни разу не спросил («?»);
 *  3) «Клиент написал 2+ сообщения подряд без ответа» — есть два сообщения клиента подряд.
 * Диалог, где клиент ещё ничего не писал (исходящий), правила клиента не нарушает.
 */

export interface DialogReviewRow {
  /** Идентификатор диалога (conv.id). */
  id: string;
  /** Контакт клиента (conversation.contactName). */
  contact: string;
  /** Кто отвечает сейчас: «ai» / «human» / «reading». */
  mode: Conversation["mode"];
  /** Нарушения скрипта; пустой список — диалог в рамках скрипта («ОК»). */
  violations: string[];
}

type ChatMessageFrom = Conversation["messages"][number]["from"];
const isEmployee = (from: ChatMessageFrom): boolean => from === "ai" || from === "human";

/** Разбор реальных диалогов: строка на диалог, нарушения по правилам выше (порядок входа сохранён). */
export function dialogReview(convs: readonly Conversation[]): DialogReviewRow[] {
  return convs.map((c) => {
    const violations: string[] = [];
    const msgs = c.messages;
    if (msgs.length > 0 && msgs[msgs.length - 1].from === "client") {
      violations.push("Нет ответа на последнее сообщение клиента");
    }
    const clientAsked = msgs.some((m) => m.from === "client" && m.text.includes("?"));
    const employeeAsked = msgs.some((m) => isEmployee(m.from) && m.text.includes("?"));
    if (clientAsked && !employeeAsked) {
      violations.push("Нет встречного вопроса на вопрос клиента");
    }
    for (let i = 1; i < msgs.length; i++) {
      if (msgs[i].from === "client" && msgs[i - 1].from === "client") {
        violations.push("Клиент написал 2+ сообщения подряд без ответа");
        break;
      }
    }
    return { id: c.id, contact: c.contactName, mode: c.mode, violations };
  });
}

/** Строка в рамках скрипта (бейдж «ОК») или с нарушением (бейдж + тексты). */
export function reviewIsOk(row: DialogReviewRow): boolean {
  return row.violations.length === 0;
}

export interface AnalyticsKpis {
  /** Доля диалогов разбора без нарушений, % («100%»); без диалогов — «—». */
  quality: string;
  /** Та же доля числом (уже округлённая); без диалогов — null — для честного процента с выборкой. */
  qualityPercent: number | null;
  /** Размер выборки «Качества цепочки» — сколько диалогов вошло в расчёт. */
  qualitySample: number;
  /** Диалоги с нарушением скрипта. */
  violations: number;
  /** Лиды с пометкой «Эскалация» в заметке. */
  escalations: number;
}

/**
 * Пересчёт KPI (этап 7, с этапа 33 — по реальным диалогам). Правила согласования:
 * - «Качество цепочки» — доля диалогов разбора без нарушений;
 * - «Нарушений скрипта» — диалоги, где найдено хотя бы одно нарушение;
 * - «Эскалаций к человеку» — лиды с пометкой «Эскалация» в заметке: то же правило, что
 *   карточка «КРИТИЧНО» на канбане CRM (isCritical), единый источник правила.
 */
export function analyticsKpis(review: readonly DialogReviewRow[], leads: readonly Lead[]): AnalyticsKpis {
  const total = review.length;
  const violations = review.filter((r) => !reviewIsOk(r)).length;
  const ok = total - violations;
  const percent = total === 0 ? null : Math.round((ok / total) * 100);
  return {
    quality: total === 0 ? "—" : `${percent}%`,
    // Честный процент с выборкой (блок «честность интерфейса»): рядом показывается объём.
    qualityPercent: percent,
    qualitySample: total,
    violations,
    escalations: leads.filter((l) => isCritical(l.note)).length
  };
}
