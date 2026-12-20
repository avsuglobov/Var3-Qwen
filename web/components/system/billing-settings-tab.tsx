"use client";

import { Check, Copy, ExternalLink, Plus, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LocalTunnelHint } from "@/components/system/local-tunnel-hint";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useBillingPayments, useBillingSettings, useCreateInvoice, useInvoices, useLeads, useSaveBillingPayments, useSaveBillingSettings, useTestBillingPayments, useUpdateInvoice, type BillingSettings } from "@/lib/api/hooks";
import type { Invoice } from "@/lib/schemas";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Счета клиентам» (этап 31; до блока 3.3 — «Биллинг»). Волна 4 (Шаг 15): прежняя
 * честная заглушка «внешний сервис — в разработке» закрыта — онлайн-оплата подключена
 * (ЮKassa: карты и СБП); ручной перевод по карте остаётся альтернативным способом.
 * Реквизиты карты — secrets.json воркспейса; shopId/secretKey ЮKassa — блок payments того
 * же файла секретов (шифруется AES-256-GCM целиком), в браузер — только маски.
 * Клиент по ссылке /pay/<токен> видит кнопку «Оплатить картой / СБП онлайн» (редирект
 * на подтверждение ЮKassa) или реквизиты перевода; результат подтверждает вебхук
 * POST /api/hook/payments/<workspaceId> — счёт переходит в paid без человека.
 */

const STATUS_LABEL: Record<Invoice["status"], string> = {
  sent: "Ожидает оплаты",
  claimed: "Клиент отметил оплату",
  paid: "Оплачен",
  cancelled: "Отменён"
};

