import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as profilePatch } from "@/app/api/auth/profile/route";
import { GET as statusRoute } from "@/app/api/auth/status/route";
import { POST as bootstrapRoute } from "@/app/api/auth/bootstrap/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as invoicesPost, GET as invoicesGet } from "@/app/api/billing/invoices/route";
import { GET as paymentsGet, PUT as paymentsPut } from "@/app/api/billing/payments/route";
import { POST as paymentsTestPost } from "@/app/api/billing/payments/test/route";
import { POST as payStartPost } from "@/app/api/pay/[token]/start/route";
import { POST as paymentsHookPost } from "@/app/api/hook/payments/[workspaceId]/route";
import { createSession, SESSION_COOKIE, verifySecret } from "@/lib/server/auth";
import { readAuthBlock, writeAuthBlock, writeCredentials, readCredentials } from "@/lib/server/secrets";
import { readPaymentsBlock } from "@/lib/server/billing/yookassa";
import { readAuditEntries, resetAuditLogForTests } from "@/lib/server/audit-log";
import { getServerStore } from "@/lib/server/store";
import { enterWorkspaceContext, runWithWorkspace } from "@/lib/server/workspaces/context";
import { createWorkspace } from "@/lib/server/workspaces";
import { read } from "./helpers";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 4, Шаг 15 — очистка реестра «В разработке»:
 * 1) account-profile: PATCH /api/auth/profile — email и часовой пояс учётной записи,
 *    смена пароля ТОЛЬКО с подтверждением текущего (verifySecret), прочие сессии гасятся,
 *    каждое изменение — запись аудита (security.password / member.profile.update);
 * 2) billing-external: онлайн-оплата ЮKassa — реквизиты (shopId/secretKey) только в
 *    секретах воркспейса (.data/secrets-ws/<id>.json, маски в браузере), публичный старт
 *    оплаты POST /api/pay/<токен>/start (редирект на подтверждение), вебхук
 *    POST /api/hook/payments/<workspaceId> с честной проверкой (повторный запрос платежа
 *    в API ЮKassa) автоматически закрывает счёт (paid), пишет аудит и колокольчик
 *    invoice.paid; изоляция арендаторов по workspaceId;
 * 3) support-chat: честный блок в «Справке» (без бейджа «В разработке»).
 * Вся сеть — подставной fetch; база — file-драйвер во временной папке.
 */

const STEP15_TEST_WORKSPACE = "ws-step15-test";
const STEP15_TEST_TENANT = "00000000-0000-4000-8000-000000000015";
const step15TenantState = vi.hoisted(() => ({ adminUserIds: new Set<string>() }));

vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    if (workspaceId !== "ws-step15-test" || !step15TenantState.adminUserIds.has(userId)) return null;
    return { userId, tenantId: "00000000-0000-4000-8000-000000000015", workspaceId, tenantRole: "tenant_admin", workspaceRole: "admin" };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => false)
}));

let dir = "";
let seq = 0;

beforeEach(async () => {
  seq += 1;
  step15TenantState.adminUserIds.clear();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), `aiws-step15-${seq}-`)) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext(STEP15_TEST_WORKSPACE, {
    userId: "bootstrap-admin",
    role: "admin",
    tenantId: STEP15_TEST_TENANT,
    tenantRole: "tenant_admin"
  });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} });
  resetAuditLogForTests();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_DB_DRIVER;
});

