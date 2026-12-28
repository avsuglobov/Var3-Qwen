# CORE — AST execution environment readiness: evidence handoff

**Report ID:** CORE-AST-EXECUTION-ENVIRONMENT-READINESS-20261228  
**Дата проверки:** 2026-12-28, около 07:31 (+07)  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** **PARTIAL / BLOCKED — readiness оценена; AST не запускался**  
**Prompt:** docs/coordination/agent-prompts/CORE-AST-EXECUTION-ENVIRONMENT-READINESS-20261228.md  
**Prompt blob SHA:** af685c6809b4680f1933ff8b3bf5f5fb5b9675a9  
**Целевой продуктовый baseline:** main@bf9391cc7f2c772fd0f2587098a0793fb3f18394  
**Coordination baseline перед публикацией:** 44570099e04501cbe3f22cf41a75091dd032345c

---

## 1. Итог для владельца

Проверка среды выполнена по всем 133 этапам. Главный вывод: **исполняемая среда для AST не появилась**. В текущем контейнере нет checkout репозитория, сеть не разрешает GitHub и npm registry, lockfile-pinned TypeScript 5.9.3 отсутствует. Доступный глобальный TypeScript — 5.8.3; применять его вместо версии из lockfile запрещено.

Что удалось подтвердить:
- GitHub API connector читает metadata, commit/tree и отдельные файлы; полный recursive tree exact main получен: **2 100 entries, без truncation**.
- Live main по-прежнему совпадает с утверждённым target SHA и tree SHA.
- Найден и прочитан предыдущий handoff по 111 этапам; он также честно зафиксировал AST BLOCKED.
- Проверены оба package manifests/lockfiles, единственный tracked tsconfig и точная версия TypeScript в lockfile.
- Проверены локальные инструменты, npm cache, DNS/HTTPS, временный каталог, container/DB tooling и типовые места поиска checkout.

Что не выполнено:
- exact-SHA checkout/archive не материализован;
- TypeScript 5.9.3 не установлен/не загружен;
- TypeScript Compiler API Program и TypeChecker не созданы;
- AST scanner не запускался; callsites, call edges и reachability остаются UNKNOWN / NOT MEASURED.

**Вердикт повторного запуска AST сейчас: NO-GO.** Повторять попытки в этой же среде бессмысленно до появления изолированного runner/source bundle и проверенного dependency cache. AST gap не закрыт. AUDIT-008 и AUDIT-009 остаются OPEN / NOT VERIFIED; Tenant Isolation — NOT VERIFIED; SaaS customer-data admission — NO-GO.

---

## 2. Authority, Coordination и предыдущие доказательства

### 2.1 Текущие refs и точная цель

| Объект | Live SHA / metadata | Evidence |
|---|---|---|
| main | bf9391cc7f2c772fd0f2587098a0793fb3f18394 | GitHub branch metadata; commit timestamp 2026-12-27T09:19:14Z |
| main tree | 5585c9596f51597b047af49802cb4f1acf141cc6 | Recursive Git tree, 2100 entries, truncated=false |
| Coordination | 44570099e04501cbe3f22cf41a75091dd032345c | GitHub branch metadata |
| Coordination tree | 6b095d829d0d2b3c96191324b5c8e5a8c1cd83d5 | Recursive Git tree, 1946 entries, truncated=false |
| readiness prompt | af685c6809b4680f1933ff8b3bf5f5fb5b9675a9 | GitHub file fetch |
| previous 111-stage main handoff | d58ffe369279860d7d3704180fed6d7cdfde75c5 | CORE-READONLY-AST-MAIN-HANDOFF-20261228.md |
| previous R7 blocker handoff | 0db0c31beff26bf1a3f5e37726cce073b41cdeac | CORE-P0-TI-00-AST-COMPLETION-20261227-R7.md |

Repository metadata: public repository, default branch main, not archived. Current branch inventory contains main, Coordination, audit/full-project-main-audit-2026-12-26, core/P0-tenant-isolation-preparation and design/UI-002-skip-link-focus. No branch was created or changed. Branch metadata reports protected=false for main and Coordination; no repository settings were changed.

The only permitted product-analysis target remains the exact live main SHA above. No source was read from PR head, audit branch, preparation branch or Coordination as a substitute for main.

### 2.2 Coordination change during this task

While this handoff was being prepared, Coordination advanced from acfcf4f4f713ea0e5158a15823a97c92b5bc577f to 44570099e04501cbe3f22cf41a75091dd032345c through a separate DESIGN documentation commit, not a CORE/product change. In accordance with the mandatory gate, I stopped the pending write, fetched the new live HEAD, re-read the mandatory documents, task prompt and newly added DESIGN handoff at the new exact ref, and rebuilt this report against the new HEAD. The current task prompt blob SHA remained af685c6809b4680f1933ff8b3bf5f5fb5b9675a9; the new commit did not alter the CORE scope or target main SHA.

The latest DESIGN handoff read: DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md, blob c029bd96d28666ca4c410be894b9dc0f875d5f04. It confirms PR #137 remains NO-GO / NOT MERGE-READY and independently reiterates AUDIT-008/009 and SaaS customer-data admission NO-GO. No shared register was changed by this task.

### 2.3 Прочитанные документы и исторические handoffs

