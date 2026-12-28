import { invoiceByPayToken, PAY_TOKEN_RE, readBillingBlock, formatCard, payPageMethods } from "@/lib/server/billing";
import { paymentsEnabled } from "@/lib/server/billing/yookassa";
import { publicRouteWorkspace } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { APP_NAME } from "@/lib/config";
import { ClaimButton } from "./claim-button";
import { CopyCardButton } from "./copy-card";
import { PayOnlineButton } from "./pay-online-button";
import type { Metadata } from "next";

/**
 * Публичная страница оплаты /pay/<токен> (этап 31, R4B пункт 1.4; редизайн — этап 4):
 * открывается из QR-кода счёта БЕЗ входа в приложение — её сканирует клиент.
 * Структура: шапка приложения → счёт (номер, сумма, назначение, статус-пилюля) → способы
 * оплаты. Волна 4 (Шаг 15): при подключённой ЮKassa — кнопка «Оплатить картой / СБП онлайн»
 * (редирект на подтверждение провайдера, статус обновляет вебхук); реквизиты перевода по
 * карте остаются как альтернативный способ. Статус не только цветом: в пилюле всегда слово.
 * R4B: параметр — токен счёта (32 байта base64url, 43 символа); совпадение — по
 * invoice.payToken. Любой неверный/старый идентификатор (включая внутренний id инвойса)
 * и токен не по формату — тот же экран «Счёт не найден», без различения причин. Никаких
 * данных снимка, кроме этого счёта, страница не отдаёт; оплаченные и отменённые счёта
 * показывают только статус. Реквизиты карты и флаг ЮKassa читаются в контексте workspace
 * счёта (изоляция арендаторов). Заголовки noindex/no-store для /pay/* ставит middleware.ts.
 */

export const dynamic = "force-dynamic";

/** Публичная страница не индексируется: robots noindex (плюс X-Robots-Tag из middleware). */
export const metadata: Metadata = {
  robots: { index: false, follow: false }
};

