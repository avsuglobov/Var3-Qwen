#!/usr/bin/env node
/**
 * RUN-003 PROBE — 2FA/TOTP и сессионные сценарии (область, в run-002 непроверенная).
 * Против file-драйвера (порт 3210), пользователь создан probe-file-driver.
 * Сценарии: setup → enable (валидный код) → logout → login без кода (401 totpRequired) →
 * login с неверным кодом (401) → login со свежим кодом (200) → login резервным кодом (200).
 */
import { createHmac } from "node:crypto";

const BASE_URL = process.env.PROBE_BASE_URL || "http://127.0.0.1:3210";
const LOGIN = "file-admin-run003";
const PASSWORD = "FileRun003!Adm";
const out = [];
const log = (k, v) => { out.push(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); console.log(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); };

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(s) {
  let bits = 0, value = 0; const bytes = [];
  for (const ch of s.toUpperCase()) {
    const idx = B32.indexOf(ch); if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
function totpAt(secret, timeMs = Date.now()) {
  const counter = Math.floor(timeMs / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter % 2 ** 32, 4);
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const bin = ((hmac[offset] & 127) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(bin % 1_000_000).padStart(6, "0");
}

function jar() {
  let cookie = "";
  return {
    headers() { return { "Content-Type": "application/json", Origin: BASE_URL, ...(cookie ? { Cookie: cookie } : {}) }; },
    absorb(res) {
      const sc = res.headers.get("set-cookie");
      if (sc) {
        const parts = sc.split(",").map((s) => s.split(";")[0].trim()).filter(Boolean);
        const map = {};
        for (const p of parts) { const i = p.indexOf("="); map[p.slice(0, i)] = p; }
        const e = Object.entries(map);
        if (e.length) cookie = e.map(([, v]) => v).join("; ");
      }
    }
  };
}
async function req(j, method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, { method, headers: j.headers(), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  j.absorb(res);
  let text = ""; try { text = await res.text(); } catch { /* empty */ }
  return { status: res.status, body: text.slice(0, 400) };
}

(async () => {
  log("META_base", BASE_URL);
  const u = jar();
  let r = await req(u, "POST", "/api/auth/login", { login: LOGIN, password: PASSWORD });
  log("T1_login_no2fa_status", r.status);

  r = await req(u, "GET", "/api/auth/totp");
  log("T2_totp_status_before", r.body);

  r = await req(u, "POST", "/api/auth/totp", { action: "setup" });
  log("T3_setup_status", r.status);
  const setupBody = JSON.parse(r.body || "{}");
  const secret = setupBody.secret || setupBody.totpSecret || "";
  log("T3_secret_present", Boolean(secret));
  log("T3_uri", String(setupBody.uri || setupBody.otpauth || "").slice(0, 80));

  const code1 = totpAt(secret);
  r = await req(u, "POST", "/api/auth/totp", { action: "enable", code: code1 });
  log("T4_enable_with_valid_code_status", r.status);
  const enableBody = JSON.parse(r.body || "{}");
  const backupCodes = enableBody.backupCodes || enableBody.codes || [];
  log("T4_backup_codes_issued", Array.isArray(backupCodes) ? backupCodes.length : "absent");

  // Ждём следующего 30-секундного окна, чтобы код не был «уже использован»
  const msToNext = 30000 - (Date.now() % 30000) + 1500;
  log("T5_wait_for_next_totp_window_ms", msToNext);
  await new Promise((res) => setTimeout(res, msToNext));

  const fresh = jar();
  r = await req(fresh, "POST", "/api/auth/login", { login: LOGIN, password: PASSWORD });
  log("T6_login_without_code_status", r.status);
  log("T6_login_without_code_body", r.body.slice(0, 160));
  log("T6_expectation", "401 totpRequired:true");

  const wrong = jar();
  r = await req(wrong, "POST", "/api/auth/login", { login: LOGIN, password: PASSWORD, code: "000000" });
  log("T7_login_with_wrong_code_status", r.status);
  log("T7_expectation", "401");

  const good = jar();
  const code2 = totpAt(secret);
  r = await req(good, "POST", "/api/auth/login", { login: LOGIN, password: PASSWORD, code: code2 });
  log("T8_login_with_fresh_code_status", r.status);
  log("T8_expectation", "200");

  // Резервный код (если выпущены)
  if (Array.isArray(backupCodes) && backupCodes.length) {
    const bc = jar();
    r = await req(bc, "POST", "/api/auth/login", { login: LOGIN, password: PASSWORD, code: String(backupCodes[0]) });
    log("T9_login_with_backup_code_status", r.status);
    log("T9_expectation", "200 (резервный код)");
  } else {
    log("T9_login_with_backup_code_status", "SKIPPED (коды не возвращены в теле — см. T4)");
  }

  // Отключение 2FA свежим кодом (возврат среды)
  const code3 = totpAt(secret);
  r = await req(good, "POST", "/api/auth/totp", { action: "disable", code: code3 });
  log("T10_disable_status", r.status);

  log("TOTP_PROBE_DONE", new Date().toISOString());
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.PROBE_OUT || "/tmp/probe-run003-totp.out", out.join("\n") + "\n");
  process.exit(0);
})().catch((e) => { console.error("PROBE_ERROR", e); process.exit(1); });