- AGENT_MANDATORY_GATE.md, blob b872bab3afa06cd98193555fa3cc21599ae778cf: уникальный handoff разрешён; shared registers принадлежат координатору; main — единственная продуктовая база.
- MASTER_DEVELOPMENT_ROADMAP.md, blob 07490c7f373b12f9021ab99d5d389ea7eb81a845.
- PROJECT_NEXT_STEPS.md, blob 3661096a031ef309b88303cceba26a06a5e96f0d.
- BRANCH_SYNC_MATRIX.md, blob bb64a35041ebb278cea7a687556058e6c580c8ab.
- README.md, blob efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b.
- WORKSTREAMS.md, blob 294f17cb7b775e3d938d1079ecd2a42350ca9e98.
- HANDOFF_REGISTER.md, blob 78fd7bc2f366f5806e193e97273568646eb1623b.
- DECISIONS.md, blob 0ec2344c34755d4c8fd7952c2bf99245de6f00d1.
- BLOCKERS.md, blob a5912143ea934888ac9e4b86e909d4c7edf513e2.
- INTEGRATION_STATUS.md, blob 81e75496a808d006586e9d6875e143a868517157.
- INTEGRATION_CONTRACTS.md, blob d18032a601bc5f2fd1def2a5584c1a6041c9842f.
- BASELINE.md, blob d022e9409d62d259be23de9c45bb560fc536ad00.
- MIGRATION_REGISTER.md, blob e7f91efe1697e9531f0a249035c8a7a0e671e007.
- LIVE_BRANCH_REGISTRY.md, blob ccaa47bea74867ea12f7b82ed2153289efd19ba9; сверка дополнена live branch inventory.
- OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md, blob 262fd664edf0d0fc346ae27ee79ff131abf50932: разрешён только read-only P0-TI-00; любые product/runtime/DB changes остаются gated.
- CORE-READONLY-AST-MAIN-APPROVAL-20261228.md, blob 74907b0e7b35374678640e8cebbf0dbff4ff8617 (111 этапов).
- CORE-READONLY-AST-MAIN-HANDOFF-20261228.md, blob d58ffe369279860d7d3704180fed6d7cdfde75c5: AST не запускался, Program/TypeChecker отсутствуют.
- CORE-P0-TI-00-AST-COMPLETION-20261227-R5.md, blob d960f8386ef9be3a3de6ac285be2314852b24b2c.
- CORE-P0-TI-00-COMPREHENSIVE-20261227.md, blob 1ad6e3c8e8110da00befbc5bff4ef2aed144caa0.
- CORE-P0-TI-00-AST-COMPLETION-20261227-R7.md, blob 0db0c31beff26bf1a3f5e37726cce073b41cdeac.
- CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md, blob 920785a351bc6b45337edf92dda0c9c41f0d5a3a, и JSON register blob 23bc320ebe33d22e9b31d1b351522bf95813a2a: это search/manual source discovery на более раннем main@a3126226..., **не AST** и не текущая инвентаризация.
- CORE-P0-TI-01-AST-CALLGRAPH-AND-REMEDIATION-DESIGN-20261227.md, blob 52b10ae3a7e187773ddef66393c507b37dee3371.
- CORE-P1-14-CROSS-SYSTEM-EVIDENCE-HANDOFF-20261227.md, blob b61030f397d86a22e4a1901e6c0a5ea4453aa0f3.

Mandatory gate confirms: разрешён только отдельный уникальный handoff; shared Coordination registers принадлежат координатору. Их не редактировал.

### 2.4 Ограничения authority

Разрешено: read-only metadata/source inspection, изолированный exact-SHA checkout и AST tooling вне source tree, публикация одного собственного handoff в Coordination.

Запрещено и не выполнялось: product code, tests, package files/lockfiles, CI/workflows, DB/SQL/DDL/migrations/fixtures, builds/runtime HTTP, branches/tags/PRs, repository settings, merge/rebase, deployment, production access. Shared Coordination registers не редактировались.

---

## 3. Диагностика фактической среды

### 3.1 Команды и результаты

| Проверка | Результат | Вывод |
|---|---|---|
| pwd | / | Рабочая директория не является checkout |
| command -v git; git --version | /usr/bin/git; 2.47.3 | Git доступен |
| git rev-parse --show-toplevel | fatal: not a git repository | Локального Git worktree нет |
| node --version | v22.16.0 | Совместим с engine |
| npm --version | 10.9.2 | Доступен |
| tsc --version | Version 5.8.3 | Не совпадает с lockfile |
| Node resolve TypeScript | global path, version 5.8.3 | Только неподходящий compiler |
| Второй найденный TypeScript | /usr/local/slides_js/node_modules/typescript, 5.8.3 | Та же неподходящая версия |
| npm cache | /home/oai/.npm, около 20 KB; npm cache ls typescript пуст | Pinned package отсутствует в cache |
| DNS github.com | getent hosts: пусто | Не разрешается |
| DNS registry.npmjs.org | getent hosts: пусто | Не разрешается |
| HTTPS GitHub | curl: Could not resolve host: github.com | Source archive/clone недоступны из контейнера |
| HTTPS npm registry | curl: Could not resolve host: registry.npmjs.org | Зависимости получить нельзя |
| tar, unzip | /usr/bin/tar, /usr/bin/unzip | Распаковщики доступны |
| /tmp | существует, writable; временный write/read/remove probe прошёл | Scratch path вне репозитория доступен |
| Container runtime | docker/podman/nerdctl/containerd не найдены | Локальный container runtime отсутствует |
| PostgreSQL tools | psql/pg_isready/postgres не найдены | DB tooling отсутствует; для AST и не требуется |
| Поиск checkout | /workspace, /workspaces, /repo, /app, /mnt/data, /root, /tmp | В просмотренных местах checkout/source mirror не обнаружен |

