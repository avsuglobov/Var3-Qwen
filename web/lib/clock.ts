const pad = (n: number): string => String(n).padStart(2, "0");

/** Время в UTC в формате ЧЧ:ММ:СС (для часов в верхней панели). */
export function formatUtc(date: Date): string {
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/** Метка текущего момента в ISO без миллисекунд — ровно 20 символов («YYYY-MM-DDTHH:MM:SSZ»), влезает в text(20).
 *  Метка хранится как есть, в местное время ПК форматируется на клиенте при отображении (formatLocalHM). */
export function nowStamp(now: Date = new Date()): string {
  return now.toISOString().slice(0, 19) + "Z";
}

const HM_FORMAT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Местное время браузера ЧЧ:ММ из метки (ISO «YYYY-MM-DDTHH:MM:SSZ» или мс-строка).
 *  Настенные «ЧЧ:ММ[:СС]» (ввод пользователя в календаре, записи старых версий) возвращаются как есть,
 *  нераспознанные строки — тоже (без падений). */
export function formatLocalHM(value: string | null | undefined): string {
  if (!value) return "";
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(value)) return value;
  const ms = /^\d{12,}$/.test(value) ? Number(value) : Date.parse(value);
  return Number.isFinite(ms) ? HM_FORMAT.format(new Date(ms)) : value;
}