const req = (url: string, method: string, body?: unknown, cookie?: string): Request =>
  new Request("http://localhost" + url, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
const cookieOf = (res: Response): string => (res.headers.get("set-cookie") ?? "").split(";")[0];

/** Админ с сессией: bootstrap первого администратора (возвращает куку). */
async function seedAdmin(login = "admin", password = "Password123"): Promise<string> {
  const res = await bootstrapRoute(req("/api/auth/bootstrap", "POST", { login, password, password2: password }));
  expect(res.status).toBe(200);
  const cookie = cookieOf(res);
  const token = cookie.startsWith("aiws_session=") ? cookie.slice("aiws_session=".length) : "";
  const auth = readAuthBlock();
  if (auth && token) {
    const userId = auth.sessions.find((session) => session.token === token)?.userId;
    if (userId) step15TenantState.adminUserIds.add(userId);
    writeAuthBlock({
      ...auth,
      sessions: auth.sessions.map((session) =>
        session.token === token ? { ...session, workspaceId: STEP15_TEST_WORKSPACE } : session
      )
    });
  }
  return cookie;
}

/** ЮKassa-стаб: маршрут → JSON-ответ (создание и чтение платежей). */
function yookassaFetch(script: { payments?: unknown; payment?: unknown; error?: number }): typeof fetch {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (script.error) return new Response(JSON.stringify({ description: "Ошибка провайдера" }), { status: script.error });
    if (/\/v3\/payments\?limit=/.test(url)) return new Response(JSON.stringify({ items: script.payments ?? [] }), { status: 200 });
    if (/\/v3\/payments\/[^/]+$/.test(url)) return new Response(JSON.stringify(script.payment), { status: 200 });
    if (/\/v3\/payments$/.test(url)) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { id?: string };
      return new Response(JSON.stringify(script.payment ?? { id: body.id ?? "pay-stub", status: "pending", paid: false }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
}

const stub = (impl: unknown): void => void vi.stubGlobal("fetch", impl);

/* ------------------------------------------------------------------- Профиль */

describe("Волна 4, Шаг 15: профиль учётной записи (PATCH /api/auth/profile)", () => {
  it("открытый режим (демо) — честная ошибка 400: учётной записи нет", async () => {
    const res = await profilePatch(req("/api/auth/profile", "PATCH", { email: "a@b.ru" }));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("Учётная запись не создана");
  });

  it("email и часовой пояс сохраняются в учётной записи, статус их отдаёт, аудит member.profile.update", async () => {
    const cookie = await seedAdmin();
    const res = await profilePatch(req("/api/auth/profile", "PATCH", { email: "boss@firma.ru", timezone: "Europe/Moscow" }, cookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { email: string; timezone: string; profileChanged: boolean };
    expect(body).toMatchObject({ email: "boss@firma.ru", timezone: "Europe/Moscow", profileChanged: true });
    const st = (await (await statusRoute(new Request("http://localhost/api/auth/status", { headers: { cookie } }))).json()) as { user: { email?: string; timezone?: string } };
    expect(st.user).toMatchObject({ email: "boss@firma.ru", timezone: "Europe/Moscow" });
    const entries = readAuditEntries({ action: "member.profile.update" });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.summary).toContain("boss@firma.ru");
    expect(entries[0]?.summary).toContain("Europe/Moscow");
  });

  it("невалидный email и кривой часовой пояс — 400 без записи в учётную запись", async () => {
    const cookie = await seedAdmin();
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { email: "no-at-sign" }, cookie))).status).toBe(400);
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { timezone: "Super/NY/Deep/Zone" }, cookie))).status).toBe(400);
    expect(readAuthBlock()?.users[0]?.email).toBeUndefined();
  });

  it("смена пароля без текущего или с неверным текущим — 400, пароль не меняется", async () => {
    const cookie = await seedAdmin();
    const user = readAuthBlock()!.users[0]!;
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { newPassword: "NewPassword123", newPassword2: "NewPassword123" }, cookie))).status).toBe(400);
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Wrong12345", newPassword: "NewPassword123", newPassword2: "NewPassword123" }, cookie))).status).toBe(400);
    const after = readAuthBlock()!.users[0]!;
    expect(after.passHash).toBe(user.passHash);
    expect(after.passHash).not.toBeNull();
  });

  it("смена пароля: верный текущий — пароль изменён, прочие сессии погашены, аудит security.password", async () => {
    const cookie = await seedAdmin();
    // Вторая сессия того же пользователя — должна погаситься после смены пароля.
    const second = createSession(readAuthBlock()!, readAuthBlock()!.users[0]!.id);
    const res = await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Password123", newPassword: "NewPassword123", newPassword2: "NewPassword123" }, cookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { passwordChanged: boolean };
    expect(body.passwordChanged).toBe(true);
    const user = readAuthBlock()!.users[0]!;
    expect(verifySecret("NewPassword123", user.passSalt, user.passHash)).toBe(true);
    expect(verifySecret("Password123", user.passSalt, user.passHash)).toBe(false);
    // Текущая сессия жива, чужая погашена (вход по старой куке больше не открывает API).
    const st = (await (await statusRoute(new Request("http://localhost/api/auth/status", { headers: { cookie } }))).json()) as { unlocked: boolean };
    expect(st.unlocked).toBe(true);
    const stSecond = (await (await statusRoute(new Request("http://localhost/api/auth/status", { headers: { cookie: `${SESSION_COOKIE}=${second}` } }))).json()) as { unlocked: boolean };
    expect(stSecond.unlocked).toBe(false);
    const entries = readAuditEntries({ action: "security.password" });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.summary).toContain("текущий подтверждён");
    // В аудите нет ни старого, ни нового пароля.
    expect(JSON.stringify(entries)).not.toContain("Password123");
  });

  it("новый пароль = текущему или несовпадающее подтверждение — 400; слабый пароль — 400", async () => {
    const cookie = await seedAdmin();
    const same = await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Password123", newPassword: "Password123", newPassword2: "Password123" }, cookie));
    expect(same.status).toBe(400);
    expect(JSON.stringify(await same.json())).toContain("совпадает с текущим");
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Password123", newPassword: "NewPassword123", newPassword2: "Other12345" }, cookie))).status).toBe(400);
    expect((await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Password123", newPassword: "newpassword", newPassword2: "newpassword" }, cookie))).status).toBe(400);
  });

  it("вход по новому паролю работает после смены", async () => {
    const cookie = await seedAdmin();
    await profilePatch(req("/api/auth/profile", "PATCH", { currentPassword: "Password123", newPassword: "NewPassword123", newPassword2: "NewPassword123" }, cookie));
    const login = await loginPost(req("/api/auth/login", "POST", { login: "admin", password: "NewPassword123" }));
    expect(login.status).toBe(200);
  });
});