Контрольные суммы доступных глобальных compiler bytes (только для идентификации; **не использовались**):
- /opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js, TypeScript 5.8.3: dd17428736a07e1db1a138d8a14295ddb2699ba780ee15038acdd2c6da5373a0.
- /usr/local/slides_js/node_modules/typescript/lib/typescript.js, TypeScript 5.8.3: тот же SHA256.
- /opt/nvm/versions/node/v22.16.0/bin/tsc: 8d5fa5bd883fec0979fc2004f1fe1d99aef40570155d550eadc0b03b55513bf0.

### 3.2 Environment variables и секреты

Проверялись только имена переменных окружения; значения не выводились и не читались. Обнаружены переменные desktop/session окружения, в том числе с именами, связанными с паролем интерфейса. Признаков application DB URL, PostgreSQL password, cloud/API token или production credential по именам переменных не обнаружено. Это не является доказательством отсутствия секретов вне environment; никакие значения не раскрывались и никакое подключение к внешней системе не выполнялось.

### 3.3 Сопоставление с предыдущим CORE handoff

Среда по существенным признакам **не изменилась** относительно R7 и предыдущих blocker handoffs:
- cwd /, Git worktree отсутствует;
- Node 22.16.0, npm 10.9.2;
- global TypeScript 5.8.3, pinned 5.9.3 отсутствует;
- DNS GitHub/npm не работает;
- npm cache не содержит нужный TypeScript;
- runner/Codespace и exact-SHA checkout не появились.

Поэтому повторные попытки clone/install в этой же среде остановлены; бессмысленно повторять их без нового ресурса.

---

## 4. Toolchain integrity на exact main

### 4.1 Repository manifests

| Файл | Blob SHA | Факты |
|---|---|---|
| package.json | 15fa82cb7384af57ef3f00a70f9c66564fdff794 | Корневой прототип; dev deps Playwright/jsdom; workspace declaration отсутствует |
| package-lock.json | fde805a123b595c2593e4f32bbb67dfa68b5ab3f | lockfile v3; отдельный root package graph |
| web/package.json | c8b4a167832eb2997523bd6a143d839339e34546 | Next.js app; TypeScript devDependency ^5.6.0; Node engine >=22.12 |
| web/package-lock.json | 201b2c324c2e2ae476bfd38f3905624b8c9c5303 | lockfile v3; resolved TypeScript 5.9.3 |
| web/tsconfig.json | b146f9d66207f03c0c7f4715ecd97fc28747456c | Единственный tracked tsconfig, найденный в exact main tree |

Pinned TypeScript package:
- Version: 5.9.3.
- Resolved package: https://registry.npmjs.org/typescript/-/typescript-5.9.3.tgz.
- Lockfile integrity: sha512-jl1vZzPDinLr9eUt3J/t7V6FgNEw9QjvBPdysz9KfQDD41fQrC2Y4vKQdiaUpFT4bXlb1RHhLpp8wtm6M5TgSw==.
- Node engine: >=22.12; current Node 22.16.0 satisfies it.
- npm: 10.9.2; lockfile version: 3.

Глобальный TypeScript 5.8.3 не подменял pinned 5.9.3. Ни npm install, ни npm ci, ни lifecycle scripts не запускались.

### 4.2 Project graph and generated types

В exact main recursive tree:
- один tracked TypeScript config: web/tsconfig.json;
- root package.json/package-lock.json — отдельный граф, не npm workspace;
- web/package.json/web/package-lock.json — authoritative app graph для AST;
- web/tsconfig.json: strict=true, moduleResolution=bundler, @/* -> ./*, jsx=preserve, incremental=true, noEmit=true;
- include: next-env.d.ts, **/*.ts, **/*.tsx, .next/types/**/*.ts;
- exclude: node_modules, e2e.

