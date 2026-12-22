# API / Integration — результаты (2026-12-22-run-001)

**База:** `main` @ `16d9470c` · протоколы: `evidence/e2e-api.out`, `evidence/final-probes.out`, `evidence/v1-probe2.out`, `evidence/security-probes-final.out`.

## 1. REST-контракт (session API)

`e2e/api.check.mjs` — 45 ok подряд (коллекции CRUD/batch/complete, справочники, company-profile, export/import/reset, переживание перезапуска начат). Прогон оборван на финальном шаге (kill несуществующего сервера) — **AUDIT-007**: при внешнем `BASE_URL` `startServer()` возвращает null, финализатор вызывает `server.kill()` без optional-chaining (`e2e/api.check.mjs:138`). Продуктовый контракт ошибок НЕ затронут.

Проверка «модуль отдельно работает, а совместно нет»:
- session API (cookie) и `/api/v1` (X-API-Key) пишут/читают ОДИН и тот же workspace-снимок: задача, созданная через session API, видна v1-ключу того же workspace (`v1 sees UI-written task: 200`, id в списке) — **PASS**.
- Workspace switch мгновенно влияет на чтение/запись (смена namespace `@@ws:`) — подтверждено обоими API — **PASS**.
- Публичные поверхности (`/pay`, `/api/pay`, `/api/billing/claim`, `/api/hook/*`, `/api/v1/*`) — rate-limit/CSRF-исключения согласованы между middleware и маршрутами (e2e security-r5 16 ok) — **PASS**.

## 2. Open API `/api/v1` по ключу

| Сценарий | Факт | Вердикт |
|---|---|---|
| POST `/api/api-keys {name}` (admin) | 201; тело `{ok, key{...без keyHash...}, secret:"aiws_…"}` — полный ключ ОДИН раз в `secret` | PASS |
| GET `/api/api-keys` | только prefix/метаданные, полный ключ отсутствует | PASS |
| v1 GET/POST с ключом | 200/201; id нормализуется сервером (TK-1) | PASS |
| v1 неверный/отключённый ключ | 401 `unauthorized` | PASS |
| v1 без ключа | 401 «Отсутствует API-ключ…» | PASS |
| Журнал v1 | каждая попытка: `keyPrefix/route/method/status`, префикс без секрета | PASS |
| Ключ привязан к workspace создателя | entry.workspaceId фиксируется при создании (код + контракт); runtime-проба изоляции v1-ключа между арендаторами — частично (один арендатор в прогоне) | PASS с оговоркой |

## 3. Межветочная API-совместимость

Оценка по patch-id (git cherry) и составу diff:

| Пара | Статус |
|---|---|
| `saas/product-foundation` → `architecture/w2-1-1d-e-f06-f02-implementation` (PR #122) | совместимо: architecture-ветка полностью в main; конфликтных файлов нет (main не правил context.ts/workspaces с merge-base bebc2743) |
| `saas/product-foundation` → `main` | 7 файлов, +796/−30; меняет сигнатуры context.ts (tenantId) — потребует одновременной совместимости с 76 коммитами main, не конфликтующими по файлам |
| `saas/w3-1-tenant-control-plane` → `main` (PR #123) | 128 файлов (98 маршрутов API + tenant-control-plane); main опережает ветку на **20** коммитов (merge-base 42dfb290) — риск rebase умеренный; runtime не проверялся |
| `security/ofq1-f08-repeatable-read` → `main` | 2 файла (infra/txcore/ofq1_preflight.py + тесты) — малый, самодостаточный |
| UI-fix ветки (`fix/ui-*` 2026-12-20) → `main` | 212 коммитов позади; patch-id фиксаций НЕ присутствует в main (ui-fixes живут в открытых PR) — содержательной интеграции в main нет |
| `release/verified-ui-fixes-2026-12-20` → `main` | patch-id всех фиксаций присутствует в main (git cherry: 0) — полностью интегрирована |

## 4. Выводы

1. Внутренняя интеграция API-слоя main — согласованная (два авторизационных канала, один снимок, единый workspace-контекст).
2. Основной интеграционный долг — **не в runtime, а в ветках**: группа UI-фиксов и SaaS-ветки ждут rebase/merge; содержательная ценность не доведена до main.
3. e2e-harness требует мелкого ремонта (AUDIT-002/003/007), после чего наборы снова станут gate-механикой.
