"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * Плашка «Вы работаете локально» (Волна 6, Шаг 22): в карточках настройки вебхуков
 * (Telegram, ВКонтакте, Авито, ЮKassa) напоминает, что внешние системы не достучаются до
 * localhost, и предлагает поднять HTTPS-туннель (например, cloudflared) и вставить
 * публичный URL в настройки. Определяется по window.location.hostname — если приложение
 * открыто не с localhost (127.0.0.1, [::1], *.localhost), плашка не показывается вовсе.
 */

/** localhost-признак hostname: сам localhost, IP-петля и поддомены *.localhost. Экспортируется для юнит-тестов. */
export function isLocalHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || h.endsWith(".localhost");
}

export function LocalTunnelHint({ testId = "local-tunnel-hint" }: { testId?: string }) {
  const [local, setLocal] = useState(false);
  useEffect(() => {
    try {
      setLocal(isLocalHostname(window.location.hostname));
    } catch {
      setLocal(false);
    }
  }, []);
  if (!local) return null;
  return (
    <p
      role="note"
      className="flex flex-wrap items-start gap-1.5 rounded-sm border border-border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground"
      data-testid={testId}
    >
      <WifiOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Вы работаете локально. Для приёма реальных вебхуков запустите HTTPS-туннель (например,{" "}
        <code className="break-all rounded-sm bg-card px-1 py-0.5">npx cloudflared tunnel --url http://localhost:3000</code>) и
        вставьте публичный URL в настройки.
      </span>
    </p>
  );
}