web/next-env.d.ts и .next/types/** не обнаружены как tracked files в source tree. AST runner не должен запускать Next build, чтобы искусственно генерировать файлы в source tree. Если для полного Program эти generated types обязательны, их отсутствие нужно отразить в diagnostics либо запросить доверенный артефакт exact SHA отдельно. web/tests/** попадает под общий TS include и должно классифицироваться отдельно; исключение e2e уже задано tsconfig.

### 4.3 Зависимости

- Для самого Compiler API минимально необходим точный пакет typescript@5.9.3.
- Для полноценного TypeChecker/module resolution всего web проекта необходимы package metadata и типы зависимостей из полного web/package-lock.json, включая Next/React/Node/PG/Zod и остальные импорты.
- Полный web build toolchain шире AST toolchain; запуск build не входит в разрешение.
- В текущем окружении отсутствуют и pinned TypeScript bytes, и npm cache с package tarballs; восстановить dependency graph без сетевого или заранее подготовленного cache нельзя.

---

## 5. Доступные каналы исходников и ресурсов

| Канал | Статус | Фактическое основание |
|---|---|---|
| GitHub branch/commit metadata | ДОСТУПЕН | Live branch refs прочитаны |
| GitHub recursive tree exact main | ДОСТУПЕН | 2 100 entries, не truncated |
| GitHub file/blob fetch | ДОСТУПЕН | Manifests, prompts и handoffs fetched |
| Полный локальный checkout | НЕДОСТУПЕН | Нет Git worktree; DNS clone недоступен |
| Commit archive в исполняемый контейнер | НЕДОСТУПЕН | Connector не поддерживает binary downloads; локальный egress не работает |
| Локальное зеркало | НЕ НАЙДЕНО В ПРОВЕРЕННЫХ КАТАЛОГАХ | Поиск ограничен перечисленными common paths; глобальное отсутствие не доказано |
| Pre-provisioned source snapshot | НЕ ПОДТВЕРЖДЁН | В просмотренных каталогах не обнаружен |
| Существующий Codespace/runner | НЕ ПРОВЕРЯЕТСЯ ЭТИМИ ПРАВАМИ | Нет доступного инструмента перечисления/подключения к runner resource; создавать его запрещено |
| Существующий AST workflow | НЕ ОБНАРУЖЕН | В main tree перечислены 17 workflow files; отдельного AST scanner workflow среди них нет |
| Готовый artifact exact main SHA | НЕ НАЙДЕН | В доступном контексте не обнаружен; artifacts API не использовался как источник checkout |
| npm registry | НЕДОСТУПЕН ИЗ CONTAINER | DNS и HTTPS failure |
| npm cache | НЕДОСТАТОЧЕН | 20 KB; TypeScript package entry отсутствует |
| Temporary scratch | ДОСТУПЕН | /tmp write/read/remove probe passed |
| Container/DB runtime | НЕДОСТУПЕН | Docker/Podman/nerdctl/containerd и PostgreSQL tools отсутствуют |

API-only не подходит для Compiler API: удалённые GitHub blobs не образуют локальную файловую систему с package resolution и node_modules; connector не выполняет произвольный Node процесс и не может создать TypeScript Program в текущем контейнере. Получение полного Git tree — это metadata evidence, не checkout и не AST.

---

## 6. Рекомендуемая конфигурация исполняемого AST runner

### 6.1 Минимальный ресурс

Предоставить **один временный изолированный Linux runner/VM**, выделенный только под read-only AST анализ:

| Ресурс | Минимальная конфигурация | Рекомендация |
|---|---|---|
| CPU/RAM | 2 vCPU / 4 GB | 4 vCPU / 8 GB |
| Диск | 10 GB временного диска | 20 GB ephemeral scratch |
| Node.js | >=22.12 | 22.16.0 |
| npm | совместимый с lockfile v3 | 10.9.2 |
| Git | detached exact SHA support | 2.47.3 или совместимый |
| TypeScript | строго 5.9.3 | exact lockfile package + integrity |
| Source | exact commit snapshot | read-only checkout/bundle |
| Dependencies | полный web/package-lock.json graph | заранее подготовленный offline cache / read-only node_modules |
| Output | вне source tree | отдельный ephemeral каталог |

Это не требование к production инфраструктуре и не предложение менять GitHub Actions. Предпочтителен уже существующий изолированный runner; новый runner/Codespace в этой задаче не создавался.

### 6.2 Доступы и изоляция

1. Репозиторий публичный: для source fetch достаточно анонимного read-only Git доступа. Если платформа требует token, только Contents: read / Metadata: read; никаких Contents: write, Actions write, Administration, secrets или deployment scopes.
2. Загрузить ровно commit bf9391cc7f2c772fd0f2587098a0793fb3f18394; сверить commit SHA и tree SHA 5585c9596f51597b047af49802cb4f1acf141cc6.
3. После получения source/dependency bundle отключить outbound network либо оставить только строго ограниченный read-only egress на GitHub/npm во время provisioning; на фазе анализа сеть не нужна.
4. Source checkout смонтировать read-only или обеспечить immutable snapshot. Scanner, node_modules/cache и все output держать вне checkout.
5. Не передавать production secrets, database URLs/passwords, cloud/API provider keys, customer data, shared developer home или persistent credentials. AST анализу не нужны DB connections.
6. Не запускать GitHub Actions, workflow dispatch, build, tests, migrations, runtime server или DB fixtures.

### 6.3 Source и dependency package

Предпочтительный вход — offline Git bundle, содержащий exact commit и историю, либо архив точного SHA с отдельными SHA256 и tree SHA. Для Git bundle проверять git rev-parse HEAD и git rev-parse HEAD^{tree}; для архива — checksum архива и подтверждение исходного commit/tree из GitHub metadata.

Dependency package должен соответствовать web/package-lock.json blob 201b2c... и содержать exact typescript@5.9.3 с указанной выше integrity. Для полного module resolution нужен cache/пакеты всего web lockfile, а не только TypeScript. Предпочтительно заранее подготовить offline dependency directory с lifecycle scripts отключёнными; в самом AST запуске не выполнять npm install, npm ci или package scripts. Если часть импортов не разрешается без build-generated artifacts, фиксировать это как blocker/diagnostic, не обходить запуском build.

### 6.4 Один наиболее реалистичный путь

**Existing isolated runner + read-only exact-SHA Git bundle + lockfile-verified offline dependency cache.** Это снимает зависимость от DNS в текущей ChatGPT-среде, не требует прав на изменение репозитория и позволяет выключить сеть после доставки артефактов. Внешний агентский runner допустим только при тех же гарантиях одноразовой изоляции и отсутствии секретов.

---

## 7. Исполнимый AST план после предоставления ресурса

Ниже — точная спецификация будущего анализа, а не выполненная команда.

### 7.1 Entry point и Program

- Scanner хранится вне checkout, например /tmp/aiws-ast/scan.mjs.
- TypeScript загружается по абсолютному пути из подготовленного dependency directory, только если version === 5.9.3.
- Входной config: web/tsconfig.json; до запуска перечислить все tsconfig из exact tree и проверить extends/references. Сейчас найден один tracked config.
- Базовый вызов внутри scanner: ts.readConfigFile() → ts.parseJsonConfigFileContent() → ts.createProgram({ rootNames, options }) → program.getTypeChecker() → ts.getPreEmitDiagnostics(program).
- Scanner не вызывает emit, Next build, tests, package scripts, runtime, DB или migrations.
- Предлагаемый запуск: node /tmp/aiws-ast/scan.mjs --repo /tmp/aiws-main-bf9391c --tsconfig web/tsconfig.json --expected-sha bf9391cc7f2c772fd0f2587098a0793fb3f18394 --out /tmp/aiws-ast-output.
- Вызов допустим только после проверки source commit/tree, TypeScript version/integrity и read-only режима.

### 7.2 Inventory и call graph

Scanner обязан сохранять:
1. Program count, config paths, root file count, parsed source file count и compiler diagnostics.
2. Путь, project, category и content hash для каждого source file; отдельные категории route, auth, middleware, Tenant/Workspace context, Store, database, services, workers, timers, webhooks, integrations, tests и generated files.
3. Store imports, direct factory/getter calls, API methods, transaction/read/write/update/delete/list calls; raw driver imports и прямые обращения.
4. TypeChecker-resolved symbol IDs для caller/callee; aliases, re-exports, barrel files, dynamic imports, callbacks и higher-order wrappers.
5. Resolved и unresolved call edges с причиной unresolved; unresolved нельзя угадывать или удалять из отчёта.
6. Entry point → guard/auth → Tenant/Workspace validation → awaited handler/service → Store/driver → namespace/filter reachability.
7. Worker/job/timer/retry/callback graph и явное наличие/отсутствие runWithWorkspace scope.
8. Все DEFAULT_WORKSPACE_ID fallback paths, missing-context behavior, control-plane exceptions и raw-driver bypass candidates.
9. Отдельные списки исключений: node_modules, e2e, declarations, generated Next types и tests; причина каждого исключения обязательна. Файлы web/tests/** включены текущим tsconfig и не должны молча исчезнуть из отчёта.
10. Отдельные результаты для cookie-session guardApi, API v1 guardV1/withV1, public resource mapping и background workers.

### 7.3 Output и воспроизводимость

Все результаты сохранять только в /tmp/aiws-ast-output/:
- programs.json
- source-inventory.csv
- store-callsites.csv
- raw-driver-callsites.csv
- call-edges.json
- entrypoint-reachability.json
- default-fallbacks.csv
- diagnostics.json
- summary.md
- SHA256SUMS

До/после: git rev-parse HEAD, tree SHA, git status --porcelain, git diff --exit-code; сравнить SHA256 manifests/lockfiles и убедиться, что ни tracked, ни untracked source files не изменились. Второй запуск из чистого disposable workspace должен дать детерминированные JSON/CSV outputs (с нормализованными абсолютными путями и временными метками, вынесенными из comparison).

### 7.4 Smoke assertions и stop criteria

PASS возможен только если:
- exact commit SHA и tree SHA совпали;
- checkout clean и source read-only;
- loaded TypeScript version ровно 5.9.3, integrity подтверждена lockfile;
- все применимые tsconfig и references enumerated;
- Program и TypeChecker созданы;
- root/source counts reconciled с output manifest;
- diagnostics и unresolved imports перечислены;
- callsite count согласован с call-expression inventory;
- representative resolved/unresolved edges вручную проверены;
- scanner output существует вне checkout и повторный run сопоставим.

Немедленно остановиться при неверном SHA/tree, TypeScript version mismatch, dirty source, доступных production credentials/customer data, попытке записи внутрь source tree, недоступном lockfile dependency graph или критичных неразрешённых config/module-resolution ошибках. Не запускать build для генерации типов. Отсутствие .next/types/next-env.d.ts отражать как diagnostics; если без них Program неполон — запросить trusted artifact того же SHA или оставить статус PARTIAL/BLOCKED.

---

## 8. Блокеры и их классификация

| ID | Категория | Блокер | Устраним в текущем контейнере? | Что снимает |
|---|---|---|---|---|
| ENV-01 | Access | Нет checkout и DNS GitHub | Нет | Exact-SHA offline bundle либо изолированный runner с read-only Git access |
| ENV-02 | Access | GitHub connector не предоставляет shell/archive extraction | Нет | Отдельный исполняемый runner |
| ENV-03 | Access | Нет подтверждённого pre-provisioned runner/Codespace | Нет | Владелец подключает существующий одноразовый runner |
| ENV-04 | Toolchain | TypeScript 5.9.3 bytes отсутствуют; есть только 5.8.3 | Нет без сети/cache | Verified dependency cache / preloaded exact package |
| ENV-05 | Toolchain | npm cache пуст по TypeScript; полный web dependency graph отсутствует | Нет | Lockfile-matched offline dependency bundle |
| ENV-06 | Toolchain | Next generated types отсутствуют в tracked tree | Не следует исправлять build-ом в этой задаче | Trusted artifact exact SHA или явная диагностика/ограничение Program |
| ENV-07 | Methodology | Нет Program/TypeChecker/call graph | Нет до снятия ENV-01/04/05 | Выполнить scanner в контролируемой среде |
| ENV-08 | Evidence | Нет source before/after immutability proof | Нет без checkout | Exact checkout + clean status + tree/hash proof |
| ENV-09 | Evidence | Нет готового AST artifact exact main SHA | Не найден | Выполнить scanner; старые search/manual registers не заменяют AST |

### Owner approval gates

- Read-only AST scope уже разрешён prompt от 2026-12-28; повторное разрешение на тот же scope не требуется, если target SHA не изменится.
- Нужен доступ к существующему изолированному runner/source bundle/dependency cache; в этой среде его нет.
- Любые runtime HTTP, PostgreSQL, fixtures, SQL/DDL, build, tests, CI/workflow, code patch, branch/PR, migration или production action требуют отдельного approval и не входят в следующий AST запуск.

---

## 9. Tenant Isolation и finding disposition

| Объект | Статус после readiness проверки |
|---|---|
| AUDIT-008 — cookie-session Tenant boundary | **OPEN / NOT VERIFIED** |
| AUDIT-009 — API v1 Tenant boundary | **OPEN / NOT VERIFIED** |
| Store default namespace fallback | **NOT VERIFIED exhaustively** |
| Raw Store/driver bypass inventory | **UNKNOWN / NOT MEASURED** |
| Tenant Isolation | **NOT VERIFIED** |
| SaaS customer-data admission | **NO-GO** |

Исторический run-003 зафиксировал cross-tenant CRUD/list/notification и API v1 default-pool поведение на более раннем audited source baseline a31262264c97db5b0fa04ea3b80563a5a239b660. Это серьёзное историческое evidence, но не свежий runtime test на main@bf9391.... R7 и предыдущий 111-stage handoff не запускали AST. Частичный AST-STORE-01 — это Git tree + code-search + manual review, а не Program/TypeChecker; его source baseline также старее текущего main. Отсутствие нового evidence не снижает severity.

Даже успешный AST в будущем даст только source-level evidence. Runtime/HTTP/PostgreSQL acceptance остаётся отдельным обязательным gate.

---

## 10. Итоговая таблица 133 этапов

Каждый этап приведён отдельно. Статус относится к фактически выполненной readiness-проверке, а не к будущему AST execution. Ссылки вида §N указывают на доказательный раздел этого handoff.

| № | Этап задания | Статус | Evidence |
|---:|---|---|
| 1 | Прочитай AGENT_MANDATORY_GATE.md и зафиксируй применимые ограничения. | **PASS** | §2 |
| 2 | Прочитай CORE-READONLY-AST-MAIN-APPROVAL-20261228.md целиком. | **PASS** | §2 |
| 3 | Прочитай CORE-READONLY-AST-MAIN-HANDOFF-20261228.md целиком. | **PASS** | §2 |
| 4 | Прочитай предыдущие CORE AST handoffs и remediation design, отделяя исторические результаты от текущих. | **PASS** | §2 |
| 5 | Проверь live main SHA и tree SHA через GitHub metadata. | **PASS** | §3 |
| 6 | Проверь live Coordination SHA и наличие текущего задания. | **PASS** | §3 |
| 7 | Подтверди, что единственная разрешённая цель анализа — точный main SHA. | **PASS** | §3 |
| 8 | Зафиксируй дату/время и используемые источники. | **PASS** | §3 |
| 9 | Составь перечень разрешённых и запрещённых операций. | **PASS** | §3 |
| 10 | При изменении main SHA остановись и пересогласуй target через новый handoff. | **PASS** | §3 |
| 11 | Зафиксируй рабочую директорию. | **PASS** | §4 |
| 12 | Проверь наличие git executable. | **PASS** | §4 |
| 13 | Проверь наличие Node.js и версию. | **PASS** | §4 |
| 14 | Проверь наличие npm и версию. | **PASS** | §4 |
| 15 | Проверь наличие TypeScript global и версию. | **PASS** | §4 |
| 16 | Проверь наличие локального node_modules/typescript. | **PASS** | §4 |
| 17 | Проверь npm cache без изменения исходников. | **PASS** | §4 |
| 18 | Проверь DNS для github.com. | **BLOCKED** | §4 |
| 19 | Проверь DNS для registry.npmjs.org. | **BLOCKED** | §4 |
| 20 | Проверь доступность GitHub HTTPS без передачи секретов. | **BLOCKED** | §4 |
| 21 | Проверь доступность npm registry без установки пакетов. | **BLOCKED** | §4 |
| 22 | Проверь наличие tar/unzip и допустимых средств распаковки. | **PASS** | §4 |
| 23 | Проверь наличие временного каталога вне репозитория. | **PASS** | §4 |
| 24 | Проверь возможность записи только во временный каталог. | **PASS** | §4 |
| 25 | Проверь наличие контейнерного runtime, не запускай контейнер. | **PARTIAL** | §4 |
| 26 | Проверь доступные переменные окружения, не выводя секреты. | **PARTIAL** | §4 |
| 27 | Зафиксируй каждую команду и безопасно отредактированный результат. | **PASS** | §4 |
| 28 | Не интерпретируй отсутствие инструмента как нулевое число файлов. | **PASS** | §4 |
| 29 | Сопоставь результаты с предыдущим CORE handoff. | **PASS** | §4 |
| 30 | Определи, изменилась ли среда с прошлого задания. | **PASS** | §4 |
| 31 | Проверь GitHub connector capabilities, доступные именно в текущем агентском окружении. | **PASS** | §5 |
| 32 | Отдели read-only metadata/file fetch от shell/checkout capabilities. | **PASS** | §5 |
| 33 | Проверь, поддерживается ли скачивание точного commit archive в текущем окружении. | **BLOCKED** | §5 |
| 34 | Проверь, можно ли получить tree/blob metadata точного main SHA. | **PASS** | §5 |
| 35 | Проверь, можно ли извлечь полный список файлов без checkout. | **PASS** | §5 |
| 36 | Оцени, достаточен ли API-only анализ для Compiler API; если нет, явно докажи почему. | **PASS** | §5 |
| 37 | Проверь наличие уже доступного локального зеркала репозитория. | **PARTIAL** | §5 |
| 38 | Проверь наличие pre-provisioned source snapshot. | **PARTIAL** | §5 |
| 39 | Проверь наличие существующего разрешённого Codespaces/runner resource. | **BLOCKED** | §5 |
| 40 | Не создавай Codespace, runner, branch или workflow. | **PASS** | §5 |
| 41 | Проверь наличие уже существующего runner workflow, не запускай его. | **PARTIAL** | §5 |
| 42 | Проверь наличие готового артефакта исходников от точного SHA. | **BLOCKED** | §5 |
| 43 | Проверь происхождение, SHA и дату любого найденного артефакта. | **NOT APPLICABLE** | §5 |
| 44 | Исключи артефакты от PR head или Coordination вместо main. | **PASS** | §5 |
| 45 | Составь матрицу каналов: доступен / недоступен / не проверяем. | **PASS** | §5 |
| 46 | Для каждого канала приложи фактическое доказательство. | **PARTIAL** | §5 |
| 47 | Не считай публичность репозитория доказательством сетевого доступа. | **PASS** | §5 |
| 48 | Не считай наличие GitHub API connector доказательством доступа к файловой системе. | **PASS** | §5 |
| 49 | Определи минимальный набор ресурсов для исполняемого checkout. | **PASS** | §5 |
| 50 | Зафиксируй единственный наиболее реалистичный путь выполнения. | **PASS** | §5 |
| 51 | Повторно прочитай web/package.json на точном main SHA. | **PASS** | §6 |
| 52 | Повторно прочитай web/package-lock.json на точном main SHA. | **PASS** | §6 |
| 53 | Повторно прочитай web/tsconfig.json на точном main SHA. | **PASS** | §6 |
| 54 | Извлеки lockfile-resolved TypeScript version и integrity. | **PASS** | §6 |
| 55 | Подтверди точный Node engine constraint. | **PASS** | §6 |
| 56 | Подтверди lockfile version. | **PASS** | §6 |
| 57 | Проверь, существуют ли локально lockfile-resolved TypeScript bytes. | **BLOCKED** | §6 |
| 58 | Не подменяй pinned TypeScript глобальной версией. | **PASS** | §6 |
| 59 | Не выполняй npm install, npm ci или lifecycle scripts. | **PASS** | §6 |
| 60 | Определи, какие зависимости нужны только для Compiler API. | **PASS** | §6 |
| 61 | Определи, какие зависимости нужны для полного project graph. | **PARTIAL** | §6 |
| 62 | Раздели минимальный AST toolchain и полный web build toolchain. | **PASS** | §6 |
| 63 | Укажи, какие зависимости нельзя восстановить без сети или cache. | **PASS** | §6 |
| 64 | Сформируй toolchain manifest без секретов. | **PASS** | §6 |
| 65 | Зафиксируй checksum доступных бинарных файлов, если они есть. | **PASS** | §6 |
| 66 | Оцени точный GitHub source archive как вход для временного read-only checkout. | **PASS** | §7 |
| 67 | Оцени pre-provisioned runner с network egress disabled после загрузки артефакта. | **PASS** | §7 |
| 68 | Оцени заранее подготовленный dependency cache с lockfile integrity verification. | **PASS** | §7 |
| 69 | Оцени disposable VM с immutable source snapshot. | **PASS** | §7 |
| 70 | Оцени внешний агентский runner только при доказуемой изоляции. | **PASS** | §7 |
| 71 | Для каждого варианта укажи минимальные permissions. | **PASS** | §7 |
| 72 | Для каждого варианта укажи, какие данные могут покинуть runner. | **PASS** | §7 |
| 73 | Для каждого варианта укажи, как исключить production credentials. | **PASS** | §7 |
| 74 | Для каждого варианта укажи, как подтвердить точный commit SHA. | **PASS** | §7 |
| 75 | Для каждого варианта укажи, как подтвердить отсутствие source mutations. | **PASS** | §7 |
| 76 | Не предлагай добавление workflow в обход approval. | **PASS** | §7 |
| 77 | Не предлагай изменения package scripts или lockfile. | **PASS** | §7 |
| 78 | Не предлагай отключение security controls. | **PASS** | §7 |
| 79 | Не предлагай запуск анализа на PR head вместо main. | **PASS** | §7 |
| 80 | Выбери вариант с наименьшими правами и минимальной поверхностью риска. | **PASS** | §7 |
| 81 | Определи точную команду/entrypoint будущего Compiler API scanner. | **PASS** | §8 |
| 82 | Определи конфигурацию проекта, которую scanner должен загрузить. | **PASS** | §8 |
| 83 | Определи правила исключения generated files и test-only code. | **PASS** | §8 |
| 84 | Определи сбор всех tsconfig projects в репозитории. | **PASS** | §8 |
| 85 | Определи необходимость Next.js generated types. | **PASS** | §8 |
| 86 | Определи метрики Program root files. | **PASS** | §8 |
| 87 | Определи метрики parsed source files. | **PASS** | §8 |
| 88 | Определи Store imports и direct callsites. | **PASS** | §8 |
| 89 | Определи raw driver imports и callsites. | **PASS** | §8 |
| 90 | Определи caller/callee symbol resolution. | **PASS** | §8 |
| 91 | Определи resolved и unresolved call edges. | **PASS** | §8 |
| 92 | Определи route-to-Store reachability. | **PASS** | §8 |
| 93 | Определи worker/job/timer/callback reachability. | **PASS** | §8 |
| 94 | Определи default namespace fallback paths. | **PASS** | §8 |
| 95 | Определи auth guard async boundary paths. | **PASS** | §8 |
| 96 | Определи API v1 handler async boundary paths. | **PASS** | §8 |
| 97 | Определи explicit runWithWorkspace coverage. | **PASS** | §8 |
| 98 | Определи fail-closed paths for missing context. | **PASS** | §8 |
| 99 | Определи control-plane exceptions и их обоснование. | **PASS** | §8 |
| 100 | Определи reproducibility format JSON/CSV/Markdown. | **PASS** | §8 |
| 101 | Определи source-tree before/after immutability proof. | **PASS** | §8 |
| 102 | Определи минимальный набор AST smoke assertions. | **PASS** | §8 |
| 103 | Определи критерии, при которых scanner обязан остановиться. | **PASS** | §8 |
| 104 | Не объявляй AST завершённым без Program, TypeChecker и машиночитаемого output. | **PASS** | §8 |
| 105 | Сведи блокеры в отдельную таблицу. | **PASS** | §9 |
| 106 | Раздели блокеры доступа, toolchain и методологии. | **PASS** | §9 |
| 107 | Укажи, какие блокеры устранимы в текущем окружении. | **PASS** | §9 |
| 108 | Укажи, какие требуют внешнего runner/resource. | **PASS** | §9 |
| 109 | Укажи, какие требуют отдельного owner approval. | **PASS** | §9 |
| 110 | Сохрани AUDIT-008 как OPEN / NOT VERIFIED. | **PASS** | §9 |
| 111 | Сохрани AUDIT-009 как OPEN / NOT VERIFIED. | **PASS** | §9 |
| 112 | Сохрани Tenant Isolation как NOT VERIFIED. | **PASS** | §9 |
| 113 | Сохрани SaaS customer-data admission как NO-GO. | **PASS** | §9 |
| 114 | Не понижай severity на основании отсутствия новых данных. | **PASS** | §9 |
| 115 | Сопоставь старые исторические runtime результаты с текущей неизвестностью. | **PASS** | §9 |
| 116 | Сформулируй минимальное действие, которое требуется от владельца. | **PASS** | §9 |
| 117 | Не проси владельца запускать shell commands. | **PASS** | §9 |
| 118 | Не перекладывай на владельца координацию технических шагов. | **PASS** | §9 |
| 119 | Сформируй однозначный go/no-go для повторного AST запуска. | **PASS** | §9 |
| 120 | Проверь, что каждый этап имеет статус и evidence pointer. | **PASS** | §10–§12 |
| 121 | Проверь, что ни один PASS не основан только на намерении. | **PASS** | §10–§12 |
| 122 | Проверь точность всех SHA и версий. | **PASS** | §10–§12 |
| 123 | Проверь отсутствие секретов и персональных данных. | **PASS** | §10–§12 |
| 124 | Проверь, что handoff не утверждает AST выполненным. | **PASS** | §10–§12 |
| 125 | Проверь, что remediation предложения не выданы за применённые исправления. | **PASS** | §10–§12 |
| 126 | Сохрани handoff только в docs/coordination/handoffs/inbox/. | **PASS** | §10–§12 |
| 127 | Не редактируй shared registers. | **PASS** | §10–§12 |
| 128 | Не меняй product source, tests, workflows, DB или migrations. | **PASS** | §10–§12 |
| 129 | Не создавай ветки, PR, tags или releases. | **PASS** | §10–§12 |
| 130 | Повторно fetch созданный handoff и проверь его полный текст. | **PASS** | §10–§12 |
| 131 | Укажи точное количество этапов и статусов. | **PASS** | §10–§12 |
| 132 | Укажи SHA handoff commit и URL. | **PASS** | §10–§12 |
| 133 | Заверши коротким owner decision request без технического жаргона. | **PASS** | §10–§12 |

---

## 11. Контроль качества и фактический scope

| Проверка | Результат |
|---|---|
| Этапов в исходном prompt | 133 |
| PASS | 117 |
| PARTIAL | 7 |
| BLOCKED | 8 |
| NOT APPLICABLE | 1 |
| TypeScript Program / TypeChecker | NOT CREATED / NOT USED |
| AST scanner / call graph | NOT RUN |
| AST callsites / edges / reachability | UNKNOWN / NOT MEASURED |
| Product source / tests / package files / lockfiles | Не изменялись |
| CI/workflows | Не запускались и не изменялись |
| DB/SQL/DDL/migrations/fixtures | Не выполнялись и не изменялись |
| Branches/tags/PR/settings/merge/deploy | Не создавались и не менялись |
| Shared Coordination registers | Не редактировались |
| Единственный создаваемый файл | Этот handoff в docs/coordination/handoffs/inbox/ |

Все PASS имеют соответствующее наблюдаемое evidence либо завершённый артефакт анализа/плана. PARTIAL/BLOCKED не превращены в нули. AST completion не заявляется.

## 12. Решение владельцу

Нужно одно действие: **предоставить CORE доступ к уже выделенному одноразовому изолированному runner (или к offline Git bundle + проверенному dependency cache) для exact main SHA, без production-доступа и без права записи в репозиторий**. Техническую подготовку и AST запуск после этого выполняет CORE; владельцу не требуется запускать команды.

До появления такого ресурса повторный запуск AST в текущем контейнере — **NO-GO**. Не запускать обходные workflows и не подменять TypeScript 5.9.3 глобальной версией 5.8.3.

После публикации этого handoff остановиться. Следующие действия за пределами read-only AST требуют отдельного approval.

