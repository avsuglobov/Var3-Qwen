"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ExternalLink, RefreshCw } from "lucide-react";

/**
 * Кнопка онлайн-оплаты счёта (Волна 4, Шаг 15): POST /api/pay/<токен>/start создаёт
 * платёж ЮKassa и клиент уходит на подтверждение (карты и СБП). Возврат — на страницу
 * оплаты (return_url); статус счёта обновляет вебхук провайдера, поэтому после возврата
 * доступна кнопка «Проверить статус» (обновление страницы — честная перезагрузка данных).
 */
export function PayOnlineButton({ token, disabled }: { token: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = async (): Promise<void> => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/pay/${encodeURIComponent(token)}/start`, { method: "POST", headers: { "content-type": "application/json" } });
      const body = (await res.json().catch(() => null)) as { confirmationUrl?: string; message?: string } | null;
      if (res.ok && body?.confirmationUrl) {
        window.location.assign(body.confirmationUrl);
        return;
      }
      setError(body?.message ?? `Не удалось начать онлайн-оплату (HTTP ${res.status})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Сеть недоступна");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="pay-online">
      <Button size="sm" disabled={busy || disabled} onClick={() => void start()} data-testid="pay-online-button">
        <ExternalLink className="size-3.5" aria-hidden />
        {busy ? "Открываем оплату…" : "Оплатить картой / СБП онлайн"}
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => window.location.reload()} data-testid="pay-online-refresh">
        <RefreshCw className="size-3.5" aria-hidden />
        Проверить статус
      </Button>
      <p className="text-xs text-muted-foreground">Подтверждение оплаты — на стороне банка (ЮKassa): карта или СБП. Статус счёта обновится автоматически после подтверждения.</p>
      {error ? (
        <p role="alert" className="text-[12.5px] text-critical" data-testid="pay-online-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
