# CORE — PORTABLE AST EXECUTION PACKAGE AND RESOURCE SPECIFICATION — 20261228

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка:** `Coordination`  
**Режим:** read-only по продукту; разрешена публикация только handoff-документа в Coordination.  
**Целевой baseline:** live `main` SHA, повторно проверить перед началом.  
**Предыдущая блокировка:** AST не запускался: среда не имела checkout, сетевой доступ к GitHub/npm отсутствовал, доступен был TypeScript 5.8.3 вместо lockfile-pinned 5.9.3.

## Цель
Не повторять предыдущий readiness report. Подготовить воспроизводимый, переносимый пакет исполнения read-only AST-аудита Tenant Isolation: exact-source manifest, integrity requirements, AST pipeline, coverage/evidence schema и конкретную спецификацию минимального runner. Если runner не предоставлен, завершить документированным NO-GO и точным owner resource request. Сам AST не объявлять выполненным.

## Обязательные ограничения
- Прочитать mandatory gate и все документы, перечисленные в этапах.
- Запрещены product code, tests, package files, lockfiles, CI/workflows, SQL/DB/migrations, fixtures, branches, PRs, repository settings, merge, deploy, production access.
- Запрещено создавать runner/Codespace, запускать CI или менять permissions/settings.
- Не запускать повторные попытки, которые предыдущий handoff уже доказал бесполезными, если не появилось новое подтвержденное средство.
- Не использовать неподходящую версию TypeScript и не выдавать GitHub file inspection за AST.
- Не считать AUDIT-008/009 закрытыми; Tenant Isolation NOT VERIFIED; SaaS customer-data admission NO-GO.
- Не выдумывать CPU/RAM/disk, зависимости, результаты или покрытие; неизвестное помечать UNKNOWN.
- Разрешено создать только один handoff-файл в Coordination; никаких иных файлов.

## Обязательные этапы

### A. Обязательный шлюз и свежая база

001. Прочитай AGENT_MANDATORY_GATE.md полностью и зафиксируй применимые запреты.
002. Прочитай MASTER_DEVELOPMENT_ROADMAP.md и PROJECT_NEXT_STEPS.md полностью.
003. Прочитай BRANCH_SYNC_MATRIX.md, README.md и WORKSTREAMS.md.
004. Прочитай HANDOFF_REGISTER.md, DECISIONS.md, BLOCKERS.md и INTEGRATION_STATUS.md.
005. Прочитай INTEGRATION_CONTRACTS.md, BASELINE.md и MIGRATION_REGISTER.md.
006. Прочитай CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md.
007. Прочитай исходный CORE-READONLY-AST-MAIN-APPROVAL-20261228.md и его handoff, если он зарегистрирован.
008. Проверь live HEAD Coordination и сохрани SHA в журнале.
009. Проверь live HEAD main и подтверди точный target SHA.
010. Проверь, не появилось ли отдельное owner approval или runner resource; не выводи approval из молчания.

### B. Проверка среды без повторения бесполезных попыток

011. Составь перечень доступных read-only источников: GitHub API, file fetch, tree, commit metadata.
012. Проверь наличие уже предоставленного isolated runner по документам и доступным ресурсам.
013. Не создавай runner, Codespace, workflow, branch или CI run.
014. Не пытайся повторно устанавливать пакеты через недоступную сеть.
015. Не подменяй TypeScript 5.9.3 глобальной или иной версией.
016. Зафиксируй, доступен ли exact main snapshot как полный tree и blobs.
017. Зафиксируй, доступны ли lockfile и package manifests на exact SHA.
018. Сверь заявленную версию TypeScript с lockfile, не меняя файлы.
019. Проверь, есть ли dependency cache с доказуемой целостностью.
020. Прими решение GO/NO-GO для AST execution только по фактам среды.

### C. Манифест точного исходного снимка

021. Зафиксируй main SHA, tree SHA и время получения snapshot.
022. Подготовь manifest всех исходных TypeScript/JavaScript файлов-кандидатов.
023. Отдели production source от tests, fixtures, generated и vendor.
024. Отметь файлы API routes и route handlers.
025. Отметь service, repository и Store modules.
026. Отметь worker, queue, scheduled и background entrypoints.
027. Отметь middleware, auth, tenant context и AsyncLocalStorage modules.
028. Отметь DB clients, transaction wrappers и raw driver modules.
029. Отметь package boundaries и tsconfig project references.
030. Укажи для каждого manifest entry точный path и доступный blob/commit reference.

### D. Воспроизводимость и integrity

031. Определи минимальный read-only checkout layout для exact main SHA.
032. Определи способ подтвердить отсутствие незаявленных локальных изменений.
033. Определи обязательную проверку SHA-256 каждого полученного source artifact.
034. Определи проверку integrity dependency cache без сетевого fallback.
035. Определи lockfile-resolved TypeScript package identity и версию.
036. Определи node runtime version только по подтвержденным repository constraints.
037. Определи минимальный набор compiler options, читаемый из реальных tsconfig.
038. Определи порядок загрузки project references без изменения конфигурации.
039. Определи output directory вне checkout или полностью ephemeral.
040. Определи запрет записи результатов в product tree.

### E. AST pipeline specification

041. Опиши TypeScript Compiler API Program creation для точного проекта.
042. Опиши TypeChecker acquisition и диагностическую проверку Program.
043. Опиши сбор AST всех production source files без исключения релевантных директорий.
044. Опиши разрешение import/export и alias symbols.
045. Опиши извлечение direct callsites к Store methods.
046. Опиши извлечение indirect calls через wrappers и helper functions.
047. Опиши межмодульный call graph и правила unresolved edge.
048. Опиши динамические imports и lazy-loaded entrypoints.
049. Опиши callback, event handler и dependency injection call paths.
050. Опиши маркировку неполного графа и запрет заявлять полноту при unresolved edges.

