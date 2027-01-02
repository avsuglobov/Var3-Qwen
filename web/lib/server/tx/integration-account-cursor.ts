import { createHash } from "node:crypto";

export const TELEGRAM_ACCOUNT_CURSOR_KIND = "telegram:updates";
export const TELEGRAM_ACCOUNT_CURSOR_EPOCH = "telegram-update-v1";

/** Stable bounded key for an IMAP folder; raw provider folder names stay in cursor_value. */
export function imapAccountCursorKind(folder: string): string {
  const normalized = folder.trim();
  if (!normalized || normalized.length > 500) throw new Error("Invalid IMAP folder for cursor");
  return "imap:" + createHash("sha256").update(normalized,"utf8").digest("hex");
}
