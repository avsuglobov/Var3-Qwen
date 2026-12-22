/* security-r4.check.mjs — R4A, блок 1 (часть A): код установки первого администратора,
   резервные коды 2FA (одноразовость) и блокировка входа по паре «логин + IP».
   Поднимает собственный сервер с AIWS_REQUIRE_SETUP_CODE=1 на чистом .data (код установки
   читается из консоли сервера, как в Docker через `docker compose logs app`).
   TOTP-коды для включения 2FA считаются локально (node:crypto, без новых зависимостей).
   Запуск: npm run build && npm run e2e:security-r4 */
import { rmSync, mkdtempSync, existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import { reporter } from "./lib/harness.mjs";

const { check, done } = reporter();
const PORT = 3121;
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

/* ---------- локальный TOTP (RFC 6238, HMAC-SHA1, шаг 30 с) без внешних пакетов */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32decode(s) {
  let bits = 0, v = 0;
  const out = [];
  for (const c of s.toUpperCase()) {
    const i = B32.indexOf(c);
    if (i < 0) continue;
    v = (v << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function totpNow(secret) {
  const key = b32decode(secret);
  const counter = Math.floor(Date.now() / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const h = createHmac("sha1", key).update(buf).digest();
  const off = h[h.length - 1] & 15;
  const code = (((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]) % 1e6;
  return String(code).padStart(6, "0");
}

const post = (p, body, headers = {}) => fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (p, headers = {}) => fetch(BASE + p, { headers });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startFresh() {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "aiws-r4-e2e-"));
  const require_ = createRequire(import.meta.url);
  const child = spawn(process.execPath, [require_.resolve("next/dist/bin/next"), "start", "-p", String(PORT)], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, AIWS_DATA_DIR: dataDir, AIWS_DB_DRIVER: "file", AIWS_REQUIRE_SETUP_CODE: "1", AIWS_DEBUG: "1", AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", NEXT_TELEMETRY_DISABLED: "1" }
  });
  const logs = [];
  child.stdout.on("data", (d) => logs.push(String(d)));
  child.stderr.on("data", (d) => logs.push(String(d)));
  // Ждём готовности API; код установки к этому моменту уже напечатан.
  let ready = false;
  for (let i = 0; i < 120 && !ready; i += 1) {
    try {
      const res = await get("/api/auth/status");
      if (res.status === 200) ready = true;
    } catch { /* сервер ещё поднимается */ }
    if (!ready) await sleep(500);
  }
  const setupCode = (logs.join("").match(/Код установки для создания первого администратора: ([A-Z0-9]{4}-[A-Z0-9]{4})/) ?? [])[1] ?? null;
  return { child, dataDir, setupCode, logs };
}

async function main() {
  const require_ = createRequire(import.meta.url);
  const nextBin = require_.resolve("next/dist/bin/next");
  void nextBin;
  let server = await startFresh();
  try {
    if (!server.setupCode) throw new Error("код установки не найден в логах сервера:\n" + server.logs.join(""));

    // ---------- фаза 1: ограничение частоты проверки кода установки
    let res = await get("/api/auth/status");
    let body = await res.json();
    check("статус свежей установки: mode open, setupCodeRequired=true", body.mode === "open" && body.setupCodeRequired === true);
    check("файл .data/setup-token существует", existsSync(path.join(server.dataDir, "setup-token")));
    const tokenFile = readFileSync(path.join(server.dataDir, "setup-token"), "utf8").trim();
    check("код в файле совпадает с напечатанным в консоль", tokenFile === server.setupCode);
    for (let i = 0; i < 5; i += 1) {
      const r = await post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", setupCode: "AAAA-BBBB" });
      check(`неверный код установки: 400 (попытка ${i + 1})`, r.status === 400);
    }
    const sixth = await post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", setupCode: "AAAA-BBBB" });
    check("6-я проверка кода в минуту: 429 rate_limit", sixth.status === 429);
  } finally {
    server.child.kill("SIGKILL");
    rmSync(server.dataDir, { recursive: true, force: true });
  }

  // ---------- фаза 2: bootstrap по коду, одноразовость, резервные коды 2FA
  server = await startFresh();
  try {
    const bootOk = await post("/api/auth/bootstrap", { login: "admin", password: "Password123", password2: "Password123", setupCode: server.setupCode });
    check("bootstrap с верным кодом: 200 и сессия админа", bootOk.status === 200);
    const cookie = (bootOk.headers.get("set-cookie") ?? "").split(";")[0];
    const after = await (await get("/api/auth/status")).json();
    check("после создания администратора код погашен: setupCodeRequired=false", after.setupCodeRequired === false && after.mode === "users");
    check("файл setup-token удалён", !existsSync(path.join(server.dataDir, "setup-token")));

    // 2FA: setup → enable (код из аутентификатора) → выпуск резервных кодов
    const setup = await (await post("/api/auth/totp", { action: "setup" }, { cookie })).json();
    const enableRes = await post("/api/auth/totp", { action: "enable", code: totpNow(setup.secret) }, { cookie });
    const enableBody = await enableRes.json();
    const codes = enableBody.codes ?? [];
    check("2FA включена, выпущено 10 резервных кодов формата xxxxx-xxxxx", enableRes.status === 200 && codes.length === 10);
    check("формата xxxxx-xxxxx и ровно 10", codes.length === 10 && codes.every((c) => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(c)));

    // Вход по резервному коду — один раз
    const first = await post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, { "x-forwarded-for": "10.9.9.9" });
    check("вход по резервному коду: 200", first.status === 200);
    const second = await post("/api/auth/login", { login: "admin", password: "Password123", code: codes[0] }, { "x-forwarded-for": "10.9.9.9" });
    check("тот же резервный код второй раз: 401 (погашен)", second.status === 401);
    const third = await post("/api/auth/login", { login: "admin", password: "Password123", code: codes[1] }, { "x-forwarded-for": "10.9.9.9" });
    check("другой резервный код того же выпуска: 200", third.status === 200);
    const screen = await (await post("/api/auth/login", { login: "admin", password: "Password123" })).json();
    check("подсказка на входе: «код из аутентификатора или резервный код»", String(screen.message ?? "").includes("резервный код"));

    // ---------- фаза 3: блокировка по паре «логин + IP», алерт перебора
    await post("/api/auth/logout", {}, { cookie: (third.headers.get("set-cookie") ?? "").split(";")[0] }).catch(() => {});
    // 5 неудач с адреса A → блокировка пары
    for (let i = 0; i < 5; i += 1) await post("/api/auth/login", { login: "admin", password: "Wrong999999" }, { "x-forwarded-for": "203.0.113.7" });
    const blockedA = await (await post("/api/auth/login", { login: "admin", password: "Password123" }, { "x-forwarded-for": "203.0.113.7" })).json();
    check("5 неудач с одного IP: пара заблокирована даже с верным паролем", String(blockedA.message ?? "").includes("заблокирован"));
    const fromB = await post("/api/auth/login", { login: "admin", password: "Wrong999999" }, { "x-forwarded-for": "198.51.100.9" });
    check("с другого адреса тот же логин не заблокирован: 401 без блокировки", fromB.status === 401 && !String((await fromB.json()).message ?? "").includes("заблокирован"));
    // Перебор с трёх адресов (2 неудачи на пару — без блокировки) → событие в журнале
    for (const ip of ["198.51.100.9", "198.51.100.10", "198.51.100.11"]) {
      await post("/api/auth/login", { login: "admin", password: "Wrong999999" }, { "x-forwarded-for": ip });
    }
    const adminCookie = (first.headers.get("set-cookie") ?? "").split(";")[0];
    // This E2E server intentionally uses the file driver without a Tenant enrollment.
    // The global account session must not read the Tenant-protected event center.
    const eventsRes = await get("/api/events", { cookie: adminCookie });
    check("сессия без Workspace не читает Tenant event center: 403", eventsRes.status === 403);
    // Verify persistence directly, rather than weakening guardTenantApi or manufacturing
    // an approved Tenant mapping in the default compatibility namespace.
    const dbMap = JSON.parse(readFileSync(path.join(server.dataDir, "db.json"), "utf8"));
    const snapshot = JSON.parse(dbMap["aiws-db-v2"] ?? "{}");
    const notifications = Array.isArray(snapshot.NOTIFICATIONS) ? snapshot.NOTIFICATIONS : [];
    const alert = notifications.find((item) => item.type === "auth.bruteforce" && String(item.text ?? "").includes("неудачных попыток"));
    check("алерт о распределённом переборе сохранён в хранилище", Boolean(alert));
  } finally {
    server.child.kill("SIGKILL");
    rmSync(server.dataDir, { recursive: true, force: true });
  }
  done();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