/* ------------------------------------------ Онлайн-оплата ЮKassa: подключение */

describe("Волна 4, Шаг 15: подключение ЮKassa (GET/PUT /api/billing/payments)", () => {
  it("без подключения — configured:false; GET не содержит секретного ключа", async () => {
    const res = await paymentsGet(req("/api/billing/payments", "GET"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { configured: boolean; secretKeyMask: string; webhookPath: string };
    expect(body.configured).toBe(false);
    expect(body.secretKeyMask).toBe("");
    expect(body.webhookPath).toBe(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`);
    expect(JSON.stringify(body)).not.toContain("test-secret");
  });

  it("PUT валидирует shopId и secretKey; сохранённый ключ остаётся выключенным и в браузере только маска", async () => {
    const cookie = await seedAdmin();
    expect((await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "abc", secretKey: "test-secret-123456" }, cookie))).status).toBe(400);
    expect((await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "short" }, cookie))).status).toBe(400);
    const res = await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { configured: boolean; enabled: boolean; secretKeyMask: string };
    expect(body).toMatchObject({ configured: true, enabled: false, secretKeyMask: "••••3456" });
    // Полный ключ — только в секретах воркспейса, не в ответе.
    expect(JSON.stringify(body)).not.toContain("test-secret-123456");
    const block = readPaymentsBlock();
    expect(block).toMatchObject({ provider: "yookassa", shopId: "123456", secretKey: "test-secret-123456", enabled: false });
    const entries = readAuditEntries({ action: "billing.provider.update" });
    expect(entries[0]?.summary).toContain("••••3456");
    expect(JSON.stringify(entries)).not.toContain("test-secret-123456");
  });

  it("включение/выключение приёма отдельным PUT {enabled:true}; без реквизитов — 400", async () => {
    const cookie = await seedAdmin();
    expect((await paymentsPut(req("/api/billing/payments", "PUT", { enabled: true }, cookie))).status).toBe(400);
    await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    const res = await paymentsPut(req("/api/billing/payments", "PUT", { enabled: true }, cookie));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { enabled: boolean };
    expect(body.enabled).toBe(true);
  });

  it("«Проверить связь»: настоящий запрос GET /v3/payments?limit=1 — ok и честная ошибка с lastError", async () => {
    const cookie = await seedAdmin();
    expect((await paymentsTestPost(req("/api/billing/payments/test", "POST", undefined, cookie))).status).toBe(400);
    await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    stub(yookassaFetch({ payments: [] }));
    const ok = await paymentsTestPost(req("/api/billing/payments/test", "POST", undefined, cookie));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { ok: boolean }).ok).toBe(true);

    // Сеть недоступна — честный 502 и lastError в блоке (показывается в UI).
    stub(vi.fn(async () => {
      throw new Error("dial tcp: connection refused");
    }) as unknown as typeof fetch);
    const fail = await paymentsTestPost(req("/api/billing/payments/test", "POST", undefined, cookie));
    expect(fail.status).toBe(502);
    const body = (await fail.json()) as { ok: boolean; message: string };
    expect(body.ok).toBe(false);
    expect(body.message).toContain("Сеть недоступна");
    expect(readPaymentsBlock()?.lastError?.message).toContain("Сеть недоступна");
  });
});

/* ------------------------------------------ Онлайн-оплата ЮKassa: старт и вебхук */

describe("Волна 4, Шаг 15: старт онлайн-оплаты со страницы /pay", () => {
  async function invoiceWithToken(): Promise<{ token: string; cookie: string }> {
    const cookie = await seedAdmin();
    const created = await invoicesPost(req("/api/billing/invoices", "POST", { amountRub: 12500, purpose: "Абонентская плата" }, cookie));
    expect(created.status).toBe(201);
    const invoice = (await created.json()) as { payToken: string };
    return { token: invoice.payToken, cookie };
  }

  it("без подключения ЮKassa — честный 503 «онлайн-оплата не подключена»", async () => {
    const { token } = await invoiceWithToken();
    const res = await payStartPost(req(`/api/pay/${token}/start`, "POST"), { params: Promise.resolve({ token }) });
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).toContain("Онлайн-оплата не подключена");
  });

  it("с подключённой ЮKassa — платёж создан, клиент получает confirmationUrl, счёт привязан к платежу", async () => {
    const { token, cookie } = await invoiceWithToken();
    await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    await paymentsPut(req("/api/billing/payments", "PUT", { enabled: true }, cookie));
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      expect(String(input)).toBe("https://api.yookassa.ru/v3/payments");
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toContain("Basic");
      expect(headers.get("Idempotence-Key")).toBeTruthy();
      const body = JSON.parse(String(init?.body ?? "{}")) as { amount: { value: string }; metadata: Record<string, string>; confirmation: { return_url: string } };
      expect(body.amount).toEqual({ value: "12500.00", currency: "RUB" });
      expect(body.metadata.invoiceToken).toBe(token);
      expect(body.confirmation.return_url).toContain(`/pay/${token}`);
      return new Response(JSON.stringify({ id: "pay-abc123", status: "pending", paid: false, confirmation: { type: "redirect", confirmation_url: "https://yoomoney.ru/checkout/payments/v2/contract?orderId=pay-abc123" } }), { status: 200 });
    }) as unknown as typeof fetch;
    stub(fetchImpl);
    const res = await payStartPost(req(`/api/pay/${token}/start`, "POST"), { params: Promise.resolve({ token }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { confirmationUrl: string };
    expect(body.confirmationUrl).toContain("yoomoney.ru");
    const invoices = (await (await invoicesGet(req("/api/billing/invoices", "GET", undefined, cookie))).json()) as { items: Array<{ payPaymentId?: string; history: Array<{ text: string }> }> };
    expect(invoices.items[0]?.payPaymentId).toBe("pay-abc123");
    expect(invoices.items[0]?.history.some((h) => h.text.includes("онлайн-оплата"))).toBe(true);
  });

  it("несуществующий токен — 404 «Счёт не найден» без различения причин", async () => {
    const res = await payStartPost(req("/api/pay/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/start", "POST"), { params: Promise.resolve({ token: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }) });
    expect(res.status).toBe(404);
  });
});

describe("Волна 4, Шаг 15: платёжный вебхук /api/hook/payments/<workspaceId>", () => {
  /** Счёт + привязка платежа (как после старта оплаты): возвращает {token, paymentId}. */
  async function setupInvoiceWithPayment(): Promise<{ token: string; paymentId: string; cookie: string }> {
    const cookie = await seedAdmin();
    const created = await invoicesPost(req("/api/billing/invoices", "POST", { amountRub: 3000, purpose: "Настройка" }, cookie));
    const invoice = (await created.json()) as { payToken: string; id: string };
    const paymentId = "pay-webhook1";
    await getServerStore().api.invoices.update(invoice.id, { payPaymentId: paymentId });
    // Реквизиты ЮKassa подключены и включены — иначе вебхук честно отвечает 404 «не подключена».
    await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    await paymentsPut(req("/api/billing/payments", "PUT", { enabled: true }, cookie));
    return { token: invoice.payToken, paymentId, cookie };
  }

  const notification = (paymentId: string, token: string, value = "3000.00"): unknown => ({
    type: "notification",
    event: "payment.succeeded",
    object: { id: paymentId, status: "succeeded", paid: true, amount: { value, currency: "RUB" }, metadata: { invoiceToken: token } }
  });

  it("успешный вебхук: счёт автоматически в paid, история, аудит billing.payment и колокольчик invoice.paid", async () => {
    const { token, paymentId, cookie } = await setupInvoiceWithPayment();
    stub(yookassaFetch({ payment: { id: paymentId, status: "succeeded", paid: true, amount: { value: "3000.00", currency: "RUB" } } }));
    const res = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { applied: boolean; number: string };
    expect(body).toMatchObject({ applied: true, number: "INV-0001" });
    const invoices = (await (await invoicesGet(req("/api/billing/invoices", "GET", undefined, cookie))).json()) as { items: Array<{ status: string; paidAt?: string; history: Array<{ text: string }> }> };
    expect(invoices.items[0]?.status).toBe("paid");
    expect(invoices.items[0]?.paidAt).toBeTruthy();
    expect(invoices.items[0]?.history.some((h) => h.text.includes("ЮKassa"))).toBe(true);
    expect(readAuditEntries({ action: "billing.payment" })[0]?.summary).toContain("INV-0001");
    const notes = await getServerStore().api.notifications.list();
    const paidNote = notes.find((n) => n.type === "invoice.paid");
    expect(paidNote?.text).toContain("INV-0001");
    expect(paidNote?.roles).toEqual(["admin", "manager"]);
  });

  it("проверка повторным запросом: платёж из API не succeeded или сумма не совпадает — счёт не меняется", async () => {
    const { token, paymentId } = await setupInvoiceWithPayment();
    stub(yookassaFetch({ payment: { id: paymentId, status: "pending", paid: false, amount: { value: "3000.00", currency: "RUB" } } }));
    const res = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { applied: boolean }).applied).toBe(false);
    stub(yookassaFetch({ payment: { id: paymentId, status: "succeeded", paid: true, amount: { value: "1.00", currency: "RUB" } } }));
    const wrongAmount = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(((await wrongAmount.json()) as { applied: boolean }).applied).toBe(false);
    expect(((await getServerStore().api.invoices.list())[0] as { status: string }).status).toBe("sent");
  });

  it("платёж не связан со счётом (чужой payment.id) — 400; сбой проверки через API — 502", async () => {
    const { token } = await setupInvoiceWithPayment();
    stub(yookassaFetch({ payment: { id: "pay-OTHER", status: "succeeded", paid: true, amount: { value: "3000.00", currency: "RUB" } } }));
    const res = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification("pay-OTHER", token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(res.status).toBe(400);
    stub(vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch);
    const fail = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification("pay-webhook1", token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(fail.status).toBe(502);
    expect(((await getServerStore().api.invoices.list())[0] as { status: string }).status).toBe("sent");
  });

  it("повторная доставка идемпотентна: уже оплаченный счёт — 200 {applied:false} без дублей в истории", async () => {
    const { token, paymentId } = await setupInvoiceWithPayment();
    stub(yookassaFetch({ payment: { id: paymentId, status: "succeeded", paid: true, amount: { value: "3000.00", currency: "RUB" } } }));
    await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    const notesBefore = (await getServerStore().api.notifications.list()).filter((n) => n.type === "invoice.paid").length;
    const again = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { applied: boolean }).applied).toBe(false);
    const notesAfter = (await getServerStore().api.notifications.list()).filter((n) => n.type === "invoice.paid").length;
    expect(notesAfter).toBe(notesBefore);
    const inv = (await getServerStore().api.invoices.list())[0];
    expect(inv.history.filter((h) => h.text.includes("ЮKassa"))).toHaveLength(1);
  });

  it("изоляция арендаторов: реквизиты и счёт workspace A не видны workspace B; кривой workspace — 404", async () => {
    const { token, paymentId } = await setupInvoiceWithPayment();
    const wsA = await createWorkspace("Альфа Оплаты", { userId: "user-a", role: "admin" });
    // Реквизиты сохранены в тестовом workspace — в контексте A их нет (наследования секретов нет).
    await runWithWorkspace(wsA.id, async () => {
      expect(readPaymentsBlock()).toBeNull();
    });
    stub(yookassaFetch({ payment: { id: paymentId, status: "succeeded", paid: true, amount: { value: "3000.00", currency: "RUB" } } }));
    // Вебхук чужого workspace не находит счёт по токену (токен привязан к тестовому workspace) — 404.
    const resB = await paymentsHookPost(req(`/api/hook/payments/${wsA.id}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: wsA.id }) });
    expect(resB.status).toBe(404);
    // В своём workspace вебхук работает (счёт тестового workspace — в его контексте).
    const res = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(res.status).toBe(200);
    const bad = await paymentsHookPost(req("/api/hook/payments/Некорректный@ws", "POST", notification(paymentId, token)), { params: Promise.resolve({ workspaceId: "Некорректный@ws" }) });
    expect(bad.status).toBe(404);
  });

  it("без JSON/без id платежа — 400; реквизитов нет — 404", async () => {
    await seedAdmin();
    const noJson = await paymentsHookPost(new Request(`http://localhost/api/hook/payments/${STEP15_TEST_WORKSPACE}`, { method: "POST", body: "не-json", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(noJson.status).toBe(400);
    const noId = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", { event: "payment.succeeded", object: {} }), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(noId.status).toBe(400);
    const noBlock = await paymentsHookPost(req(`/api/hook/payments/${STEP15_TEST_WORKSPACE}`, "POST", { event: "payment.succeeded", object: { id: "pay-x", metadata: { invoiceToken: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" } } }), { params: Promise.resolve({ workspaceId: STEP15_TEST_WORKSPACE }) });
    expect(noBlock.status).toBe(404);
  });
});

/* ------------------------------------------------------- Честные блоки UI */

describe("Волна 4, Шаг 15: честный блок поддержки и секция ЮKassa в UI", () => {
  it("«Справка»: блок поддержки описывает работу через каналы, бейджа «В разработке» нет", () => {
    const view = read("components/system/help-view.tsx");
    expect(view).toContain('data-testid="help-support-chat"');
    expect(view).toContain("Поддержка — через ваши каналы");
    expect(view).not.toContain('wipItem("support-chat")');
    expect(view).not.toContain("Чат с поддержкой");
  });

  it("«Счета клиентам»: секция ЮKassa с маской, проверкой связи и вебхуком; кнопка онлайн-оплаты на /pay", () => {
    const tab = read("components/system/billing-settings-tab.tsx");
    for (const testId of ["billing-payments", "billing-payments-save", "billing-payments-test", "billing-payments-toggle", "billing-payments-webhook"]) {
      expect(tab).toContain(testId);
    }
    const page = read("app/pay/[id]/page.tsx");
    expect(page).toContain('data-testid="pay-online-block"');
    expect(page).toContain("PayOnlineButton");
    const button = read("app/pay/[id]/pay-online-button.tsx");
    expect(button).toContain("Оплатить картой / СБП онлайн");
    expect(button).toContain("/start");
  });

  it("секреты воркспейса: блок payments пишется в secrets-ws/<workspaceId>.json (изоляция по файлу)", async () => {
    const cookie = await seedAdmin();
    await paymentsPut(req("/api/billing/payments", "PUT", { shopId: "123456", secretKey: "test-secret-123456" }, cookie));
    const wsFile = path.join(dir, "secrets-ws", `${STEP15_TEST_WORKSPACE}.json`);
    const flatFile = path.join(dir, "secrets.json");
    // Файл секретов шифруется конвертом AES-256-GCM: открытого ключа на диске нет ни в одном файле.
    for (const file of [wsFile, flatFile]) {
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, "utf8");
        expect(raw).not.toContain("test-secret-123456");
      }
    }
    // Блок читается только в контексте своего workspace.
    const ws = await createWorkspace("Другая компания", { userId: "user-a", role: "admin" });
    await runWithWorkspace(ws.id, async () => {
      expect(readPaymentsBlock()).toBeNull();
    });
    expect(runWithWorkspace(STEP15_TEST_WORKSPACE, () => readCredentials().payments?.shopId)).toBe("123456");
  });
});
