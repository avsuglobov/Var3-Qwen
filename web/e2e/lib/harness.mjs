/* Общая обвязка e2e: запуск `next start` (напрямую через node, чтобы kill() гасил именно сервер), запуск браузера, отчёт. */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

export const PORT = process.env.PORT || "3101";
export const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

export async function loadChromium() {
  const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  return mod.chromium ?? mod.default?.chromium;
}

/** Порт занят предыдущим набором (осиротевший next-server)? Ждём освобождения — иначе новый сервер молча падает с EADDRINUSE. */
async function waitPortFree() {
  for (let i = 0; i < 30; i++) {
    try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 300); await fetch(BASE, { signal: ctl.signal }); clearTimeout(t); await new Promise((r) => setTimeout(r, 500)); }
    catch (e) { if (e.name === "AbortError") await new Promise((r) => setTimeout(r, 500)); else return; /* соединение не принято — порт свободен */ }
  }
}

export async function startServer() {
  if (process.env.BASE_URL) return null;
  await waitPortFree();
  // AIWS_DEBUG=1: панель сбоев /api/debug нужна наборам (setFaults), в проде флаг не задают (этап 19)
  // AIWS_REQUIRE_SETUP_CODE=0: наборы живут в открытом режиме, код установки им не нужен и
  // файл .data/setup-token на свежей установке не создаётся (R4A; свой набор у security-r4.check.mjs)
  // AIWS_ALLOW_OPEN_MODE=1 + AIWS_MASTER_KEY (этап 2, fail-closed): наборы поднимают production-сборку
  // (`next start`), где открытый режим — явный opt-in; без флага guard честно отвечал бы 503.
  // В прод-контуре эти переменные не задаются — там приложение работает по сессии.
  return spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-p", PORT], { stdio: "ignore", env: { ...process.env, AIWS_DEBUG: "1", AIWS_REQUIRE_SETUP_CODE: "0", AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: E2E_MASTER_KEY, NEXT_TELEMETRY_DISABLED: "1" } });
}

/** Тестовый мастер-ключ e2e (hex-64, НЕ секрет — только для локальных наборов и CI). */
export const E2E_MASTER_KEY = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

export async function waitReady(path = "/overview") {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + path)).ok) return; } catch { /* ждём */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("сервер не поднялся: " + BASE);
}

export async function launch() {
  const chromium = await loadChromium();
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
}

export function reporter() {
  const results = [];
  const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? "  ok   " : "  FAIL ") + name + (!ok && extra ? " — " + extra : "")); };
  const done = (label) => { const ok = results.every((r) => r.ok); console.log(ok ? `\n${label}: все проверки пройдены (${results.length})` : `\n${label}: есть провалы`); return ok ? 0 : 1; };
  return { check, done };
}

/* REST-хелперы (этап 4): данные теперь на сервере, поэтому сброс, сбои и «что записалось»
   проверяются напрямую через API, а не через localStorage. Контракт входа (этап 18): наборы
   живут в открытом режиме — блока auth в .data/secrets.json нет, guardApi пропускает запросы;
   только system.check сам заводит блок auth (миграция PIN → админ, роли, lockout) и в конце
   удаляет secrets.json, возвращая открытый режим для следующих наборов. */

/* Этап 31: сброс наборов — явная загрузка демо-данных (флаг demoMode в профиле).
   «Чистый старт» (пустая база) проверяется отдельным набором clean-start.check.mjs. */
export async function apiReset(base = BASE) {
  const res = await fetch(base + "/api/data/demo", { method: "POST" });
  if (!res.ok) throw new Error("api/data/demo → " + res.status);
}

/** Панель сбоев сервера: fail (503), latencyMs (задержка ответов), corrupt (битый снимок хранилища). */
export async function setFaults(patch, base = BASE) {
  const res = await fetch(base + "/api/debug", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
  if (!res.ok) throw new Error("api/debug → " + res.status);
  return res.json();
}

export async function apiItems(slug, base = BASE) {
  const res = await fetch(`${base}/api/collections/${slug}`);
  if (!res.ok) throw new Error(`api/collections/${slug} → ${res.status}`);
  return res.json();
}

export async function apiProfile(base = BASE) {
  const res = await fetch(base + "/api/company-profile");
  if (!res.ok) throw new Error("api/company-profile → " + res.status);
  return res.json();
}

/** Частичный снимок (формат прототипа): перечисленные коллекции заменяются целиком. */
export async function importSnapshot(snapshot, base = BASE) {
  const res = await fetch(base + "/api/data/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(snapshot) });
  if (!res.ok) throw new Error("api/data/import → " + res.status);
  return res.json();
}

/** Опрос условия до истинности: серверное состояние проверяется из Node, page.waitForFunction его не видит. */
export async function waitFor(fn, { timeout = 10000, interval = 200 } = {}) {
  const started = Date.now();
  for (;;) {
    if (await fn()) return true;
    if (Date.now() - started > timeout) return false;
    await new Promise((r) => setTimeout(r, interval));
  }
}
