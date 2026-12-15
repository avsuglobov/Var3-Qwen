"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/**
 * Копирование номера карты на публичной странице оплаты (этап 4): клиенту не нужно
 * перепечатывать реквизит вручную — кнопка кладёт полный номер (только цифры, без
 * пробелов — приложение банка само форматирует ввод) в буфер обмена. Это единственная
 * интерактивная зона страницы кроме «Я оплатил»: цель нажатия 44×40, имя доступное.
 */
export function CopyCardButton({ digits }: { digits: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(digits);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "Номер карты скопирован" : "Скопировать номер карты"}
      title="Скопировать номер карты"
      data-testid="pay-copy-card"
      className="transition-ui inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm border border-border bg-card px-3 text-[13px] font-medium text-foreground hover:border-border-strong"
    >
      {copied ? <Check className="size-4 text-status" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-hidden>{copied ? "Готово" : "Копировать"}</span>
    </button>
  );
}
