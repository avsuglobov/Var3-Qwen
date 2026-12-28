# CORE 180-этапная миссия — внешний блокер: GitHub App без `workflows` write-права + готовый к применению патч `core-hosted-e2e.yml`

**Дата:** 2026-12-28
**Ветка-источник:** `core/CORE-180-STAGE-MISSION-20261228` (создана от `core/P0-tenant-isolation-preparation` @ `183c471348242412a2cc4e7b6b0aa481be29f7e3`)
**Статус:** BLOCKED (внешняя блокировка) — для применения патча требуется действие владельца; остальная работа миссии не зависит от этого и продолжена.

## 1. Минимальный воспроизводитель блокировки

Агентская интеграция GitHub (GitHub App, через которую выполняются все операции этой миссии) может создавать ветки и коммитить обычные файлы (подтверждено: 4 коммита в этой ветке — docs/tests/package.json/mjs), но НЕ может изменять файлы в `.github/workflows/`:

```
PUT https://api.github.com/repos/avsuglobov/Var3-Qwen/contents/.github/workflows/core-hosted-e2e.yml
403 refusing to allow a GitHub App to create or update workflow
`.github/workflows/core-hosted-e2e.yml` without `workflows` permission
```

Это стандартная защита GitHub: Apps без разрешения «Workflows: Read and write» не могут создавать/изменять workflow-файлы ни через contents API, ни через git/trees API, ни через merge PR, содержащего такие изменения. Разрешение выдаётся только владельцем/администратором репозитория/организации на стороне установки App.

## 2. Что должен применить владелец (одно действие, два равнозначных варианта)

**Вариант A (предпочтительно):** выдать интеграции GitHub App разрешение `workflows: write` для этого репозитория (Settings → Applications / установка GitHub App → Repository access → права). После этого агент повторит операцию сам в следующей сессии.

