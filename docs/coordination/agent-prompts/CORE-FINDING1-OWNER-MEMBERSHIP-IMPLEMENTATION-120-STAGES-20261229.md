# CORE — FINDING-1 owner membership enforcement implementation wave — 120 stages

**Repository:** `avsuglobov/Var3-Qwen`  
**Agent:** Z.ai CORE  
**Immutable base:** `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
**Existing finding:** `docs/coordination/handoffs/inbox/CORE-FINDING1-API-KEY-OWNER-MEMBERSHIP-HANDOFF-20261229.md`  
**Finding handoff blob at task preparation:** `64f9bc7b1ae44e3318ee5d7ae532a31049ea2147`  
**Target:** `GET /api/api-keys` owner membership enforcement  
**Date:** 2026-12-29

## Mission

Implement and verify the narrowly scoped FINDING-1 remediation: the GET API-key listing must never disclose metadata for a persisted key whose owner is not currently authorized for the key-bound Workspace under the canonical durable Tenant/Workspace membership policy. Reuse trusted membership semantics, preserve Tenant Admin behavior, hide orphaned/revoked/suspended/unmapped owners, and fail closed with HTTP 503 when authoritative membership verification is unavailable. Deliver a reviewable patch and evidence; do not merge or deploy.

## Authority and execution model

The owner has requested this implementation task. You may edit product code and tests only inside an isolated temporary worktree/copy based on the immutable base SHA above. The live repository currently has no dedicated CORE feature branch; the only known branches are Coordination, main, design/UI-002-skip-link-focus and audit/full-project-main-audit-2026-12-26. **Do not create a branch, product commit, or PR.** Do not modify shared checkout or any shared branch. Return the patch as a separate artifact for coordinator review. A single documentation-only commit for a new handoff in `Coordination` is permitted only if it changes exactly that one handoff file; otherwise return the handoff as an artifact.

## Binding safety rules

- Never work against production, staging, customer data, or production credentials. PostgreSQL tests must use disposable isolated PG16 and PG17 instances.
- Preserve all auth, RBAC, Tenant/Workspace fencing, API-key hashing, API-v1 scopes, rate limits, revocation and required CI semantics.
- Do not use client-supplied Tenant/Workspace/user/role as authorization evidence.
- Do not return partial lists when any owner membership lookup fails. Return 503 for resolver/DB unavailability; omit unauthorized/orphaned owners for normal negative authorization outcomes.
- Do not mutate/delete/revoke key rows from GET.
- Do not silently change the canonical Tenant resolver or generation-epoch semantics. Generation epochs are explicitly a separate unresolved risk; inspect and report, but do not modify in this wave. If safe reuse requires broad resolver changes, stop and request a separate approval.
- No branch, PR, product commit, merge, tag, deployment, workflow/branch-protection changes, or weakening/skipping tests.
- No secrets in reports or artifacts. Scan artifacts before delivery; redact findings without displaying values.
- Do not claim FIXED-VERIFIED until coordinator review and exact evidence acceptance.

## Required deliverables

1. Reviewable patch/diff artifact based on exact main SHA, with changed-file list and no product commit.
2. Unit/route tests for all positive/negative membership and outage cases.
3. Real production HTTP acceptance on disposable PostgreSQL 16 and 17, including adversarial persisted A-owner/B-Workspace record and persisted-row immutability.
4. Typecheck, lint, relevant/full tests, production build and exact CI evidence where available.
5. New detailed handoff under `docs/coordination/handoffs/inbox/`, with stage-by-stage ledger (120 individual rows), evidence references, exact commands/exit codes, PG versions, artifact checksums and residual risks.
6. Explicit separate statement that generation epochs remain unresolved if canonical resolver still does not compare them.

## 120 stages

### Baseline and authority

001. Прочитай handoff FINDING-1 и зафиксируй его выводы, ограничения и точный перечень acceptance criteria.
002. Проверь live main HEAD; ожидаемая исходная точка — 3efbb84e6bdbc16fe462bb6733f855d74e3f23a3; при несовпадении остановись и сообщи координатору.
003. Проверь текущий список веток; отдельной CORE feature branch на момент подготовки задания не было.
004. Не создавай ветку, PR или commit с продуктовым кодом; реализацию выполняй только в отдельном временном worktree/копии, не меняя общие ветки.
005. Убедись, что рабочая копия основана на точном immutable main SHA и что diff изолирован.
006. Проверь, что PR #137 остаётся отдельной незавершённой работой и не является площадкой для CORE backend/security patch.
007. Сверь текущий blob `web/app/api/api-keys/route.ts` с handoff и зафиксируй актуальный путь реализации.
008. Прочитай текущие canonical Tenant/Workspace resolver и auth guard реализации полностью.
009. Прочитай API-key storage shape, GET/POST handlers, API v1 owner validation и все непосредственные callers.
010. Прочитай существующие unit, integration, PostgreSQL и real-HTTP test harnesses, а также workflow contracts.
011. Сформулируй угрозу и точную границу: раскрываются owner metadata через GET list, raw secret/hash leak не доказан.
012. Зафиксируй запрет расширять задачу на generation epochs, tenant resolver redesign или иные security findings.

### Threat model and behavior contract

013. Определи доверенную identity chain: session user → authenticated Workspace → guardTenantApi → durable Tenant/Workspace resolver.
014. Определи owner membership lookup только по persisted key.userId и key.workspaceId; не принимай client-supplied identity/role/scope.
015. Учитывай, что Tenant Admin может иметь доступ ко всем approved Workspace своего Tenant по существующей политике.
016. Не требуй workspace_members row от Tenant Admin, если canonical resolver уже разрешает Tenant Admin доступ.
017. Для обычного пользователя требуй активное membership в требуемом Tenant/Workspace согласно canonical policy.
018. Составь таблицу допустимых owner states: active member, Tenant Admin, revoked, suspended, missing, orphaned, cross-Tenant, pending mapping.
019. Определи поведение для каждой строки: visible или omitted, без возврата owner metadata для неавторизованных owners.
020. Сохрани существующую caller authorization guardTenantApi(req, admin) и ее 401/403 semantics.
021. Сохрани текущий Workspace source из authenticated session; не бери Workspace из query/body/header без существующей trusted validation.
022. Зафиксируй read-only invariant: GET не удаляет, не отзывает, не мутирует ключи или membership.
023. Определи outage behavior: если owner membership cannot be authoritatively verified, весь GET отвечает 503 без partial list.
024. Не заявляй, что generation_epoch enforcement исправлен; этот риск остаётся отдельным.

### Resolver and implementation design

025. Найди точный canonical resolver, который применяет durable Tenant membership и approved Workspace mapping.
026. Проверь его API, типы результата, error semantics, transaction/connection behavior и вызовы.
027. Выбери минимальный безопасный путь повторного использования canonical membership predicate.
028. Если resolver доступен только для одного owner, оцени deduplicated batch call без изменения семантики.
029. Если нужен batch resolver, реализуй его parameterized SQL и не конструируй SQL из user input.
030. Не делай N+1 запросов без оценки; предпочти одну батчевую операцию по distinct owner IDs, если это безопасно.
031. Не вводи новый источник правды о Tenant/Workspace membership.
032. Не используй глобальный auth.users.role как доказательство Workspace membership.
033. Определи, откуда безопасно брать ownerRole; сверяй API/UI contract и не меняй response shape без необходимости.
034. Сохрани совместимость существующих key id/name/prefix/timestamps/enabled fields для валидных записей.
035. Для missing auth user, orphaned key или неактивного membership исключай весь key row из выдачи.
036. Для DB/resolver failure возвращай общий 503 с безопасным сообщением, не раскрывающим инфраструктурные детали.

### GET route patch

037. Реализуй owner-membership-aware filtering в GET `/api/api-keys` в изолированной копии.
038. Сохрани guardTenantApi admin-level gate без ослабления.
039. Сначала сформируй candidates по caller Workspace, затем проверь каждого distinct owner по canonical resolver.
040. Не раскрывай ownerLogin/ownerRole/id/prefix для записи, владелец которой не прошёл membership check.
041. Убедись, что orphaned owner больше не получает placeholder `удалён` в unauthorized listing.
042. При resolver error не возвращай список, даже если часть owners уже успешно проверена.
043. Обеспечь единообразный fail-closed 503 для недоступности PostgreSQL/resolver.
044. Не превращай отсутствие membership в 503: это negative authorization result, запись должна быть скрыта.
045. Не удаляй и не изменяй persisted API-key entries в процессе GET.
046. Не меняй POST route semantics и не допускай создание ключа от имени другого userId.
047. Не меняй API v1 guard semantics; подтверждай, что существующая owner check остаётся.
048. Проведи self-review diff на accidental changes за пределами FINDING-1.

### Unit and route regression

049. Добавь тест active B owner + B key: запись видима владельцу/администратору согласно текущему контракту.
050. Добавь adversarial A-owned/B-bound persisted key: B list не содержит запись и owner metadata.
051. Добавь owner, принадлежащего только Tenant/Workspace A: он не виден в B list.
052. Добавь revoked Tenant membership: key row скрывается после committed revocation.
053. Добавь suspended membership: key row скрывается.
054. Добавь suspended/closed Tenant: key row скрывается.
055. Добавь pending/unapproved Workspace mapping: key row скрывается.
056. Добавь ordinary member без Workspace membership: key row скрывается.
057. Добавь same-Tenant Tenant Admin с approved mapping: key остаётся видимым согласно policy.
058. Добавь missing auth user/orphaned key: row скрывается без placeholder metadata.
059. Добавь resolver/DB outage: HTTP route contract возвращает 503 и не выдаёт partial list.
060. Сохрани тесты caller 401/403, valid own POST/GET и POST чужого userId -> 403.

### PostgreSQL and lifecycle tests

061. Расширь существующий PostgreSQL integration harness, не подменяя его file-driver тестами.
062. Проверь реальную схему membership и approved Workspace mapping на disposable PostgreSQL.
063. Создай полностью синтетические Tenant A/B и Workspace A/B fixtures.
064. Создай synthetic active users, Tenant memberships, Workspace memberships и Tenant Admin membership.
065. Создай обычные valid A/A и B/B API-key entries.
066. Создай adversarial persisted A/B key entry напрямую только в disposable test fixture.
067. Создай orphaned-owner persisted key entry в disposable fixture.
068. Проверь GET list от имени B и отсутствие A-owned/B-bound row и всех owner metadata.
069. Проверь GET list от имени A и B; каждый получает только разрешённые записи.
070. Проверь revocation/suspension lifecycle и следующий GET после commit изменения membership.
071. Проверь, что GET не изменил и не удалил ни одну fixture key row в persistent store.

### Real HTTP PG16/PG17 acceptance

072. Определи поддерживаемый существующий real-HTTP harness и его точные команды до запуска.
073. Запусти PostgreSQL 16 в изолированной disposable среде и зафиксируй точную версию.
074. Выполни миграции только в disposable PG16 и дождись готовности БД.
075. Собери production build и запусти production HTTP server через штатный entrypoint.
076. Выполни полный FINDING-1 matrix через реальный HTTP endpoint, не вызывая handler напрямую.
077. Проверь adversarial A/B, orphaned, revoked, suspended, pending mapping и Tenant Admin scenarios.
078. Проверь resolver outage injection безопасным test seam, не меняя production semantics.
079. Проверь HTTP status/body, отсутствие чужого owner metadata и отсутствие partial response.
080. Проверь persistent rows после GET: отсутствие удаления, мутации или скрытого revoke.
081. Останови и удали только принадлежащие этому запуску disposable PG16 ресурсы согласно runner policy.
082. Повтори независимый прогон на PostgreSQL 17 с тем же набором acceptance scenarios.
083. Сохрани sanitized JSON/log artifacts без секретов, cookies, tokens, hashes или connection strings.

### Concurrency, API compatibility and epoch boundary

084. Проверь параллельные GET запросы из Tenant A и B на изоляцию ответов.
085. Проверь последовательные запросы A→B и B→A на отсутствие context bleed.
086. Проверь параллельный GET во время committed membership revocation и зафиксируй допустимую consistency boundary.
087. Убедись, что нет partial list при частичном resolver failure среди нескольких owners.
088. Проверь valid API v1 key use до revocation и denial после revocation согласно существующему guard.
089. Проверь, что GET list fix не меняет API v1 scopes, rate limits, key hashing или revocation semantics.
090. Проверь сохранение response contract для UI и существующих клиентов.
091. Проверь отсутствие raw secret, keyHash, credential material в GET response и artifacts.
092. Отдельно проверь наличие generation_epoch сравнения в canonical resolver, но не изменяй его в этой волне.
093. Если epoch comparison отсутствует, оставь его отдельным OPEN risk с точными ссылками на код и рекомендуемым отдельным scope.
094. Не заявляй об устранении Tenant/Workspace stale-generation risk на основании FINDING-1 patch.
095. Проведи security review на IDOR, enumeration, timing/error leakage и fail-open fallback.

### Full quality and CI evidence

096. Выполни typecheck и lint.
097. Выполни полный релевантный Vitest suite, не пропуская тесты.
098. Выполни PostgreSQL integration tests на PG16 и PG17.
099. Выполни production build.
100. Выполни real-HTTP Tenant acceptance PG16/PG17 с FINDING-1 assertions.
101. Проверь, что existing Required CORE aggregate gate остаётся обязательным.
102. Не меняй CI workflow, branch protection, required checks или секреты ради прохождения.
103. Не отключай, не skip и не ослабляй failing assertions.
104. Не заменяй PostgreSQL проверки file-driver/mock результатами.
105. Собери exact command, exit code, version, run ID и artifact checksum для каждого результата.
106. Просканируй артефакты на секреты до публикации; найденные значения не показывай.
107. Если любой обязательный тест не запущен или blocked, обозначь его NOT RUN/BLOCKED, не PASS.

### Independent review and patch delivery

108. Проведи независимый self-review как отдельный reviewer: пройди threat model, code diff и тестовые assertions.
109. Попроси отдельного доступного reviewer проверить owner membership SQL/predicate и Tenant Admin semantics; если reviewer недоступен, укажи NOT RUN.
110. Сверь diff с точным main base SHA и перечисли каждый изменённый файл.
111. Подготовь patch/diff как отдельный downloadable artifact в агентском окружении, не коммить product changes.
112. Проверь, что patch не содержит generated secrets, environment files, local database dumps или credentials.
113. Подготовь handoff с точным описанием реализации, тестов, CI, ограничений и unresolved risks.
114. Опубликуй handoff одним documentation-only commit в `Coordination`, если доступен исходный репозиторий и разрешено изменить только этот handoff; не включай patch в product branch.
115. Если публикация требует создания ветки/PR или иных изменений, остановись и верни handoff как artifact.
116. Не меняй существующий FINDING-1 handoff; ссылайся на него и добавь новый implementation handoff в inbox.
117. Повторно fetch-verify handoff, commit SHA, blob SHA и отсутствие других файлов в commit.
118. Не присваивай FINDING-1 статус FIXED-VERIFIED до coordinator review и принятия patch.
119. В финале сообщи patch artifact, base SHA, changed files, PG16/PG17 evidence и все ограничения.

### Final acceptance and stop conditions

120. Сформулируй verdict отдельно для unit, PostgreSQL integration, real HTTP PG16, real HTTP PG17, concurrency, CI и independent review.
121. Сформулируй общий статус FIXED-CANDIDATE только если patch и обязательные доказательства действительно готовы.
122. Если среда не позволяет выполнить PG16/PG17 real HTTP, общий статус BLOCKED, а не PASS.
123. Если owner membership predicate не может быть безопасно переиспользован, остановись и представь минимальный design proposal без обходного решения.
124. Если выяснится, что исправление требует изменения общей Tenant resolver semantics, остановись и вынеси отдельный approval request.
125. Если обнаружен новый security issue за пределами FINDING-1, не исправляй его молча; зафиксируй отдельным finding.
126. Не изменяй generation epochs в этой волне; это отдельный owner decision/workstream.
127. Не меняй main, PR #137, DESIGN branch, audit branch или Coordination prompt/handoff кроме разрешённого нового handoff.
128. Не создавай feature branch, PR, product commit, merge, tag или deployment.
129. Не запускай тесты против production, staging или клиентских данных.
130. Не заявляй production/customer-data readiness на основании локального patch или green generic CI.
131. Заверши рекомендацией координатору: принять patch на review, вернуть на исправление или запросить отдельное решение.

## Acceptance rule

A source-level patch, unit tests, generic CI success, or previous DESIGN PG16/PG17 run alone is insufficient. The result can be presented as FIXED-CANDIDATE only when the patch is reviewable and the required focused real-HTTP matrix has passed on both disposable PostgreSQL 16 and 17 with sanitized evidence. Any unexecuted check must be BLOCKED/NOT RUN. FINDING-1 remains OPEN until coordinator independently reviews the patch and evidence. Production/customer-data use remains NO-GO until all applicable gates are separately accepted.