/** Статус счёта: слово в пилюле + нейтральный тон точке (цвет не единственный носитель). */
const STATUS: Record<string, { title: string; dot: string; pill: string }> = {
  sent: { title: "Ожидает оплаты", dot: "bg-muted-foreground", pill: "text-muted-foreground" },
  claimed: { title: "Оплата отмечена — ждёт подтверждения", dot: "bg-primary", pill: "text-foreground" },
  paid: { title: "Счёт оплачен", dot: "bg-status", pill: "text-foreground" },
  cancelled: { title: "Счёт отменён", dot: "bg-critical", pill: "text-muted-foreground" }
};

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const valid = PAY_TOKEN_RE.test(id);
  const invoice = valid ? ((await invoiceByPayToken(id)) ?? null) : null;
  // Реквизиты и подключение ЮKassa — секреты воркспейса счёта (изоляция арендаторов):
  // читаются в контексте workspace, к которому привязан токен счёта.
  const wsId = valid ? await publicRouteWorkspace("pay", id) : null;
  const readWs = async (): Promise<{ digits: string; holder: string; onlineReady: boolean }> => ({
    digits: readBillingBlock()?.cardNumber.replace(/\D/g, "") ?? "",
    holder: readBillingBlock()?.cardHolder ?? "",
    onlineReady: paymentsEnabled()
  });
  const ws = wsId ? await runWithWorkspace(wsId, readWs) : { digits: "", holder: "", onlineReady: false };
  const digits = ws.digits;
  const onlineReady = ws.onlineReady;
  // Способы оплаты — из pure-решения payPageMethods (см. billing.ts): requisites/online/
  // awaitingSetup. Счёт без настроенных способов (нет карты и провайдера) честно просит
  // связаться с продавцом — не мёртвая страница без объяснения.
  const methods = payPageMethods({ status: invoice?.status ?? "", digits, onlineReady });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 px-5 py-10" data-testid="pay-page">
      {/* Шапка: словесная марка приложения — клиент понимает, чей счёт открыл (имя — из lib/config) */}
      <p className="section-label">{APP_NAME}</p>

      {!valid || invoice === null ? (
        <div className="space-y-2 rounded-card border border-border bg-card p-5 shadow-sm">
          <h1 className="text-xl font-semibold">Счёт не найден</h1>
          <p className="text-sm text-muted-foreground">Проверьте ссылку из QR-кода — возможно, она повреждена или счёт был удалён.</p>
        </div>
      ) : (
        <>
          {/* Счёт: номер, сумма, назначение, статус-пилюля */}
          <div className="space-y-2">
            <p className="section-label">{invoice.number}</p>
            <h1 className="font-heading text-5xl leading-tight" data-testid="pay-amount">{invoice.amountRub.toLocaleString("ru-RU")} ₽</h1>
            <p className="text-[15px] text-foreground" data-testid="pay-purpose">{invoice.purpose}</p>
            <p className={`inline-flex items-center gap-1.5 rounded-chip border border-border bg-card px-2.5 py-1 text-xs ${STATUS[invoice.status]?.pill ?? "text-muted-foreground"}`} data-testid="pay-status">
              <span aria-hidden className={`size-2 rounded-chip ${STATUS[invoice.status]?.dot ?? "bg-muted-foreground"}`} />
              {STATUS[invoice.status]?.title ?? invoice.status}
            </p>
          </div>

          {methods.online ? (
            /* Волна 4 (Шаг 15): онлайн-оплата провайдером — кнопка ведёт на подтверждение ЮKassa */
            <div className="space-y-3 rounded-card border border-border bg-card p-4 shadow-sm" data-testid="pay-online-block">
              <p className="text-[13px] font-medium">Онлайн-оплата</p>
              <PayOnlineButton token={invoice.payToken ?? ""} />
            </div>
          ) : null}

          {methods.requisites ? (
            <div className="space-y-4 rounded-card border border-border bg-card p-4 shadow-sm" data-testid="pay-requisites">
              <p className="text-[13px] font-medium">{onlineReady ? "Альтернатива — перевод по карте" : "Реквизиты перевода"}</p>
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Номер карты получателя</p>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Мобильный: 15px — номер в одну строку рядом с кнопкой; при ещё более узком
                      экране перенос идёт только по группам цифр (пробелы formatCard), без переполнения. */}
                  <p className="font-mono min-w-0 flex-1 text-[15px] sm:text-lg tracking-wide" data-testid="pay-card">{formatCard(digits)}</p>
                  <CopyCardButton digits={digits} />
                </div>
                {ws.holder ? <p className="text-xs uppercase tracking-wide text-muted-foreground" data-testid="pay-holder">{ws.holder}</p> : null}
              </div>
              {/* Шаги перевода: нумерованный список вместо сплошного абзаца */}
              <ol className="list-inside list-decimal space-y-1 text-[13px] text-muted-foreground">
                <li>Откройте приложение банка и переведите сумму по номеру карты.</li>
                <li>Комментарий не обязателен — счёт опознаём по сумме.</li>
                <li>Вернитесь сюда и нажмите «Я оплатил» — продавец подтвердит получение денег.</li>
              </ol>
              <ClaimButton token={invoice.payToken ?? ""} disabled={invoice.status !== "sent"} />
            </div>
          ) : methods.awaitingSetup ? (
            /* Счёт ждёт оплаты, но ни карта, ни провайдер не настроены: честное пояснение
               (восстановлено поведение этапа 4/редизайна, потерянное в Волне 4 Шаге 15). */
            <p className="rounded-card border border-border bg-card p-4 text-[13px] text-muted-foreground shadow-sm" data-testid="pay-no-requisites">
              Реквизиты ещё не настроены — попросите продавца указать карту или подключить онлайн-оплату в Настройках → «Счета клиентам».
            </p>
          ) : null}

          <p className="text-xs text-muted-foreground">Ссылка из QR-кода счёта {invoice.number}</p>
        </>
      )}
    </main>
  );
}