**Вариант B:** применить приведённый ниже патч к `.github/workflows/core-hosted-e2e.yml` вручную в целевой ветке `core/P0-tenant-isolation-preparation` (или в этой же временной ветке через UI) — содержимое подготовлено и проверено агентом (YAML валиден, синтаксис шагов совпадает с существующими job'ами, пароль PG-сервиса не входит в список общеизвестных из `web/lib/server/production-config.ts`).

## 3. Назначение патча (stage O.141–150)

1. **Триггеры:** workflow `core-hosted-e2e` (AST-аудит + Tenant acceptance PG16/17 + full quality + REST E2E + required gate) сейчас срабатывает только на push в историческую ветку `core/CORE-GHA-E2E-20261228` и PR в `main`. Патч добавляет push в `core/P0-tenant-isolation-preparation` и PR в неё — обязательный acceptance начинает выполняться на точном HEAD целевой CORE-ветки (прямое требование §5 задания).
2. **Новая обязательная job `http-tenant-acceptance` (PG16/17):** production-сборка + запуск нового набора `web/e2e/tenant-http.check.mjs` (`npm run e2e:tenant-http`, уже в этой ветке) — real-HTTP двухтенантная adversarial-приёмка через настоящий `next start`: вход/switch, cross-tenant CRUD 404, подмена body/query/header/switch, v1-ключи (привязка/default/чужая/отсутствие), вебхуки, отзыв членства, параллельные A/B, перезапуск процесса, SQL-проверка физического размещения. Отчёт-артефакт `tenant-http-pg*.json`.
3. **`required-gate`** пополняется четвёртой обязательной job — ложный PASS по-прежнему невозможен (gate требует success от всех).

## 4. Точный патч (unified diff, применяется к текущему `.github/workflows/core-hosted-e2e.yml`)

```diff
diff --git a/.github/workflows/core-hosted-e2e.yml b/.github/workflows/core-hosted-e2e.yml
--- a/.github/workflows/core-hosted-e2e.yml
+++ b/.github/workflows/core-hosted-e2e.yml
@@ -1,9 +1,12 @@
 name: CORE hosted end-to-end
 on:
   push:
-    branches: ["core/CORE-GHA-E2E-20261228"]
+    # Целевая CORE-ветка интеграции (180-этапная миссия 2026-12-28) и историческая
+    # рабочая ветка r20: hosted-acceptance обязан выполняться на точном HEAD целевой ветки.
+    branches: ["core/CORE-GHA-E2E-20261228", "core/P0-tenant-isolation-preparation"]
   pull_request:
-    branches: [main]
+    # PR в main (исторически) и в целевую CORE-ветку: обязательная приёмка Tenant на PR-кандидате.
+    branches: [main, "core/P0-tenant-isolation-preparation"]
 permissions:
   contents: read
 concurrency:
@@ -229,10 +232,73 @@ jobs:
             rmdir -- "$keyring_dir"
           fi
 
+  http-tenant-acceptance:
+    name: Real-HTTP Tenant acceptance PostgreSQL ${{ matrix.pg }}
+    runs-on: ubuntu-latest
+    timeout-minutes: 35
+    strategy:
+      fail-fast: false
+      matrix:
+        pg: [16, 17]
+    services:
+      postgres:
+        image: postgres:${{ matrix.pg }}-alpine
+        env:
+          POSTGRES_USER: postgres
+          # production next start активирует assertProductionConfig: пароль не должен быть общеизвестным.
+          POSTGRES_PASSWORD: c0reTenantHttpAcc
+          POSTGRES_DB: aiws
+        ports:
+          - 5432:5432
+        options: >-
+          --health-cmd "pg_isready -U postgres -d aiws"
+          --health-interval 5s
+          --health-timeout 5s
+          --health-retries 20
+    env:
+      DATABASE_URL: postgresql://postgres:c0reTenantHttpAcc@127.0.0.1:5432/aiws
+      TEST_DATABASE_URL: postgresql://postgres:c0reTenantHttpAcc@127.0.0.1:5432/aiws
+      PORT: "3141"
+      NEXT_TELEMETRY_DISABLED: "1"
+    steps:
+      - uses: actions/checkout@v5
+        with:
+          ref: ${{ github.event.pull_request.head.sha || github.sha }}
+      - uses: actions/setup-node@v5
+        with:
+          node-version: 22
+          cache: npm
+          cache-dependency-path: web/package-lock.json
+      - name: npm ci
+        working-directory: web
+        run: npm ci
+      - name: Verify PostgreSQL major version
+        env:
+          EXPECTED_PG: ${{ matrix.pg }}
+        run: |
+          node -e "const {Client}=require('./web/node_modules/pg'); (async()=>{const c=new Client({connectionString:process.env.DATABASE_URL}); await c.connect(); const r=await c.query('show server_version_num'); const major=Math.floor(Number(r.rows[0].server_version_num)/10000); console.log('PostgreSQL',major); if(major!==Number(process.env.EXPECTED_PG)) process.exit(1); await c.end()})().catch(e=>{console.error(e);process.exit(1)})"
+      - name: Production build
+        working-directory: web
+        env:
+          AIWS_DB_DRIVER: postgres
+          NODE_ENV: production
+        run: npm run build
+      - name: Real-HTTP two-Tenant acceptance (production `next start` runtime)
+        working-directory: web
+        run: npm run e2e:tenant-http
+      - name: Upload Tenant HTTP acceptance evidence
+        if: always()
+        uses: actions/upload-artifact@v4
+        with:
+          name: tenant-http-pg${{ matrix.pg }}-${{ github.event.pull_request.head.sha || github.sha }}
+          path: web/artifacts/tenant-http-pg*.json
+          if-no-files-found: error
+          retention-days: 30
+
   required-gate:
     name: Required CORE gate (no skipped mandatory jobs)
     if: always()
-    needs: [ast-audit, tenant-postgres, full-quality]
+    needs: [ast-audit, tenant-postgres, full-quality, http-tenant-acceptance]
     runs-on: ubuntu-latest
     timeout-minutes: 5
     steps:
@@ -241,8 +309,10 @@ jobs:
           AST_RESULT: ${{ needs.ast-audit.result }}
           TENANT_PG_RESULT: ${{ needs.tenant-postgres.result }}
           QUALITY_RESULT: ${{ needs.full-quality.result }}
+          HTTP_TENANT_RESULT: ${{ needs.http-tenant-acceptance.result }}
         run: |
-          printf 'AST=%s\nTenant PostgreSQL matrix=%s\nQuality=%s\n' "$AST_RESULT" "$TENANT_PG_RESULT" "$QUALITY_RESULT"
+          printf 'AST=%s\nTenant PostgreSQL matrix=%s\nQuality=%s\nHTTP Tenant acceptance=%s\n' "$AST_RESULT" "$TENANT_PG_RESULT" "$QUALITY_RESULT" "$HTTP_TENANT_RESULT"
           test "$AST_RESULT" = success
           test "$TENANT_PG_RESULT" = success
           test "$QUALITY_RESULT" = success
+          test "$HTTP_TENANT_RESULT" = success
```

## 5. Почему PG-сервис в новой job использует пароль `c0reTenantHttpAcc`, а не `postgres`

`web/lib/server/production-config.ts::assertProductionConfig` (вызывается из `instrumentation.register` при production-старте `next start`) блокирует запуск, если `AIWS_DB_DRIVER=postgres`, `NODE_ENV=production`, а пароль в `DATABASE_URL` пуст или входит в `KNOWN_WEAK_PASSWORDS = {aiws, postgres, password, 12345678}`. Значение `c0reTenantHttpAcc` — одноразовое синтетическое, существует только внутри изолированного CI-раннера, не является секретом и не попадает в артефакты (в отчёт `tenant-http-pg*.json` пароль маскируется: `:***@`).

## 6. Проверка после применения патча владельцем

1. Push в `core/P0-tenant-isolation-preparation` → workflow «CORE hosted end-to-end» запускается (5 job-групп: ast-audit, tenant-postgres×2, full-quality, http-tenant-acceptance×2, required-gate).
2. PR из этой временной ветки в целевую → тот же набор на PR-head.
3. Артефакт `tenant-http-pg16/17-<sha>` содержит JSON-отчёт со всеми `checks: ok` и `passed == checks.length`.

## 7. Влияние на состояние миссии

- Сам набор real-HTTP приёмки (`web/e2e/tenant-http.check.mjs`, `npm run e2e:tenant-http`) уже в ветке и готов к запуску; его запуск на hosted-раннерах невозможен до применения патча — фиксируется как доказанный внешний блокер (§4.9 задания: изолировать и продолжить независимую работу).
- Обязательный CI (`ci.yml`, 4/4 jobs) от этой блокировки НЕ зависит: он срабатывает на каждый push во все ветки и выполняется на PR/merge SHA этой миссии независимо.

## 8. Переподтверждение блокировки и обновление контура (сессия продолжения, 2026-12-28)

1. **XB-1 жив:** повторная попытка этой сессией (новый токен той же App-интеграции, PUT contents на свежесозданной ветке `core/CORE-180-WORKFLOW-PATCH-20261228` от актуального HEAD `4364599e`) — идентичный ответ:
   `PUT …/contents/.github/workflows/core-hosted-e2e.yml → 403 refusing to allow a GitHub App to create or update workflow … without workflows permission`.
   Право `workflows: write` по-прежнему не выдано; варианты §2 остаются актуальными.
2. **Ветка `core/CORE-GHA-E2E-20261228` удалена владельцем** (после merge PR #161): push-триггер workflow сейчас указывает на несуществующую ветку — workflow `core-hosted-e2e` срабатывает только на PR в `main`. Применение патча §4 снова включает hosted-acceptance на целевой ветке (это дополнительный аргумент применить его как можно скорее).
3. **Скрипт приёмки доработан (PR #163, merge `dc3685da`):** добавлена фаза −1 «разогрев схемы» — до TRUNCATE скрипт один раз поднимает production-сервер, дожидается создания таблиц в каталоге PG (`to_regclass`) и останавливает процесс. Без этого фаза 0 падала на чистом сервис-контейнере job'а («relation … does not exist»: схема создаётся приложением при первом старте postgres-драйвера — `web/lib/server/storage/pg-migrations.ts`). Обещание §6 теперь исполнимо: после применения патча владельцем job `http-tenant-acceptance` реально проходит на свежей БД.
4. Патч §4 не менялся: контент workflow по-прежнему применим как есть (правки скрипта не требуют правок job-шагов).
