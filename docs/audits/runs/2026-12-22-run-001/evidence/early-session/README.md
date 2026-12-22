# Артефакты ранней сессии аудита (2026-12-22, 09:19–09:34) — статус NOT REPRODUCIBLE

Эти файлы — HTTP-протоколы первой (ранней) сессии runtime-аудита, в которой был заявлен «межworkspace IDOR»
(идентификаторы `audit-task-a-1797931248`, workspace A = ws-9a82ad61-986 «Основное», B = ws-352c8575-fb0 «audit-ws-b»).

## Итог классификации

**Заявленный IDOR НЕ воспроизведён ни в одном из двух независимых контролируемых сценариев** run-001
(см. `../RUN_REPORT.md` §6, `../tenant-isolation.out`, `../same-user-2ws.out`): 10/10 PASS (два независимых пользователя)
и 8/8 PASS (точная реплика методики ранней сессии — один админ, две области, IDOR GET/PUT из B → 404, задача A не изменена).

## Объяснение (методическая ошибка ранней сессии)

1. `ws-list2.json` показывает `activeWorkspaceId: "default"` ПОСЛЕ переключения в A и создания B — сессия ранней сессии
   находилась в default-контексте в момент «атакующих» запросов.
2. Контролируемый прогон доказывает: создание workspace НЕ сбрасывает активный контекст
   (`same-user-2ws.out`: `ws_list_after_create_b.activeWorkspaceId = ws-a0db552b-4c8`).
3. Ранняя сессия вела HTTP-запросы через curl с jar-файлом cookie (`cookies.txt`) при многократных переключениях —
   потеря/перезапись cookie при переключениях уводит запросы в default-namespace. Задача и «атакующие» запросы
   выполнялись в ОДНОМ (default) namespace — межарендаторского пересечения не было.
4. Файлы `client-a.json` и `unauth.json` (не включены в этот каталог, сохранены в копии песочницы) — HTML-разметка
   страницы 404 Next.js, а не JSON-ответы API: ранняя сессия частично запрашивала UI-маршруты вместо API.

Поэтому артефакты классифицированы NOT REPRODUCIBLE и в реестр дефектов не внесены; сохранены здесь для прозрачности.

## Состав

| Файл | Содержимое |
|---|---|
| bootstrap.json | 200, bootstrap-админ audit-admin |
| status-after.json | /api/auth/status: mode users, unlocked |
| ws-list1.json | 1 workspace «Основное», activeWorkspaceId: default |
| switch-a.json | switch → ws-9a82ad61-986 |
| ws-create-b.json | создан workspace ws-352c8575-fb0 «audit-ws-b» |
| ws-list2.json | 2 workspace, activeWorkspaceId: **default** (ключевой артефакт) |
| switch-b.json | switch → ws-352c8575-fb0 |
| task-a.json / tasks-a.json | задача TenantA-Secret-Task создана и видна |
| task-id.txt | TID=audit-task-a-1797931248 |
| tasks-b.json | список из B-контекста СОДЕРЖИТ задачу A (противоречит контролируемым прогонам) |
| idor-b.json | GET задачи A из B вернул тело (противоречит контролируемым прогонам) |
| idor-put.json | PUT задачи A из B: title=HACKED-FROM-B (противоречит контролируемым прогонам) |
| lead-a.json | 500 «Внутренняя ошибка сервиса» на создании лида (валидация channel) |
| leads-a.json | пустой список лидов |
| csrf-test.json | 403 CSRF на чужой Origin |
| cookies.txt | jar curl-сессии (локальный тестовый сервер, сессия истекла) |
| e2e-api.log | ранняя попытка e2e api: 20 ok / 4 FAIL (3 FAIL — расхождения проверки, 1 — окружение) |
| e2e-api-minenv.log | то же при минимальном окружении |
| e2e-clean-start.log | ранняя попытка clean-start: FAIL на /api/ai/reply 503 (контракт изменился) |
| e2e-security-r4.log / r4b / r5 | ранние попытки security-наборов |