function fmtRub(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} ₽`;
}

export function BillingSettingsTab() {
  const settingsQ = useBillingSettings();
  const invoicesQ = useInvoices();
  const leadsQ = useLeads();
  const paymentsQ = useBillingPayments();
  const save = useSaveBillingSettings();
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const [card, setCard] = useState("");
  const [holder, setHolder] = useState("");
  const [base, setBase] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [leadId, setLeadId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [qrFor, setQrFor] = useState<Invoice | null>(null);
  const [copied, setCopied] = useState(false);
  const [qrImageError, setQrImageError] = useState(false);

  if (settingsQ.isLoading || invoicesQ.isLoading || paymentsQ.isLoading) {
    return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-10 w-3/5" /></div>;
  }
  if (settingsQ.isError || invoicesQ.isError || paymentsQ.isError) {
    const err = settingsQ.isError ? settingsQ.error : invoicesQ.isError ? invoicesQ.error : paymentsQ.error;
    return <ErrorState message={"Счета клиентам не загрузились: " + (err?.message ?? "ошибка")} onRetry={() => { void settingsQ.refetch(); void invoicesQ.refetch(); void paymentsQ.refetch(); }} />;
  }

  const settings = settingsQ.data as BillingSettings;
  const invoices = invoicesQ.data ?? [];
  const leads = leadsQ.data ?? [];
  const payUrl = (invoice: Invoice): string => {
    const origin = settings.publicBaseUrl || (typeof window !== "undefined" ? window.location.origin : "");
    // R4B: публичная ссылка — по токену счёта (список /api/billing/invoices выдаёт payToken);
    // внутренний id на странице /pay больше не работает.
    return `${origin.replace(/\/+$/, "")}/pay/${invoice.payToken ?? ""}`;
  };

  const saveRequisites = (): void => {
    setError("");
    setFeedback("");
    save.mutate(
      { cardNumber: card, ...(holder ? { cardHolder: holder } : {}), ...(base ? { publicBaseUrl: base } : {}) },
      {
        onSuccess: (res) => {
          setCard("");
          setFeedback(`Реквизиты сохранены (${res.cardMask})`);
        },
        onError: (e) => setError(e.message)
      }
    );
  };

  const createInvoice = (): void => {
    setError("");
    setFeedback("");
    const parsed = Number.parseInt(amount, 10);
    create.mutate(
      { amountRub: Number.isFinite(parsed) ? parsed : 0, purpose, ...(leadId ? { leadId } : {}) },
      {
        onSuccess: () => {
          setAmount("");
          setPurpose("");
          setLeadId("");
          setFeedback("Счёт выставлен — QR-код готов к отправке клиенту");
        },
        onError: (e) => setError(e.message)
      }
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium">Счета клиентам — онлайн-оплата и перевод по карте</p>
        <p className="text-xs text-muted-foreground">
          Счёт выставляется здесь; клиент платит онлайн (ЮKassa: карты и СБП — счёт закрывается автоматически по вебхуку)
          или переводом по номеру карты (тогда клиент отмечает «Я оплатил», вы подтверждаете).
        </p>
      </div>

      <YookassaSection paymentsQ={paymentsQ.data ?? { configured: false, enabled: false, provider: null, shopId: "", secretKeyMask: "", webhookPath: "", lastError: null }} />

      {feedback ? <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="billing-feedback">{feedback}</p> : null}
      {error ? <p role="alert" aria-live="polite" className="text-[12.5px] text-critical-text" data-testid="billing-error">{error}</p> : null}

      <div className="space-y-2 rounded-sm border border-border p-3" data-testid="billing-requisites">
        <p className="text-[13px] font-medium">Реквизиты для оплаты</p>
        {settings.configured ? (
          <p className="text-[12px] text-muted-foreground" data-testid="billing-card-mask">Текущая карта: {settings.cardMask}{settings.cardHolder ? ` · ${settings.cardHolder}` : ""}</p>
        ) : (
          <p className="text-[12px] text-muted-foreground" data-testid="billing-card-empty">Карта не задана — счёт можно выставить, но клиент не увидит реквизиты на странице оплаты.</p>
        )}
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <input
            className={FIELD}
            placeholder="Номер карты (13–19 цифр)"
            inputMode="numeric"
            autoComplete="off"
            value={card}
            onChange={(e) => setCard(e.target.value)}
            aria-label="Номер карты получателя"
            data-testid="billing-card-input"
          />
          <input
            className={FIELD}
            placeholder="Имя владельца (для страницы оплаты)"
            value={holder}
            onChange={(e) => setHolder(e.target.value)}
            aria-label="Имя владельца карты"
            data-testid="billing-holder-input"
          />
          <input
            className={`${FIELD} sm:col-span-2`}
            placeholder="Публичный адрес приложения для QR (https://…), пусто — из адреса браузера"
            value={base}
            onChange={(e) => setBase(e.target.value)}
            aria-label="Публичный адрес приложения"
            data-testid="billing-base-input"
          />
        </div>
        <p className="text-xs text-muted-foreground">Номер хранится на сервере, вне снимка данных; в интерфейсе видна только маска.</p>
        <Button size="sm" disabled={!card || save.isPending} onClick={saveRequisites} data-testid="billing-save">Сохранить реквизиты</Button>
      </div>

      <div className="space-y-2 rounded-sm border border-border p-3" data-testid="billing-create">
        <p className="text-[13px] font-medium">Выставить счёт</p>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <input className={FIELD} placeholder="Сумма, ₽" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Сумма счёта" data-testid="billing-amount-input" />
          <select className={FIELD} value={leadId} onChange={(e) => setLeadId(e.target.value)} aria-label="Привязка к лиду" data-testid="billing-lead-select">
            <option value="">Без привязки к лиду</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <input className={`${FIELD} sm:col-span-2`} placeholder="Назначение платежа (клиент видит на странице оплаты)" value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Назначение платежа" data-testid="billing-purpose-input" />
        </div>
        <Button size="sm" disabled={!amount || !purpose || create.isPending} onClick={createInvoice} data-testid="billing-create-submit">
          <Plus className="size-3.5" aria-hidden />
          Выставить счёт
        </Button>
      </div>

      <div className="space-y-2" data-testid="billing-invoices">
        <p className="text-[13px] font-medium">Счета ({invoices.length})</p>
        {/* R5, пункт 1.3: ссылки оплаты теперь по токену счёта (256 бит); прежние ссылки вида
            /pay/INV-… клиенту больше не открываются — продавцу нужно отправить новую ссылку. */}
        <p className="text-[12.5px] text-critical-text" role="note" data-testid="billing-old-links-warning">
          Ссылки оплаты, отправленные клиентам до обновления (вида /pay/INV-…), больше не работают: страница оплаты
          теперь открывается только по защищённому токену счёта. Откройте QR нужного счёта и отправьте клиенту новую ссылку.
        </p>
        {invoices.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">Счетов пока нет — выставьте первый счёт выше.</p>
        ) : (
          <div className="space-y-1.5">
            {invoices.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center gap-2 rounded-sm border border-border px-2.5 py-2" data-testid="billing-invoice" data-status={inv.status}>
                <span className="font-mono text-[12px]" data-testid="billing-invoice-number">{inv.number}</span>
                <span className="text-[13px] font-medium">{fmtRub(inv.amountRub)}</span>
                <span className="min-w-0 flex-1 whitespace-normal break-words text-[12px] text-muted-foreground">{inv.purpose}{inv.leadId ? ` · лид ${inv.leadId}` : ""}</span>
                <Badge variant="outline" className="text-xs" data-testid="billing-invoice-status">{STATUS_LABEL[inv.status]}</Badge>
                {inv.status === "sent" || inv.status === "claimed" ? (
                  /* Этап 2: действия строки счёта — отдельной строкой на мобильной ширине
                     (выровнены по левому краю), в одну линию с реквизитами от sm и выше. */
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
                    <Button variant="secondary" size="sm" onClick={() => { setQrFor(inv); setCopied(false); setQrImageError(false); }} data-testid={`billing-qr-${inv.number}`}>QR</Button>
                    {inv.status === "claimed" ? (
                      <Button variant="secondary" size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: inv.id, status: "paid" })} data-testid={`billing-confirm-${inv.number}`}>Подтвердить оплату</Button>
                    ) : null}
                    <Button variant="ghost" size="sm" disabled={update.isPending} onClick={() => update.mutate({ id: inv.id, status: "cancelled" })} data-testid={`billing-cancel-${inv.number}`}>Отменить</Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {qrFor ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" role="dialog" aria-modal="true" aria-label={`QR-код счёта ${qrFor.number}`} data-testid="billing-qr-modal" onClick={() => setQrFor(null)}>
          <div className="max-w-sm space-y-3 rounded-sm bg-muted p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{qrFor.number} · {fmtRub(qrFor.amountRub)}</p>
              <Button variant="ghost" size="sm" aria-label="Закрыть" onClick={() => setQrFor(null)} data-testid="billing-qr-close"><X className="size-4" aria-hidden /></Button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/billing/invoices/${encodeURIComponent(qrFor.id)}/qr`} alt={`QR-код счёта ${qrFor.number}`} className="mx-auto h-56 w-56" data-testid="billing-qr-img" onError={() => setQrImageError(true)} />
            <p className="text-xs text-muted-foreground">Клиент сканирует QR — откроется страница оплаты с реквизитами и кнопкой «Я оплатил».</p>
            {qrImageError ? <p role="alert" className="text-xs text-critical-text">QR-код не загрузился. Скопируйте ссылку на оплату и отправьте её клиенту.</p> : null}
            <div className="flex items-center gap-2">
              <code tabIndex={0} aria-label="Ссылка на страницу оплаты" className="min-w-0 flex-1 overflow-x-auto rounded-sm bg-card px-2 py-1.5 text-xs" data-testid="billing-qr-link">{payUrl(qrFor)}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  try { await navigator.clipboard.writeText(payUrl(qrFor)); setCopied(true); } catch { setCopied(false); }
                }}
                data-testid="billing-copy-link"
              >
                {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                {copied ? "Скопировано" : "Ссылка"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => window.open(payUrl(qrFor), "_blank")} aria-label="Открыть страницу оплаты" data-testid="billing-open-pay">
                <ExternalLink className="size-3.5" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------------------- ЮKassa (Волна 4, Шаг 15) */

type PaymentsView = NonNullable<ReturnType<typeof useBillingPayments>["data"]>;

/**
 * Секция «Онлайн-оплата (ЮKassa)»: подключение магазина (shopId + секретный ключ — пишутся
 * в секреты воркспейса, в браузер остаётся только маска), «Проверить связь» (настоящий
 * запрос GET /v3/payments?limit=1 — без побочных эффектов), адрес вебхука для кабинета
 * ЮKassa и честный статус. Новый ключ сохраняется выключенным — включается после успешной
 * проверки связи (боевой провайдер не активируется «по умолчанию»).
 */
function YookassaSection({ paymentsQ }: { paymentsQ: PaymentsView }) {
  const save = useSaveBillingPayments();
  const test = useTestBillingPayments();
  const [shopId, setShopId] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const saveKeys = (): void => {
    setError("");
    setMessage("");
    save.mutate(
      { shopId, secretKey },
      {
        onSuccess: () => {
          setShopId("");
          setSecretKey("");
          setMessage("Реквизиты ЮKassa сохранены и выключены — проверьте связь, затем включите приём платежей");
        },
        onError: (e) => setError(e.message)
      }
    );
  };

  const toggle = (enabled: boolean): void => {
    setError("");
    setMessage("");
    save.mutate(
      { enabled },
      {
        onSuccess: () => setMessage(enabled ? "Онлайн-оплата включена — кнопка появилась на страницах счетов" : "Онлайн-оплата выключена — клиенту останется перевод по карте"),
        onError: (e) => setError(e.message)
      }
    );
  };

  const check = (): void => {
    setError("");
    setMessage("");
    test.mutate(
      undefined,
      {
        onSuccess: (res) => setMessage(res.message),
        onError: (e) => setError(e.message)
      }
    );
  };

  const webhookUrl = (): string => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin.replace(/\/+$/, "")}${paymentsQ.webhookPath}`;
  };

  return (
    <div className="space-y-2 rounded-sm border border-border p-3" data-testid="billing-payments">
      <p className="text-[13px] font-medium">Онлайн-оплата (ЮKassa — карты и СБП)</p>
      {paymentsQ.configured ? (
        <p className="text-[12px] text-muted-foreground" data-testid="billing-payments-status">
          Подключён магазин {paymentsQ.shopId}, ключ {paymentsQ.secretKeyMask}. Приём платежей {paymentsQ.enabled ? "включён" : "выключен"}.
        </p>
      ) : (
        <p className="text-[12px] text-muted-foreground" data-testid="billing-payments-empty">
          ЮKassa не подключена — кнопка онлайн-оплаты на страницах счетов не показывается, клиенту доступен перевод по карте.
        </p>
      )}
      {paymentsQ.lastError ? (
        <p className="text-[12px] text-critical-text" role="note" data-testid="billing-payments-last-error">
          Последняя ошибка провайдера: {paymentsQ.lastError.message}
        </p>
      ) : null}
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <input
          className={FIELD}
          placeholder="shopId магазина ЮKassa"
          inputMode="numeric"
          autoComplete="off"
          value={shopId}
          onChange={(e) => setShopId(e.target.value)}
          aria-label="shopId магазина ЮKassa"
          data-testid="billing-payments-shopid"
        />
        <input
          className={FIELD}
          placeholder="Секретный ключ (live или test)"
          type="password"
          autoComplete="new-password"
          value={secretKey}
          onChange={(e) => setSecretKey(e.target.value)}
          aria-label="Секретный ключ ЮKassa"
          data-testid="billing-payments-secret"
        />
      </div>
      <p className="text-xs text-muted-foreground">Ключ хранится в секретах воркспейса (файл шифруется целиком); в интерфейсе видна только маска.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!shopId || !secretKey || save.isPending} onClick={saveKeys} data-testid="billing-payments-save">
          Сохранить реквизиты
        </Button>
        {paymentsQ.configured ? (
          <>
            <Button variant="secondary" size="sm" disabled={test.isPending} onClick={check} data-testid="billing-payments-test">
              Проверить связь
            </Button>
            <Button variant={paymentsQ.enabled ? "ghost" : "secondary"} size="sm" disabled={save.isPending} onClick={() => toggle(!paymentsQ.enabled)} data-testid="billing-payments-toggle">
              {paymentsQ.enabled ? "Выключить приём" : "Включить приём"}
            </Button>
          </>
        ) : null}
      </div>
      {paymentsQ.configured ? (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Адрес вебхука для кабинета ЮKassa (HTTP-уведомления: payment.succeeded, payment.canceled):</p>
          <code className="block overflow-x-auto rounded-sm bg-card px-2 py-1.5 text-xs" data-testid="billing-payments-webhook">{webhookUrl()}</code>
          {/* Волна 6 (Шаг 22): приложение открыто с localhost — уведомления ЮKassa до него не дойдут. */}
          <LocalTunnelHint testId="billing-payments-tunnel-hint" />
        </div>
      ) : null}
      {message ? (
        <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="billing-payments-message">
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" aria-live="polite" className="text-[12.5px] text-critical-text" data-testid="billing-payments-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
