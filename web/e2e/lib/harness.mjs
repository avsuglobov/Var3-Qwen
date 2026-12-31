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
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 300);
      try { await fetch(BASE, { signal: ctl.signal }); }
      finally { clearTimeout(timer); }
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch (error) {
      if (error?.name === "AbortError") {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      // На localhost отказ соединения означает, что listener отсутствует.
      if (error?.cause?.code === "ECONNREFUSED") return;
      if (error?.cause?.code === "ECONNRESET") {
        // Старый listener может принимать TCP и сбрасывать HTTP-запрос во время остановки.
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw new Error("Не удалось проверить освобождение порта " + PORT + ": " + (error?.cause?.code || error?.name || "UNKNOWN"));
    }
  }
  throw new Error("Порт " + PORT + " остаётся занятым после 24 секунд ожидания; предыдущий Next.js-процесс не завершён.");
}

let serverExit = null;
let serverOutput = "";

function appendServerOutput(chunk) {
  const text = String(chunk).replace(/\x1b\[[0-9;]*m/g, "");
  serverOutput = (serverOutput + text).slice(-12000);
}

/** Завершает всю отдельную группу Next.js, включая дочерний next-server. */
export function stopServer(child) {
  if (!child?.pid) return;
  try {
    if (process.platform !== "win32" && child.spawnargs && child.pid) process.kill(-child.pid, "SIGKILL");
    else child.kill("SIGKILL");
  } catch (error) {
    if (error?.code !== "ESRCH") {
      try { child.kill("SIGKILL"); } catch { /* процесс уже завершён */ }
    }
  }
  child.unref?.();
}

/** Safe PostgreSQL write-failure diagnostics for acceptance artifacts: operation label and SQLSTATE/constraint only. */
export function serverStorageDiagnostics() {
  return serverOutput.split("\n").flatMap((line) => {
    if (!line.includes("[storage:pg] запись не сохранена")) return [];
    const label = line.match(/запись не сохранена \(([^)]+)\)/)?.[1] ?? "unknown";
    const message = line.match(/запись не сохранена \([^)]+\): (.*?)(?: \[code=|$)/)?.[1]
      ?.replace(/'[^']*'/g, "'[redacted]'").replace(/"[^"]*"/g, '"[redacted]"').slice(0, 240) ?? null;
    const code = line.match(/\bcode=([A-Z0-9]+)\b/)?.[1] ?? null;
    const constraint = line.match(/\bconstraint=([^\s\]]+)/)?.[1] ?? null;
    const routine = line.match(/\broutine=([^\s\]]+)/)?.[1] ?? null;
    const table = line.match(/\btable=([^\s\]]+)/)?.[1] ?? null;
    const column = line.match(/\bcolumn=([^\s\]]+)/)?.[1] ?? null;
    return [{ label, code, message, constraint, routine, table, column }];
  }).slice(-10);
}

export async function startServer() {
  if (process.env.BASE_URL) return null;
  await waitPortFree();
  serverExit = null;
  serverOutput = "";
  // Тестовые переменные действуют только на локальный e2e-процесс.
  const child = spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-p", PORT], {
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, AIWS_DEBUG: "1", AIWS_REQUIRE_SETUP_CODE: "0", AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: E2E_MASTER_KEY, NEXT_TELEMETRY_DISABLED: "1" }
  });
  child.stdout?.on("data", appendServerOutput);
  child.stderr?.on("data", appendServerOutput);
  child.once("error", (error) => {
    serverExit = "spawn-error:" + (["EACCES", "ENOENT", "EMFILE", "ENOMEM", "EADDRINUSE"].includes(error?.code) ? error.code : "UNKNOWN");
    appendServerOutput("spawn error: " + (error?.code || error?.name || "UNKNOWN") + "\\n");
  });
  child.once("exit", (code, signal) => {
    serverExit = "exit:code=" + (Number.isInteger(code) ? code : "null") + ":signal=" + (/^SIG[A-Z0-9]+$/.test(signal || "") ? signal : "none");
  });
  return child;
}

/** Тестовый мастер-ключ e2e (hex-64, НЕ секрет — только для локальных наборов и CI). */
export const E2E_MASTER_KEY = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

export async function waitReady(path = "/overview") {
  for (let i = 0; i < 120; i++) {
    if (serverExit) throw new Error("Next.js завершился до readiness probe (" + serverExit + ").\\nПоследний вывод Next.js:\\n" + (serverOutput.trim() || "(пусто)"));
    try { if ((await fetch(BASE + path)).ok) return; } catch { /* ждём */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("сервер не поднялся: " + BASE + (serverExit ? " (" + serverExit + ")" : ""));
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
