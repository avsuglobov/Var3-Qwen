"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Кнопка «Я оплатил» на публичной странице оплаты (этап 31, R4B): POST /api/billing/claim без входа
 * в приложение — в теле уходит токен счёта (внутренний id наружу не отдаётся). После отметки счёт переходит в «ожидает подтверждения» — финальное решение за
 * владельцем в Настройках → «Счета клиентам». Повторное нажатие безвредно (маршрут идемпотентен).
 */
export function ClaimButton({ token, disabled }: { token: string; disabled: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  const claim = async (): Promise<void> => {
    setState("busy");
    setMessage("");
    try {
      const res = await fetch("/api/billing/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: token }) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; status?: string; message?: string } | null;
      if (res.ok && body?.ok) {
        setState("done");
        setMessage("Отметка принята — продавец подтвердит получение денег. Страницу можно обновить для актуального статуса.");
        return;
      }
      setState("error");
      setMessage(body?.message ?? "Не удалось отметить оплату — попробуйте ещё раз");
    } catch {
      setState("error");
      setMessage("Сеть недоступна — проверьте соединение и попробуйте ещё раз");
    }
  };

  if (state === "done") {
    return (
      <div className="space-y-1" data-testid="pay-claim-done">
        <p className="text-sm font-medium">Спасибо, отметка принята</p>
        <p className="text-[12px] text-muted-foreground">{message}</p>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <Button onClick={() => void claim()} disabled={disabled || state === "busy"} data-testid="pay-claim-button" className="h-11 w-full text-[15px]">
        Я оплатил
      </Button>
      {state === "error" ? <p role="alert" className="text-[12px] text-critical" data-testid="pay-claim-error">{message}</p> : null}
    </div>
  );
}
