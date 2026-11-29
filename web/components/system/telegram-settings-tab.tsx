"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  useCreateTgBot,
  useDeleteTgBot,
  useSaveTgSettings,
  useTestTgBot,
  useTgBots,
  useUpdateTgBot,
  type TgBotView,
  type TgTestResult
} from "@/lib/api/hooks";

/**
 * Вкладка «Telegram» в Настройках (этап 22): боты Bot API (токен — только маской, пустое
 * поле = «оставить сохранённый», максимум 3 — решение пользователя), интервал фонового
 * опроса (5–600 с, дефолт 10 с), «Проверить соединение» (getMe, честный результат,
 * сохраняет @username бота), фиче-флаги AI-функций (все три включены по умолчанию —
 * решение пользователя), последняя ошибка опроса. Изменения доступны администратору;
 * на сервере маршруты проверяют роль сами.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

interface BotForm {
  name: string;
  token: string;
}

const EMPTY_FORM: BotForm = { name: "", token: "" };

export function TelegramSettingsTab() {
  const botsQ = useTgBots();
  const createBot = useCreateTgBot();
  const updateBot = useUpdateTgBot();
  const deleteBot = useDeleteTgBot();
  const testBot = useTestTgBot();
  const saveSettings = useSaveTgSettings();
  const [form, setForm] = useState<BotForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [intervalSec, setIntervalSec] = useState<string>("10");
  const [feedback, setFeedback] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });
  const [testResult, setTestResult] = useState<Record<string, TgTestResult>>({});

  if (botsQ.isPending) {
    return <p className="text-[13px] text-muted-foreground" aria-busy="true">Загрузка ботов Telegram…</p>;
  }
  if (botsQ.isError) {
    return <p role="alert" className="text-[13px] text-destructive">{botsQ.error?.message ?? "Не удалось загрузить ботов Telegram"}</p>;
  }
  const state = botsQ.data;
  const intervalValue = intervalSec === "10" && !form.name ? String(state.pollIntervalSec) : intervalSec;

  const submit = (): void => {
    setFeedback({ text: editingId ? "Сохранение бота…" : "Добавление бота…", kind: "status" });
    const onError = (e: Error): void => setFeedback({ text: e.message, kind: "alert" });
    if (editingId) {
      updateBot.mutate(
        { id: editingId, patch: { name: form.name.trim(), token: form.token } },
        { onSuccess: () => { setFeedback({ text: "Бот сохранён", kind: "status" }); setForm(EMPTY_FORM); setEditingId(null); }, onError }
      );
    } else {
      createBot.mutate(
        { name: form.name.trim(), token: form.token.trim() },
        { onSuccess: () => { setFeedback({ text: "Бот добавлен — проверьте соединение", kind: "status" }); setForm(EMPTY_FORM); }, onError }
      );
    }
  };

  const startEdit = (bot: TgBotView): void => {
    setEditingId(bot.id);
    setForm({ name: bot.name, token: "" });
    setFeedback({ text: `Правка «${bot.name}» — токен пуст, останется прежний`, kind: "status" });
  };

  const runTest = (bot: TgBotView): void => {
    setFeedback({ text: `Проверка «${bot.name}»…`, kind: "status" });
    testBot.mutate(bot.id, {
      onSuccess: (res) => {
        setTestResult((prev) => ({ ...prev, [bot.id]: res }));
        setFeedback({ text: res.ok ? "Токен действует — бот отвечает" : "Проверка не пройдена — см. детали под ботом", kind: res.ok ? "status" : "alert" });
      },
      onError: (e) => setFeedback({ text: e.message, kind: "alert" })
    });
  };

  const remove = (bot: TgBotView): void => {
    deleteBot.mutate(bot.id, {
      onSuccess: () => setFeedback({ text: "Бот удалён", kind: "status" }),
      onError: (e) => setFeedback({ text: e.message, kind: "alert" })
    });
  };

  const saveInterval = (): void => {
    saveSettings.mutate(
      { pollIntervalSec: Number(intervalValue) || state.pollIntervalSec },
      {
        onSuccess: () => setFeedback({ text: `Интервал опроса сохранён: ${intervalValue} с`, kind: "status" }),
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );
  };

  const toggleFlag = (flag: "summary" | "classify" | "draft", value: boolean): void => {
    saveSettings.mutate(
      { aiFlags: { ...state.aiFlags, [flag]: value } },
      {
        onSuccess: () => setFeedback({ text: `Флаг AI сохранён: ${flag === "summary" ? "саммари" : flag === "classify" ? "классификация" : "черновик ответа"} — ${value ? "включён" : "выключен"}`, kind: "status" }),
        onError: (e) => setFeedback({ text: e.message, kind: "alert" })
      }
    );
  };

  return (
    <div className="space-y-3.5">
      {state.bots.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Ботов нет — добавьте первого: токен из @BotFather, long polling без публичного домена.</p>
      ) : (
        <ul className="space-y-2" data-testid="settings-tg-bots">
          {state.bots.map((b) => (
            <li key={b.id} className="rounded-sm border border-border p-2.5 text-[13px]" data-testid="settings-tg-bot">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium">{b.name}{b.botUsername ? ` · @${b.botUsername}` : ""}</div>
                  <div className="text-[11.5px] text-muted-foreground">Токен {b.tokenMask}</div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" data-testid={`settings-tg-test-${b.id}`} onClick={() => runTest(b)} disabled={testBot.isPending}>Проверить соединение</Button>
                  <Button size="sm" variant="secondary" data-testid={`settings-tg-edit-${b.id}`} onClick={() => startEdit(b)}>Править</Button>
                  <Button size="sm" variant="secondary" data-testid={`settings-tg-delete-${b.id}`} onClick={() => remove(b)} disabled={deleteBot.isPending}>Удалить</Button>
                </div>
              </div>
              {state.lastError[b.id] ? (
                <p role="alert" className="mt-1.5 text-[11.5px] text-destructive">Ошибка опроса: {state.lastError[b.id].message}</p>
              ) : null}
              {testResult[b.id] ? (
                <p className={testResult[b.id].ok ? "mt-1.5 text-[11.5px] text-muted-foreground" : "mt-1.5 text-[11.5px] text-destructive"} data-testid={`settings-tg-test-result-${b.id}`}>
                  {testResult[b.id].message}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11.5px] text-muted-foreground">Лимиты исходящих — 60 сообщений в час на бота, не чаще 1 сообщения в 3 секунды в один чат (решение этапа 22; сброс счётчиков — при перезапуске сервера).</p>

      <div className="space-y-2 border-t pt-3">
        <div className="section-label">{editingId ? "Правка бота" : "Новый бот"}</div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={FIELD} type="text" placeholder="Название (Бот продаж)" aria-label="Название бота" value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} data-testid="settings-tg-name" />
          <input className={FIELD} type="password" autoComplete="new-password" placeholder={editingId ? "Токен (пусто — не менять)" : "Токен бота из @BotFather"} aria-label="Токен бота" value={form.token}
            onChange={(e) => setForm((p) => ({ ...p, token: e.target.value }))} data-testid="settings-tg-token" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" data-testid="settings-tg-save" onClick={submit} disabled={createBot.isPending || updateBot.isPending}>
            {editingId ? "Сохранить бота" : "Добавить бота"}
          </Button>
          {editingId ? (
            <Button size="sm" variant="secondary" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); }}>Отмена</Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-2 border-t pt-3">
        <div className="section-label">Фоновый опрос (long polling)</div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${FIELD} w-28`} type="text" inputMode="numeric" aria-label="Интервал опроса, секунд" value={intervalValue}
            onChange={(e) => setIntervalSec(e.target.value)} data-testid="settings-tg-interval" />
          <span className="text-[12.5px] text-muted-foreground">секунд (от 5 до 600; дефолт 10)</span>
          <Button size="sm" variant="secondary" data-testid="settings-tg-interval-save" onClick={saveInterval} disabled={saveSettings.isPending}>Сохранить интервал</Button>
        </div>
        <p className="text-[11.5px] text-muted-foreground">
          Первый запуск бота ставит offset-курсор на конец очереди — накопившаяся история в CRM не заливается. Транспорт: long polling; webhook заявлен в конфигурации как задел (не реализован в этапе 22).
        </p>
      </div>

      <div className="space-y-2 border-t pt-3">
        <div className="section-label">AI-функции (фиче-флаги)</div>
        <div className="flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
          <span>Саммари сообщения</span>
          <Switch checked={state.aiFlags.summary} onCheckedChange={(v) => toggleFlag("summary", v)} label="Флаг AI: саммари" testId="settings-tg-flag-summary" />
        </div>
        <div className="flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
          <span>Классификация (спам / продажи / поддержка / другое)</span>
          <Switch checked={state.aiFlags.classify} onCheckedChange={(v) => toggleFlag("classify", v)} label="Флаг AI: классификация" testId="settings-tg-flag-classify" />
        </div>
        <div className="flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
          <span>Черновик ответа</span>
          <Switch checked={state.aiFlags.draft} onCheckedChange={(v) => toggleFlag("draft", v)} label="Флаг AI: черновик ответа" testId="settings-tg-flag-draft" />
        </div>
        <p className="text-[11.5px] text-muted-foreground">Выключенная функция честно сообщает об отключении при нажатии кнопки во вкладке «Telegram».</p>
      </div>
      {feedback.text && (
        <p role={feedback.kind === "alert" ? "alert" : "status"} className={feedback.kind === "alert" ? "text-[11.5px] text-destructive" : "text-[11.5px] text-muted-foreground"} data-testid="settings-tg-feedback">
          {feedback.text}
        </p>
      )}
    </div>
  );
}
