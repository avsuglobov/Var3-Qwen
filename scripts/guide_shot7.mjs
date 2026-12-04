/* guide_shot7.mjs — дозачёт fig 07: публичная страница оплаты /pay/<token>. */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

const PORT = 3123;
const BASE = `http://127.0.0.1:${PORT}`;
function waitReady() {
  return new Promise(async (resolve, reject) => {
    for (let i = 0; i < 160; i++) {
      try { const r = await fetch(BASE + "/overview"); if (r.ok) return resolve(); } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    reject(new Error("сервер не поднялся"));
  });
}
const server = spawn(process.execPath, [createRequire(process.cwd() + "/web/package.json").resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PORT: String(PORT) } });
await waitReady();
const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await (mod.chromium ?? mod.default?.chromium).launch({ args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();

// реквизиты получателя (для кнопки «Я оплатил») + payToken из последнего счёта
const st = await fetch(BASE + "/api/billing/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ n: "2202 2005 1234 5678", nHolder: "IVAN IVANOV" }) }).then((r) => r.status);
const invoices = await fetch(BASE + "/api/billing/invoices").then((r) => r.json());
const list = invoices?.items ?? [];
const last = list[list.length - 1];
const token = last?.payToken; // GET уже лениво выдаёт токен каждому счёту
console.log("settings", st, "token", token ? "ok" : "нет");

await page.goto(BASE + `/pay/${token}`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: "/tmp/guide/shots/fig07.png" });
console.log("fig 7 ok");
await browser.close();
server.kill();
process.exit(0);
