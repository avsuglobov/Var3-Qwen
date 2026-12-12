/**
 * Внутренние заметки диалогов (Волна 4, Шаг 17): разбор @упоминаний коллег по логинам.
 * Логины — буквы/цифры/._- (как у учётных записей), без дублей, максимум 10 на заметку;
 * регистр приводится к нижнему — упоминания сопоставляются без учёта регистра.
 */
export function parseMentions(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/@([a-zA-Z0-9._-]{2,40})/g)) {
    const login = match[1]?.toLowerCase() ?? "";
    if (login && !found.includes(login)) found.push(login);
    if (found.length >= 10) break;
  }
  return found;
}
