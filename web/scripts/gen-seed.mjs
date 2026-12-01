/* gen-seed.mjs — генерирует lib/mock-data/seed.ts из демо-данных прототипа (../download/data.js).
   Так фикстуры Next.js-версии совпадают с эталоном, а расхождение ловят тесты (схемы ↔ сид).
   С этапа 3 применяется переименование названий сотрудников «ИИ-» → «AI-» (scripts/ai-naming.mjs, общее с тестом синхронности).
   Этап 31 «Чистый старт»: префикс «Демо-» снимается (в начале значения — заглавная, внутри — строчная),
   записи снабжения и источников знаний переезжают из справочников в коллекции снимка.
   Запуск: node scripts/gen-seed.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { applyAINaming } from "./ai-naming.mjs";
import { deDemo, deDemoDeep } from "./demo-naming.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "..", "download", "data.js"), "utf8");
const win = { AIWS: { config: { APP_NAME: "AI Workspace", APP_TAGLINE: "x", APP_TAGLINE_SHORT: "x" } } };
win.window = win;
vm.runInNewContext(src, win);
const D = win.AIWS.data;

const PERSISTED = ["LEADS", "CONVERSATIONS", "DOCUMENTS", "ONBOARDING", "TASKS", "CALENDAR_EVENTS", "NOTIFICATIONS", "AGENTS", "COURSES", "CERTIFICATES", "KNOWLEDGE_SOURCES", "SUPPLY_REQUESTS", "SUPPLY_OFFERS", "COMPANY_PROFILE"];
const REFERENCE = ["CHANNELS", "STAGES", "FUNNELS", "QUIZZES", "CHAIN_TEMPLATES", "INTEGRATIONS"];
// «Описание компании» в прототипе — статичные поля формы (sections2.js storage()); в приложении редактируется, поэтому вынесено в коллекцию
const COMPANY_PROFILE = { name: "Наша компания", about: "Описание деятельности компании для контекста AI-сотрудников.", audience: "Целевая аудитория и ключевые предложения компании." };

const json = (v) => JSON.stringify(deDemoDeep(applyAINaming(v)), null, 2);
/* Демо-правила автоматизаций (этап 27, вне прототипа): 2 выключенных правила — только демо-режим */
const DEMO_WORKFLOWS = [
  { id: "wf-1", name: "Письмо от неизвестного отправителя — создать лида", enabled: false, trigger: "email.received", condition: { field: "knownSender", op: "equals", value: "false" }, action: "createLead", actionParam: "email", runs: [] },
  { id: "wf-2", name: "Просрочена задача — уведомить менеджера", enabled: false, trigger: "task.due", condition: null, action: "notifyManager", runs: [] }
];
const pick = (keys) => Object.fromEntries(keys.map((k) => [k, D[k]]));
// EMAILS/TG_MESSAGES/INVOICES в прототипе нет (пустые коллекции снапшота), WORKFLOWS — если задан; предложениям снабжения добавляются id
const persisted = Object.assign(pick(PERSISTED), { COMPANY_PROFILE },
  { EMAILS: D.EMAILS ?? [], TG_MESSAGES: D.TG_MESSAGES ?? [], WORKFLOWS: DEMO_WORKFLOWS, INVOICES: D.INVOICES ?? [] },
  { SUPPLY_OFFERS: (D.SUPPLY_OFFERS ?? []).map((o, i) => ({ id: `so-${i + 1}`, ...o })) });

fs.writeFileSync(path.join(ROOT, "lib/mock-data/seed.ts"),
`/* Сгенерировано scripts/gen-seed.mjs из ../download/data.js — не править вручную.
   Этап 31 «Чистый старт»: это данные демо-режима (кнопка «Загрузить демо-данные»), префикс «Демо-» в именах снят;
   названия сотрудников — с приставкой «AI-» вместо «ИИ-» (правило scripts/ai-naming.mjs, этап 3). */
import type { DbSnapshot } from "@/lib/schemas";

export const SEED_DATA: DbSnapshot = ${json(persisted)};
`);
fs.writeFileSync(path.join(ROOT, "lib/mock-data/reference.ts"),
`/* Сгенерировано scripts/gen-seed.mjs из ../download/data.js — справочники (не меняются пользователем).
   Этап 31: записи снабжения и источников знаний переехали в снимок (seed.ts), график активности считается из диалогов. */
import type { ChainTemplate, Channel, Funnel, Integration, Stage, QuizQuestion } from "@/lib/schemas";

export const CHANNELS: Record<string, Channel> = ${json(D.CHANNELS)};
export const STAGES: Stage[] = ${json(D.STAGES)};
export const FUNNELS: Funnel[] = ${json(D.FUNNELS)};
export const QUIZZES: Record<string, QuizQuestion[]> = ${json(D.QUIZZES)};
export const QUIZ_PASS: number = ${D.QUIZ_PASS};
export const CHAIN_TEMPLATES: ChainTemplate[] = ${json(D.CHAIN_TEMPLATES)};
export const INTEGRATIONS: Integration[] = ${json(D.INTEGRATIONS)};
`);
console.log("collections:", PERSISTED.map((k) => `${k}=${Array.isArray(D[k]) ? D[k].length : 1}`).join(" "), "| reference:", REFERENCE.map((k) => `${k}=${Array.isArray(D[k]) ? D[k].length : Object.keys(D[k]).length}`).join(" "));
console.log("sample CHANNELS:", JSON.stringify(D.CHANNELS).slice(0, 160));
console.log("sample STAGE:", JSON.stringify(D.STAGES[0]), "FUNNEL:", JSON.stringify(D.FUNNELS[0]).slice(0, 140), "ACT:", JSON.stringify(D.ACTIVITY[0]));
console.log("ONBOARDING:", JSON.stringify(D.ONBOARDING[0]), "NOTIF:", JSON.stringify(D.NOTIFICATIONS[0]));
console.log("LEAD keys:", Object.keys(D.LEADS[0]).join(","), "| CONV keys:", Object.keys(D.CONVERSATIONS[0]).join(","));
console.log("TASK keys:", Object.keys(D.TASKS[0]).join(","), "| EVENT keys:", Object.keys(D.CALENDAR_EVENTS[0]).join(","), "| DOC keys:", Object.keys(D.DOCUMENTS[0]).join(","));