### F. Tenant boundary evidence model

051. Определи, как фиксировать вход Tenant identity на HTTP route boundary.
052. Определи, как фиксировать Workspace identity и его связь с Tenant.
053. Определи, как прослеживать ALS/context initialization и propagation.
054. Определи, как выявлять duplicate module instances и import-path aliases.
055. Определи, как фиксировать context loss на async boundaries.
056. Определи, как классифицировать Store calls с explicit tenant predicate.
057. Определи, как классифицировать calls с ambient context dependency.
058. Определи, как обнаруживать raw SQL/driver access вне tenant-aware Store.
059. Определи, как обнаруживать background jobs без validated tenant envelope.
060. Определи доказательства для каждого положительного и отрицательного вывода.

### G. Coverage, traceability и quality gates

061. Сформируй coverage matrix route-to-service-to-store.
062. Сформируй coverage matrix worker-to-service-to-store.
063. Сопоставь каждый найденный Store callsite с owning module.
064. Отдельно перечисли unreachable или orphaned production modules.
065. Отдельно перечисли unresolved symbols, dynamic dispatch и reflection gaps.
066. Определи критерий 100% inventory coverage либо точный residual gap.
067. Определи критерий воспроизводимости второго независимого запуска.
068. Определи критерий стабильности результатов при одинаковых inputs.
069. Определи формат machine-readable CSV/JSON artifacts без записи в репозиторий.
070. Определи формат human-readable evidence report с line-level references.

### H. Ресурсный пакет владельцу

071. Составь минимальный список ресурсов для одноразового изолированного runner.
072. Раздели обязательные ресурсы и удобные, но необязательные ресурсы.
073. Укажи необходимость read-only GitHub snapshot или offline Git bundle.
074. Укажи необходимость exact dependency cache и integrity metadata.
075. Укажи необходимость Node runtime, соответствующего repository constraints.
076. Укажи необходимость pinned TypeScript 5.9.3 и способ его проверки.
077. Укажи минимальные CPU/RAM/disk только если можешь обосновать; иначе пометь UNKNOWN.
078. Укажи network policy: без production endpoints и без произвольного egress.
079. Укажи permissions: read-only repository, no secrets, no DB credentials.
080. Укажи, какие действия координатор сможет выполнить сам после предоставления ресурса.

### I. План запуска после появления ресурса

081. Сформируй последовательность preflight до запуска AST.
082. Сформируй контрольный список snapshot integrity.
083. Сформируй контрольный список toolchain integrity.
084. Сформируй контрольный список compiler diagnostics.
085. Сформируй контрольный список call graph completeness.
086. Сформируй контрольный список tenant boundary evidence.
087. Сформируй контрольный список raw driver and worker coverage.
088. Сформируй критерии немедленной остановки при mismatch SHA.
089. Сформируй критерии немедленной остановки при недостающих dependencies.
090. Сформируй итоговый gate, который не допускает SaaS admission без независимого acceptance.

### J. Итог и handoff

091. Сверь все выводы с AUDIT-008 и AUDIT-009, не закрывая их без доказательств.
092. Подтверди статус Tenant Isolation как NOT VERIFIED, если AST не выполнен.
093. Подтверди SaaS customer-data admission NO-GO до независимого HTTP и PostgreSQL acceptance.
094. Создай handoff только в Coordination по точному пути, указанному в задании.
095. Включи snapshot SHA, Coordination SHA, источники и ограничения.
096. Включи resource specification и воспроизводимый AST runbook.
097. Включи manifest schema и sample rows только на основе реально найденных файлов.
098. Для каждого из 110 этапов укажи PASS/PARTIAL/BLOCKED/NOT APPLICABLE и доказательство.
099. Проверь, что этапы пронумерованы ровно 001–110 и нет пропусков.
100. Проверь полный текст handoff и остановись без продуктовых изменений.

**Итого:** 100 обязательных этапов.

## Handoff
Создай: `docs/coordination/handoffs/inbox/CORE-PORTABLE-AST-EXECUTION-PACKAGE-HANDOFF-20261228.md`.
В handoff должны быть: executive result, fresh SHA snapshot, environment delta, exact source manifest/schema, integrity requirements, AST execution design, coverage model, runner resource specification, execution runbook, blockers, owner request, полный ledger 001–110.

**Acceptance:** 110/110 строк ledger; каждое утверждение имеет проверяемую ссылку/путь/SHA либо пометку UNKNOWN; AST completion не заявляется без фактического запуска Compiler API на exact main SHA.


### Дополнительные этапы для полноты acceptance

101. Составь перечень конкретных вопросов владельцу, ответы на которые действительно меняют runner specification.
102. Раздели запрос на ресурс, доступ и approval; не смешивай их в одно расплывчатое требование.
103. Укажи минимальный безопасный срок хранения временного runner и критерий его уничтожения.
104. Определи, какие артефакты аудита можно вынести из runner без передачи исходного кода третьим лицам.
105. Определи процедуру повторного запуска после обновления main SHA без переиспользования устаревшего manifest.
106. Сформируй контрольный список независимой проверки полученных AST результатов вторым исполнителем.
107. Определи формат регистрации false positives и false negatives в callsite inventory.
108. Определи процедуру ручной adjudication unresolved dynamic call edges.
109. Сформируй шаблон итогового evidence index с указанием SHA, path, line range и artifact hash.
110. Сформулируй краткое owner decision request: какой именно изолированный ресурс требуется предоставить и какие действия остаются запрещёнными.

**Итого:** 110 обязательных этапов.
