# CORE — PR #168: восстановление PostgreSQL provisioning entrypoint

**Дата:** 2026-12-30  
**PR:** https://github.com/avsuglobov/Var3-Qwen/pull/168  
**Ветка:** `design/DESIGN-FINDING2-WS-PAY-20261229`  
**Текущий HEAD:** `302e29956eda3408c1b3fdf19ddbbba2cab6f025`  
**Статус:** `CORE HOSTED FULL PASS — TENANT/TXCORE PG16/17 + AST + QUALITY + REQUIRED GATE`

## Диагноз

Исходный HEAD `3a5be3849607860af8c29e39262b302dd33a329f` падал в CORE hosted run #52667794954:

- Tenant acceptance PG16/PG17 и TXCORE PG16/PG17 выполняли `node scripts/provision-postgres-test.mjs`;
- `working-directory: web`, следовательно относительный путь команды означает `web/scripts/provision-postgres-test.mjs`;
- на исходном PR HEAD этого файла не было (GitHub Contents API: 404);
- ошибка Node: `Cannot find module '/home/runner/work/Var3-Qwen/Var3-Qwen/web/scripts/provision-postgres-test.mjs'`.

Сравнение с CORE PR #172 подтвердило, что там entrypoint лежит именно в `web/scripts/`, команда запускается из `web`, а regression test и provisioning проходили. Однако код #168 отличается: в нём нет `pg-safe-harness.ts`, split runtime/migrator pool и использования `AIWS_PG_MIGRATION_URL`. Tenant тест #168 запускает миграции через тот же application pool и выполняет очистку созданной disposable БД. Поэтому provisioner #172 нельзя переносить буквально: разделение ролей без соответствующего изменения драйвера ломало бы миграции и тестовый контракт #168.

## Изменения в PR #168

- `.github/workflows/core-hosted-e2e.yml`: синхронизированы Tenant/TXCORE provisioning jobs с проверенной схемой CORE #172; `working-directory: web`, регрессионный тест до provisioning, явный PG16/17 matrix identity, уникальный пароль сервиса на run/attempt/PG major; required gate включает TXCORE.
- Добавлен `web/scripts/postgres-provisioning-safety.mjs`: fail-closed allowlist только для `tenant-postgres/postgres-tenancy` и `txcore-cluster/txcore-postgres`; проверка GitHub Actions identity, repository, run/attempt, loopback DSN, postgres user, database `/postgres`, порта, точного пароля и ожидаемой версии.
- Добавлен `web/scripts/provision-postgres-test.mjs`: job-local уникальная БД, проверка фактического PostgreSQL major и identity, ownership marker с единственной строкой; для Tenant создаётся отдельная БД под отдельной non-superuser runtime role-owner, что соответствует однопуловому миграционному драйверу #168; для TXCORE используется отдельная job-local DB в cluster-admin режиме.
- Добавлен `web/scripts/provision-postgres-test.test.mjs` и команда `npm run test:postgres-provisioning`. Lockfile не менялся: `pg` уже есть в зависимостях, package-lock совпадал с #172.
- После первого повторного прогона выявлен следующий TXCORE blocker: `PUBLIC` лишён CONNECT, а disposable role `app_login` не получала CONNECT. Добавлен workflow step `Grant app_login CONNECT on the isolated TXCORE database`, который проверяет postgres identity и имя БД с префиксом `aiws_t_` и выдаёт CONNECT только на эту временную БД. Регрессионный тест закрепляет наличие этого шага.

## Validation

- Первичный диагностический run #52667794954: подтверждён MODULE_NOT_FOUND на исходном HEAD.
- Промежуточный run #52683958790: Tenant PG16/17 PASS; TXCORE PG16/17 provisioning/migrations PASS, integration выявил недостающий CONNECT для app_login; required gate закономерно FAIL.
- Текущий exact-head CORE hosted run #52684357102, HEAD `302e29956eda3408c1b3fdf19ddbbba2cab6f025`:
  - Tenant acceptance PG16: PASS;
  - Tenant acceptance PG17: PASS;
  - TXCORE cluster-mutating integration PG16: PASS;
  - TXCORE cluster-mutating integration PG17: PASS;
  - AST audit: PASS;
  - Real-HTTP job: skipped согласно условию для не-CORE integration branch;
  - Full quality (typecheck/lint/colors/production build): PASS;
  - Required CORE gate: PASS.
- Run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52684357102

## Ограничения

- Не создавались новые ветки или PR.
- PR #168 остаётся draft/open/unmerged.
- Не менялись production/shared/staging базы; все PostgreSQL jobs используют job-local service container и run-owned database.
- Не выполнялся merge, force-push, deploy или history rewrite.
- CORE provisioning task completed: production build, full-quality job and required gate all passed on exact HEAD. Отдельный CI run #52684357066 имеет несвязанный failure в tests/wip.test.ts (ожидание [] для beta sections, получено supply/team); он не относится к CORE hosted acceptance и описан в PR body.
