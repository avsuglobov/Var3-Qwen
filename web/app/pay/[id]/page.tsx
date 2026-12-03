import { invoiceByPayToken, PAY_TOKEN_RE, readBillingBlock, formatCard } from "@/lib/server/billing";
import { ClaimButton } from "./claim-button";
import type { Metadata } from "next";

/**
 * Публичная страница оплаты /pay/<токен> (этап 31, R4B пункт 1.4): открывается из QR-кода
 * счёта БЕЗ входа в приложение — её сканирует клиент. Показывает сумму, назначение и
 * реквизиты перевода (полный номер карты — это реквизит, который клиенту нужно ввести
 * в приложении банка) и кнопку «Я оплатил» (POST /api/billing/claim).
 * R4B: параметр — токен счёта (32 байта base64url, 43 символа); совпадение — по
 * invoice.payToken. Любой неверный/старый идентификатор (включая внутренний id инвойса)
 * и токен не по формату — тот же экран «Счёт не найден», без различения причин. Никаких
 * данных снимка, кроме этого счёта, страница не отдаёт; оплаченные и отменённые счёта
 * показывают только статус. Заголовки noindex/no-store для /pay/* ставит middleware.ts.
 */

export const dynamic = "force-dynamic";

/** Публичная страница не индексируется: robots noindex (плюс X-Robots-Tag из middleware). */
export const metadata: Metadata = {
  robots: { index: false, follow: false }
};

const STATUS_TITLE: Record<string, string> = {
  sent: "Счёт ожидает оплаты",
  claimed: "Оплата отмечена — ожидает подтверждения продавца",
  paid: "Счёт оплачен",
  cancelled: "Счёт отменён"
};

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const valid = PAY_TOKEN_RE.test(id);
  const invoice = valid ? ((await invoiceByPayToken(id)) ?? null) : null;
  const billing = readBillingBlock();
  const digits = billing ? billing.cardNumber.replace(/\D/g, "") : "";
  const payable = invoice !== null && (invoice.status === "sent" || invoice.status === "claimed") && digits.length > 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-6" data-testid="pay-page">
      {!valid || invoice === null ? (
        <>
          <h1 className="text-xl font-semibold">Счёт не найден</h1>
          <p className="text-sm text-muted-foreground">Проверьте ссылку из QR-кода — возможно, она повреждена или счёт был удалён.</p>
        </>
      ) : (
        <>
          <p className="text-[12px] uppercase tracking-wide text-muted-foreground">Счёт {invoice.number}</p>
          <h1 className="text-[28px] leading-tight" data-testid="pay-amount">{invoice.amountRub.toLocaleString("ru-RU")} ₽</h1>
          <p className="text-sm" data-testid="pay-purpose">{invoice.purpose}</p>
          <p className="text-[13px]" data-testid="pay-status">{STATUS_TITLE[invoice.status] ?? invoice.status}</p>

          {payable ? (
            <div className="space-y-3 rounded-sm border border-border p-4" data-testid="pay-requisites">
              <p className="text-[13px] font-medium">Реквизиты перевода</p>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Номер карты получателя</p>
                <p className="font-mono text-[16px] tracking-wide" data-testid="pay-card">{formatCard(digits)}</p>
                {billing?.cardHolder ? <p className="text-[12px] text-muted-foreground" data-testid="pay-holder">{billing.cardHolder}</p> : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Переведите сумму по номеру карты в приложении банка (комментарий не обязателен — счёт опознаём по сумме),
                затем нажмите «Я оплатил». Продавец подтвердит получение денег.
              </p>
              <ClaimButton token={invoice.payToken ?? ""} disabled={invoice.status !== "sent"} />
              {invoice.status === "claimed" ? <p className="text-[12px] text-muted-foreground">Вы уже отметили оплату — ждём подтверждения продавца.</p> : null}
            </div>
          ) : digits.length === 0 ? (
            <p className="rounded-sm border border-border p-3 text-[12.5px] text-muted-foreground" data-testid="pay-no-requisites">
              Реквизиты ещё не настроены — попросите продавца указать карту в Настройках → «Счета клиентам».
            </p>
          ) : null}

          <p className="text-xs text-muted-foreground">Ссылка из QR-кода счёта {invoice.number}</p>
        </>
      )}
    </main>
  );
}
