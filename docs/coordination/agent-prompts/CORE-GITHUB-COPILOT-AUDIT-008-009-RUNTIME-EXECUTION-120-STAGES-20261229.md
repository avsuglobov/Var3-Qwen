# GitHub Copilot — AUDIT-008 / AUDIT-009 real runtime execution (120 stages)

Date: 2026-12-29  
Repository: `avsuglobov/Var3-Qwen`  
Target source SHA: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
Historical defect SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660`  
Prior handoff: `docs/coordination/handoffs/inbox/CORE-CHATGPT-AUDIT-008-009-REAL-HTTP-PG16-PG17-EXECUTION-HANDOFF-140-STAGES-20261229.md`

## Цель

Ты работаешь как CORE-исполнитель через **GitHub Copilot Chat Agent Mode в реальном repository workspace/Codespace с терминалом**. Не повторяй source-only аудит: проверь, может ли доступная среда выполнить production-entrypoint HTTP проверки AUDIT-008/009 на двух независимых disposable PostgreSQL 16 и 17. Если это обычный Copilot Chat без checkout/shell, остановись с BLOCKED; анализ текста не является выполнением.

## Жёсткие ограничения

- Проверяй только immutable `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`; не подменяй его новым HEAD.
- Не меняй продуктовый код, тесты, fixtures, package manifests/lockfiles, CI workflows, branch protection, secrets или security semantics.
- Не ослабляй проверки; не используй production/staging/customer data. БД должны быть disposable и изолированными.
- Не создавай ветки, PR, issues, commits, tags; не делай push, merge, rebase, reset, force-push или deploy. Не запускай Copilot Coding Agent flow, который автоматически создаёт PR. Используй Copilot Chat Agent Mode в существующем workspace.
- Не меняй workflow ради ручного запуска. Generic CI не доказывает real HTTP isolation.
- Это только verification, без remediation. При воспроизведении cross-Tenant leak останови мутационные тесты.
- Если публикация в Coordination требует commit/branch/PR, не обходи запрет: верни handoff готовым Markdown artifact для координатора.
- Не печатай секреты, env values, tokens, cookies, API keys или персональные данные.

## Правила доказательств

Runtime PASS возможен только при фактической команде/запросе, exit code или HTTP status, точном SHA, версии PostgreSQL, sanitized artifact и SQL-доказательстве физического owner для проверок ownership. Исходный код, наличие скрипта, generic CI и утверждение агента не заменяют тест. Не запускалось — NOT RUN или BLOCKED. Собственная перепроверка не является независимым review.

Предыдущий handoff пометил часть runtime этапов PASS при одновременном признании, что runtime не запускался. Особо перепроверь старые этапы 088–092, 100–101, 107–110 и исправь статусы по фактам.

## 120 этапов

001. **Workspace and scope:** Подтверди, что работаешь в GitHub Copilot Chat Agent Mode внутри реального repository workspace/Codespace с терминалом.
002. **Workspace and scope:** Прочитай это задание полностью и соблюдай все ограничения.
003. **Workspace and scope:** Прочитай исходный 140-stage prompt CORE из Coordination.
004. **Workspace and scope:** Прочитай CORE 140-stage handoff и раздел 13 с замечаниями координатора.
005. **Workspace and scope:** Зафиксируй целевой SHA `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` как неизменяемую цель.
006. **Workspace and scope:** Зафиксируй исторический SHA `a31262264c97db5b0fa04ea3b80563a5a239b660` только как исторический объект.
007. **Workspace and scope:** Проверь live `main`; не подменяй целевой SHA новым HEAD.
008. **Workspace and scope:** Проверь live `Coordination` и предыдущие handoffs.
009. **Workspace and scope:** Не считай PR #136/#137 доказательством текущей runtime-изоляции.
010. **Workspace and scope:** Создай evidence manifest с SHA, средой, командами, версиями и ожидаемыми артефактами.
011. **Environment and safety:** Определи ОС, архитектуру, shell и ограничения среды.
012. **Environment and safety:** Проверь Git и его версию.
013. **Environment and safety:** Проверь Node.js и версию.
014. **Environment and safety:** Проверь npm и версию.
015. **Environment and safety:** Проверь Docker и версию, если доступен.
016. **Environment and safety:** Проверь Podman и версию, если доступен.
017. **Environment and safety:** Проверь PostgreSQL client/server binaries и версии, если доступны.
018. **Environment and safety:** Проверь loopback HTTP и доступность локальных портов.
019. **Environment and safety:** Проверь свободные ресурсы без чтения посторонних данных.
020. **Environment and safety:** Если нет checkout или терминала, остановись с BLOCKED; не имитируй выполнение.
021. **Repository checkout:** Проверь, что рабочее дерево не содержит пользовательских изменений.
022. **Repository checkout:** Получи checkout целевого SHA только разрешённым способом без изменения refs.
023. **Repository checkout:** Создай временный worktree на точном целевом SHA, если это поддерживается.
024. **Repository checkout:** Проверь полный `HEAD` SHA.
025. **Repository checkout:** Зафиксируй `git status --short` до setup.
026. **Repository checkout:** Подтверди отсутствие tracked изменений.
027. **Repository checkout:** Определи package manager по lockfile.
028. **Repository checkout:** Изучи `web/package.json` и команды tenant HTTP/AST.
029. **Repository checkout:** Изучи `web/e2e/tenant-http.check.mjs` и его требования.
030. **Repository checkout:** Изучи `scripts/core-tenant-ast-audit.mjs` и его exit semantics.
031. **Source tracing:** Изучи `core-hosted-e2e.yml` и его triggers без изменения workflow.
032. **Source tracing:** Изучи `web/lib/server/workspaces/context.ts` и ALS semantics.
033. **Source tracing:** Изучи `web/lib/server/auth.ts`: guardApi, guardTenantApi, withTenantWorkspace.
034. **Source tracing:** Изучи `web/lib/server/api-keys.ts`: guardV1, withV1, scope/revocation.
035. **Source tracing:** Изучи `web/lib/server/store.ts` и все default Workspace fallbacks.
036. **Source tracing:** Построй список Tenant routes и применяемых wrappers.
037. **Source tracing:** Построй список v1 routes и применяемых wrappers.
038. **Source tracing:** Найди wrapper bypasses, direct store calls и implicit contexts.
039. **Source tracing:** Запусти AST audit read-only, если checkout и dependencies доступны.
040. **Source tracing:** Сохрани sanitized AST stdout/stderr и exit code; если не запущен — BLOCKED.
041. **PG16 provisioning:** Подтверди возможность отдельного disposable PostgreSQL 16.
042. **PG16 provisioning:** Подними PostgreSQL 16 в изолированной среде.
043. **PG16 provisioning:** SQL-запросом подтверди major version 16.
044. **PG16 provisioning:** Создай уникальную пустую PG16 database.
045. **PG16 provisioning:** Докажи, что connection target — только disposable local instance.
046. **PG16 provisioning:** Установи зависимости строго по lockfile в изолированном checkout.
047. **PG16 provisioning:** Примени поддерживаемую проектом схему/миграции только к PG16 disposable DB.
048. **PG16 provisioning:** Сохрани sanitized migration log и exit code.
049. **PG16 provisioning:** Проверь schema readiness и версию базы.
050. **PG16 provisioning:** Создай synthetic Tenant A/B, Workspace A/B, User A/B и memberships штатными fixtures.
051. **PG16 HTTP Tenant tests:** SQL-запросом докажи различие и durable Tenant/Workspace mappings.
052. **PG16 HTTP Tenant tests:** Запиши исходные row counts и owner columns.
053. **PG16 HTTP Tenant tests:** Собери production build с PG16 configuration.
054. **PG16 HTTP Tenant tests:** Сохрани build output и exit code.
055. **PG16 HTTP Tenant tests:** Запусти реальный `next start`, не dev server и не handler напрямую.
056. **PG16 HTTP Tenant tests:** Подтверди PID/listening port и реальный health endpoint.
057. **PG16 HTTP Tenant tests:** Создай независимые authenticated sessions User A и User B.
058. **PG16 HTTP Tenant tests:** Проверь positive controls: A читает A, B читает B.
059. **PG16 HTTP Tenant tests:** Проверь direct-ID cross-Tenant read denial в обе стороны.
060. **PG16 HTTP Tenant tests:** Проверь list/count/search, writes, update/delete и SQL ownership в обе стороны.
061. **PG16 isolation and evidence:** Проверь unauthenticated и no-active-Workspace requests fail closed.
062. **PG16 isolation and evidence:** Проверь missing/invalid/stale/mismatched Workspace.
063. **PG16 isolation and evidence:** Проверь denied requests не обращаются к default Workspace.
064. **PG16 isolation and evidence:** Проверь sequential A/B HTTP interleaving.
065. **PG16 isolation and evidence:** Проверь concurrent A/B reads с correlation IDs.
066. **PG16 isolation and evidence:** Проверь concurrent A/B writes с уникальными record tags.
067. **PG16 isolation and evidence:** Повтори concurrency с зафиксированным числом итераций.
068. **PG16 isolation and evidence:** SQL-проверкой подтверди owner Tenant/Workspace для каждой записи.
069. **PG16 isolation and evidence:** Проверь notifications/outbox/audit side effects и scope, если применимо.
070. **PG16 isolation and evidence:** Сохрани sanitized HTTP/SQL/JSON evidence; останови сервер и удали только disposable PG16.
071. **PG17 provisioning and HTTP:** Подними отдельный свежий disposable PostgreSQL 17.
072. **PG17 provisioning and HTTP:** SQL-запросом подтверди major version 17.
073. **PG17 provisioning and HTTP:** Создай новую пустую изолированную PG17 database.
074. **PG17 provisioning and HTTP:** Примени схему/миграции и сохрани sanitized logs.
075. **PG17 provisioning and HTTP:** Заново создай Tenant A/B, Workspace A/B, users и memberships.
076. **PG17 provisioning and HTTP:** SQL-запросом подтверди durable distinct mappings.
077. **PG17 provisioning and HTTP:** Собери production build для PG17 и сохрани exit code.
078. **PG17 provisioning and HTTP:** Запусти production `next start` и подтверди listener.
079. **PG17 provisioning and HTTP:** Повтори A/A и B/B positive controls.
080. **PG17 provisioning and HTTP:** Повтори direct-ID, list/count/search, write, update/delete и ownership HTTP/SQL matrix.
081. **PG17 isolation and API v1:** Повтори no-Workspace, invalid-Workspace и default-fallback denial на PG17.
082. **PG17 isolation and API v1:** Повтори sequential A/B HTTP interleaving на PG17.
083. **PG17 isolation and API v1:** Повтори concurrent A/B reads/writes и зафиксируй число итераций.
084. **PG17 isolation and API v1:** SQL-проверкой подтверди ownership каждой созданной PG17 записи.
085. **PG17 isolation and API v1:** Сохрани отдельные PG17 HTTP/DB artifacts.
086. **PG17 isolation and API v1:** Найди фактические v1 route contracts и поддерживаемые synthetic fixtures.
087. **PG17 isolation and API v1:** Создай API key A, явно привязанный к Workspace A.
088. **PG17 isolation and API v1:** Создай API key B, явно привязанный к Workspace B.
089. **PG17 isolation and API v1:** Проверь positive v1 controls: ключ A только в A, ключ B только в B.
090. **PG17 isolation and API v1:** Проверь cross-Workspace read/list/mutation/delete запреты обоими ключами.
091. **API v1 negative and persistence:** Проверь missing/default Workspace-bound key denial.
092. **API v1 negative and persistence:** Проверь invalid, revoked, expired и mismatched Tenant/Workspace keys.
093. **API v1 negative and persistence:** Проверь role restrictions только на существующих v1 endpoints.
094. **API v1 negative and persistence:** Повтори v1 scope/revocation matrix на PG16 и PG17.
095. **API v1 negative and persistence:** Проверь concurrent A/B v1 requests и отсутствие ALS context bleed.
096. **API v1 negative and persistence:** SQL-проверкой проверь owner rows и last-used/audit effects.
097. **API v1 negative and persistence:** Убедись, что API key material не попал в artifacts.
098. **API v1 negative and persistence:** Если endpoint/fixture отсутствует, укажи N/A с доказательством, не выдумывай контракт.
099. **API v1 negative and persistence:** Проверь, что denied v1 requests не оставляют rows/side effects.
100. **API v1 negative and persistence:** Останови сервер и удали только disposable PG17 ресурсы.
101. **Hosted CI and reconciliation:** Найди GitHub Actions runs на точном target SHA и зафиксируй run IDs/events.
102. **Hosted CI and reconciliation:** Проверь exact head SHA каждого найденного workflow run.
103. **Hosted CI and reconciliation:** Отдели generic CI от `core-hosted-e2e` real-HTTP evidence.
104. **Hosted CI and reconciliation:** Если dedicated workflow отсутствует, укажи NOT RUN; не меняй trigger и не создавай PR.
105. **Hosted CI and reconciliation:** Проверь доступные AST, PG16, PG17 и HTTP artifacts на SHA binding.
106. **Hosted CI and reconciliation:** Сверь каждый PASS в предыдущем handoff с фактическим evidence.
107. **Hosted CI and reconciliation:** Особенно перепроверь прежние ложноположительные этапы 088–092, 100–101, 107–110.
108. **Hosted CI and reconciliation:** Исправь runtime PASS на BLOCKED/NOT RUN, если нет фактических команд и артефактов.
109. **Hosted CI and reconciliation:** Составь матрицу сценарий × PG16 × PG17 × HTTP × persisted DB.
110. **Hosted CI and reconciliation:** Составь полную route coverage matrix Tenant и v1 с unwrapped/bypass routes.
111. **Verdicts and handoff:** При cross-Tenant leak немедленно прекрати мутационные тесты и сохрани sanitized evidence.
112. **Verdicts and handoff:** Не исправляй продуктовый код в рамках задания.
113. **Verdicts and handoff:** Не ослабляй tests, assertions, security checks, required gates или authorization semantics.
114. **Verdicts and handoff:** Не создавай фиктивные PASS, CI evidence или synthetic owner approvals.
115. **Verdicts and handoff:** Попроси независимого reviewer проверить evidence, если доступен отдельный reviewer.
116. **Verdicts and handoff:** Не называй собственную повторную проверку независимой.
117. **Verdicts and handoff:** Вынеси отдельный AUDIT-008 verdict: FIXED-VERIFIED / REGRESSION / CONFIRMED / INCONCLUSIVE.
118. **Verdicts and handoff:** Вынеси отдельный AUDIT-009 verdict: FIXED-VERIFIED / REGRESSION / CONFIRMED / INCONCLUSIVE.
119. **Verdicts and handoff:** FIXED-VERIFIED допустим только при полном real HTTP + PG16 + PG17 + persisted rows + concurrency и independent review.
120. **Verdicts and handoff:** Подготовь 120 individual ledger rows, итоговый handoff и явный customer-data NO-GO/GO вывод.

## Итоговый handoff

Целевой путь: `docs/coordination/handoffs/inbox/CORE-GITHUB-COPILOT-AUDIT-008-009-RUNTIME-EXECUTION-HANDOFF-120-STAGES-20261229.md`. Создавай его только если write path уже доступен без создания ветки/PR/commit. Иначе верни полный Markdown artifact координатору. Ledger должен содержать ровно 120 индивидуальных строк, не сгруппированные диапазоны. Для каждой строки укажи статус, действие, evidence, exit code или точную причину BLOCKED/NOT RUN.

Раздели в отчёте: AUDIT-008 и AUDIT-009 verdicts; PG16 и PG17; production build + настоящий `next start` + HTTP; persisted PostgreSQL ownership; AST/TypeChecker; exact-SHA Actions runs/artifacts; independent reviewer; исправленный ledger; остаточные риски. До независимой проверки координатором статус остаётся AUDIT-008 Critical / INCONCLUSIVE, AUDIT-009 High / INCONCLUSIVE, customer-data NO-GO.
