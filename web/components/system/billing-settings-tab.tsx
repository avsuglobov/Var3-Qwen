"use client";

import { Check, Copy, ExternalLink, Plus, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useBillingSettings, useCreateInvoice, useInvoices, useLeads, useSaveBillingSettings, useUpdateInvoice, type BillingSettings } from "@/lib/api/hooks";
import type { Invoice } from "@/lib/schemas";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Вкладка «Счета клиентам» (этап 31; до блока 3.3 — «Биллинг»): реквизиты карты владельца и счета. Это честная заглушка до
 * подключения внешнего сервиса выставления счетов (решение этапа 7): оплата — ручной перевод по номеру
 * карты. Владелец указывает карту (хранится в secrets.json, в браузер уходит только маска),
 * выставляет счёт и делится QR-кодом; клиент по ссылке /pay/<id> видит реквизиты и отмечает
 * «Я оплатил», владелец подтверждает. Номер карты на публичной странице — реквизит перевода.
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

  if (settingsQ.isLoading || invoicesQ.isLoading) {
    return <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-10 w-3/5" /></div>;
  }
  if (settingsQ.isError || invoicesQ.isError) {
    const err = settingsQ.isError ? settingsQ.error : invoicesQ.error;
    return <ErrorState message={"Счета клиентам не загрузились: " + (err?.message ?? "ошибка")} onRetry={() => { void settingsQ.refetch(); void invoicesQ.refetch(); }} />;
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
        <p className="text-sm font-medium">Счета клиентам — оплата переводом по карте</p>
        <p className="text-xs text-muted-foreground">
          Временная заглушка до подключения внешнего сервиса выставления счетов: счёт выставляется здесь, клиент переводит деньги
          по номеру карты и отмечает «Я оплатил» на странице оплаты, вы подтверждаете получение. Автосписаний нет —
          статус меняет человек.
        </p>
      </div>

      {feedback ? <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="billing-feedback">{feedback}</p> : null}
      {error ? <p role="alert" aria-live="polite" className="text-[12.5px] text-critical" data-testid="billing-error">{error}</p> : null}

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
        <p className="text-[12.5px] text-critical" role="note" data-testid="billing-old-links-warning">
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
                <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{inv.purpose}{inv.leadId ? ` · лид ${inv.leadId}` : ""}</span>
                <Badge variant="outline" className="text-xs" data-testid="billing-invoice-status">{STATUS_LABEL[inv.status]}</Badge>
                {inv.status === "sent" || inv.status === "claimed" ? (
                  /* Этап 2: действия строки счёта — отдельной строкой на мобильной ширине
                     (выровнены по левому краю), в одну линию с реквизитами от sm и выше. */
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
                    <Button variant="secondary" size="sm" onClick={() => { setQrFor(inv); setCopied(false); }} data-testid={`billing-qr-${inv.number}`}>QR</Button>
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
          <div className="max-w-sm space-y-3 rounded-sm border border-border bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{qrFor.number} · {fmtRub(qrFor.amountRub)}</p>
              <Button variant="ghost" size="sm" aria-label="Закрыть" onClick={() => setQrFor(null)} data-testid="billing-qr-close"><X className="size-4" aria-hidden /></Button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/billing/invoices/${encodeURIComponent(qrFor.id)}/qr`} alt={`QR-код счёта ${qrFor.number}`} className="mx-auto h-56 w-56" data-testid="billing-qr-img" />
            <p className="text-xs text-muted-foreground">Клиент сканирует QR — откроется страница оплаты с реквизитами и кнопкой «Я оплатил».</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded-sm bg-card px-2 py-1.5 text-xs" data-testid="billing-qr-link">{payUrl(qrFor)}</code>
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
