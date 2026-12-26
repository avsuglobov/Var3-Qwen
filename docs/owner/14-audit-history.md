## 2026-12-22 — комплексный runtime-аудит main и UI-аудит PR #124

### Run-001 на `main@16d9470c469659dd448224f1be9c0c83fc6aa685`
**Источник:** PR [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125), ветка `audit/comprehensive-runtime-verification-2026-12-22`, audit HEAD `c1d26c1c7993c800e7397af120ef21c2ad6a592e`. PR содержит 69 файлов только в `docs/audits/`; CI PR #125 — 10/10 success. Артефакты и полный реестр дефектов пока находятся в открытой ветке, не в main.

- Typecheck PASS; production build PASS.
- Vitest: 1 234 passed / 1 failed / 7 skipped из 1 242; единственный провал `tests/tac-keys.test.ts` — нужен PostgreSQL.
- Browser e2e: отчёт заявляет 9 PASS / 5 FAIL, но таблица перечисляет 12 строк и 7 наборов NOT RUN; требуется сверка счётчиков до принятия отчёта.
- Workspace isolation: 18/18 PASS на file-драйвере (два пользователя и один пользователь/две области). Это не Tenant/PG acceptance.
- PostgreSQL runtime — BLOCKED; семь e2e наборов — NOT RUN.
- AUDIT-001…007: 1 High, 4 Medium, 2 Low; ни один не считается закрытым в main.

### UI-аудит PR #124
Run [#51073233102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51073233102), job `157698947946`, SHA `54e889a00f2d5665875eb531f67e792455d01681`: общий job success, но P1b fail=1 и P5 fail=1. Artifact [17554037567](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51073233102/artifacts/17554037567) содержит `findings.md`, `coverage.md`, `manifest.csv` и `audit-index.pdf` (250 валидных строк manifest); исходных PNG в ZIP нет. Автоматические находки: 13 critical, 2 important, 223 minor на уровне снимков; это не 238 уникальных подтверждённых дефектов — требуется ручная дедупликация и проверка ожидаемых 401/403/404.
# История аудитов и контрольных проверок

## Аудит и приёмка после объединения CORE + UI — 2026-12-26 21:32 UTC+07

### Merge и CI evidence
- CORE/W-4 PR #127 merged в main: merge commit [ede4e0c3](https://github.com/avsuglobov/Var3-Qwen/commit/ede4e0c3b94e6537c05a5d12a4dc8b570dbf3b91), source head f841bed6.
- W-4 TC/TX acceptance [#51952256497](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256497) и CI/outbox matrix [#51952256487](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51952256487): SUCCESS; PostgreSQL 16/17.
- CORE merge CI [#51954522331](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522331): 4/4 SUCCESS; provisioning matrix [#51954522318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954522318): 5/5 SUCCESS.
- UI PR integration [#51954920509](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920509): 4/4 SUCCESS; UI audit capture [#51954920422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954920422): P1 capture SUCCESS, full post-processing skipped.
- Final CORE+UI merge commit [ee76655f](https://github.com/avsuglobov/Var3-Qwen/commit/ee76655f26b7341cdd842bf4647c7ae0e1d43263); main merge CI [#51954945832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51954945832): 4/4 SUCCESS.
- Current docs-only main HEAD [bdf5fdc2](https://github.com/avsuglobov/Var3-Qwen/commit/bdf5fdc2afd3c554e8fd3e76794aa12bb4533753); CI [#51961370129](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51961370129): 4/4 SUCCESS.

### Отдельная программа сквозной приёмки
docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md фиксирует 53 сценария APP/AUTH/FLOW/TEN/LIFE/PLAN/AI/SEC/REL. На текущем просмотренном документе все 53 строки имеют статус NOT RUN. Следовательно, merge и зелёный CI подтверждают автоматические jobs, но не полную authenticated browser, multi-Tenant, billing, AI usage, lifecycle и recovery acceptance.

### Ограничения обзора
В этом scheduled review код и тесты не запускались локально; использованы GitHub refs, PR metadata, compare, exact workflow runs/jobs и документы. Global Actions feed не полностью пагинирован; точные relevant runs проверены отдельно. Неизвестные/не выполненные сценарии не переводились в PASS.


## 2026-12-21 — актуализация GitHub и PR #121
**База:** `main @ 3f4d61ff3d411c2f163a88211fca5518a972e948`  
**Метод:** read-only проверка GitHub repository metadata, branches, PRs, commit history, Actions runs и controlling acceptance records.  
**Ограничение:** это не новый полный статический аудит исходного кода и не penetration test.

### Установленные факты
- PR #121 объединён в main 21.12.2026 14:26:49 UTC.
- На merge SHA main GitHub Actions: 7/7 checks success.
- PR #121 разделяет обычное SaaS merge и критический OFQ-1 enablement.
- Critical OFQ-1 execution остаётся DENY-BY-DEFAULT / DISABLED.
- Внешний WORM audit provider, независимый execution hold, independent security review и полная операционная репетиция остаются prerequisites для critical operations.
- D1 реальная workflow-to-manifest provenance явно отложена; полная TAC-09 real-artifact provenance acceptance не заявлена.
- PR #122 SaaS Product Foundation остаётся Draft и не слит; его описание указывает отсутствие PG/TAC/TM provider, реальных API/workers и локальных тестов/PG tests.
- На последнем снимке PR #120 UI-аудит выполнялся; на PR #119 UI-аудит завершился failure.

### Ubuntu / F-02 — граница доказательств
PR #121 признаёт сообщённое владельцем событие запуска Ubuntu Server. Однако статус сформулирован как **SERVER STARTUP REPORTED; FULL F-02 REHEARSAL ACCEPTANCE NOT ESTABLISHED**. Это не равно полной staging acceptance. CI ubuntu-latest, AI-agent sandbox и собственный постоянный сервер должны учитываться отдельно.

## 2026-12-21 — прежний статический аудит SaaS AI
**Тип:** статический просмотр выбранных файлов AI Gateway, providers, reply route, STT, workspace context, auth/secrets, prompt defense, web search/knowledge, eval и billing usage.  
**Ограничение:** не penetration test и не production runtime audit; находки требуют повторной проверки актуального main.

Темы: атомарность usage reservation, единый учёт LLM/STT/search, коммерческий биллинг, доверие к истории диалога, PII masking, тайм-ауты/retry, идемпотентность, SSRF, мультимодальность и usage analytics. Подробности — [реестр рисков](12-known-risks-and-issues.md).

## Исторические инфраструктурные проверки
Предыдущие отчёты фиксировали CI/agent sandbox проверки PostgreSQL 16/17, WAL continuity, cleanup safety, monitoring, L1 matrix и PITR restore drills. Часть дополнительных job'ов не была включена в основной workflow из-за ограничений GitHub API scope. Поэтому локальный/песочный PASS нельзя автоматически считать встроенным CI gate.

## Правило новых записей
Указывать дату, ветку, полный SHA, метод, сценарии, результаты, ограничения, внешний/операционный статус и решение владельца. Не переносить PASS с одного SHA на другой.

## 2026-12-22 — повторная CI-проверка PR #123 на HEAD `4a7511f0415fb107a365f0f9b608e27db26c17a0`

**Источник:** [PR #123](https://github.com/avsuglobov/Var3-Qwen/pull/123), [CI run #51086315122](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51086315122), [head commit](https://github.com/avsuglobov/Var3-Qwen/commit/4a7511f0415fb107a365f0f9b608e27db26c17a0).

- CI: 103 test files passed; **1 295/1 295 tests PASS**; typecheck, lint, check:colors, eval:ai dry-run (18 кейсов) и production build PASS.
- Security e2e R4/R4b/R5 — PASS. Отдельные migration/provisioning jobs PG16/PG17 — PASS.
- На SHA зарегистрировано 23 check-runs: 22 success, 1 skipped; из 12 workflow runs один UI-аудит SKIPPED.
- PR остаётся Draft, 220 ahead / 34 behind, 169 файлов. Результат относится только к этому HEAD и не означает merge/owner acceptance или runtime Tenant isolation на PostgreSQL.
- Предыдущий HEAD `5ebe59d631fc` имел 1 286 passed / 9 failed; сохраняется как историческая контрольная точка, но не как текущий результат.


## 2026-12-22 15:18 UTC — W-3.1 PostgreSQL live suite и сверка Block A

### PR #123 — новый проверенный HEAD

- PR [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123), branch `saas/w3-1-tenant-control-plane`, HEAD [b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8), commit от 2026-12-22 15:03:56 UTC. Изменён файл `web/tests/postgres-tenancy.test.ts`: нормализация PostgreSQL bigint membership version.
- CI [#51090405977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090405977): 103 test files, **1 296/1 296 PASS**; typecheck, lint, check:colors, eval:ai dry-run, production build и security e2e R4/R4b/R5 PASS.
- W-3.1 live Tenant integration [#51090406149](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090406149): 8/8 PASS на PG16 и 8/8 PASS на PG17; push run [#51090392857](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51090392857) повторил 8/8 на обеих версиях.
- На HEAD 27 check-runs: 26 success, 1 skipped (UI-аудит). Это не означает полного UI acceptance. PR остаётся Draft, не слит.
- Main owner-doc commit [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179) прошёл CI [#51091585014](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51091585014); application code после PR #121 не менялся.

### Block A — исторические findings и сверка с main

Ветка `audit/block-a-independent-security-audit-publication` не имеет PR и содержит отчёт по более раннему SHA PR #121. В current main найдены code-level изменения, соответствующие F-01…F-05: runtime relation ACL checks + regression tests; TLS verification через `pg_stat_ssl` + tests; BOM-less UTF-16 decoding + tests; одинаковый `runner_version=0.2.0` в SQL/Python. F-06/F-07 остаются design-review items. Полная независимая повторная приёмка не проводилась. Summary отчёта требует исправления: в findings два LOW (F-03, F-05), а summary считает один.

### Исторический hotfix P0-1 — исправление уже в main

Исходная ветка `hotfix/prefs-gc-p0` не имеет PR, но её основной guard реализован в main через PR #60 и commit [744267c](https://github.com/avsuglobov/Var3-Qwen/commit/744267cc4244efc661af5025a15ccd9c607f6e01); regression test `web/tests/postgres-blob-gc.test.ts` присутствует в main. Ветка является кандидатом на архивирование только после owner approval.

## 2026-12-23 — актуализация статуса публикаций и W-3.1

- PR #123 W-3.1 merged в main: `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`; финальный HEAD `7c539d87ad69a2cc865088ad16c9697868563e87`; Main CI 1,306 tests, PG16 11/11, PG17 11/11. UI audit skipped.
- PR #125 merged docs-only: run-001 отчётность; findings остаются findings, а не автоматически закрытые дефекты.
- PR #128 merged docs-only: Block A independent security audit package; отчёт указывает F-01…F-05 с code-level follow-up, F-06/F-07 требуют review.
- PR #124 merged UI touch polish; PR #126 merged dependency update.
- PR #127 W-4 проверки на HEAD `51502aac` были queued; не считать их пройденными.

## Актуализация опубликованных аудитов — 2026-12-23 14:43 UTC

### Run-001 — PR #125 merged docs-only
- [PR #125](https://github.com/avsuglobov/Var3-Qwen/pull/125) merged в main, merge [4bc84e92f4c72a056a9b78c0041b4544a31e956a](https://github.com/avsuglobov/Var3-Qwen/commit/4bc84e92f4c72a056a9b78c0041b4544a31e956a); 69 файлов в docs/audits/.
- Отчёт run-001 фиксирует AUDIT-001…007 на более раннем code snapshot. Merge отчёта не означает исправление findings.
- AUDIT-001 имеет code-level remediation в main: explicit public DTO в web/app/api/auth/users/route.ts.
- AUDIT-004 получил skip guard при отсутствии DB URL; текущий main CI запускает PostgreSQL service.
- AUDIT-005/006 получили code-level remediation в PR #123: durable Tenant resolver, membership fail-closed и отсутствие global-role fallback для Tenant data.
- AUDIT-002 остаётся открытым по документации обязательного TAC keyring; проверены DEPLOY.md, .env.production.example, web/.env.example.
- AUDIT-003/AUDIT-007 требуют повторного полного UI/e2e run после PR #124; текущий main HEAD не имеет отдельного подтверждения полного UI audit.

### Block A independent security audit — PR #128 merged docs-only
- [PR #128](https://github.com/avsuglobov/Var3-Qwen/pull/128) merged в main, merge [6ed339438deeb512b1c935c3a16f3c8db1fabc52](https://github.com/avsuglobov/Var3-Qwen/commit/6ed339438deeb512b1c935c3a16f3c8db1fabc52); 24 audit files, 20 commits, только публикация материалов.
- F-01/F-02 runtime ACL drift: [694e8f2](https://github.com/avsuglobov/Var3-Qwen/commit/694e8f21335f56090d0ec27af119e26a461ee5ba), regression tests [532e52b](https://github.com/avsuglobov/Var3-Qwen/commit/532e52b0cbf65723bf8cacdca5241202f1818139), PG16/PG17 result record [67751aa](https://github.com/avsuglobov/Var3-Qwen/commit/67751aacc45cdeeefee11a6370775d16e9e9d805).
- F-03 BOM-less UTF-16: [80a8917](https://github.com/avsuglobov/Var3-Qwen/commit/80a89177c9c3a5c940e65cab3f0f2d9640841f7e). F-04/F-05 TLS + runner_version parity: [9449520](https://github.com/avsuglobov/Var3-Qwen/commit/9449520fa594594c36ec3569b98238b0b377384f).
- На merge SHA PR #121 [3f4d61f](https://github.com/avsuglobov/Var3-Qwen/commit/3f4d61ff3d411c2f163a88211fca5518a972e948) GitHub показывает 7/7 checks success.
- F-06 (нет server-side target registry/identity authority) и F-07 (challenge authority самовыдаётся и сразу потребляется) остаются design-review items. Полная независимая повторная приёмка после code-level fixes не найдена.
- Phase 1 — внешний WORM provider, независимо контролируемый hold и серверная композиция — не подключена; критический OFQ-1 EXECUTE остаётся disabled. Ubuntu VM/systemd rehearsal не завершена.
- В audit package есть несогласованность summary/severity count относительно списка F-01…F-07; исходные отчёты не переписывать задним числом.

### Текущие доказательства main
- [CI #51323424037](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51323424037) на c1e347913a17b48c5da1f6cdd247adc2bacd6e01: 104 test files, 1 306/1 306 tests, typecheck/lint/color checks/eval:ai dry-run/production build — PASS; security E2E R4/R4b/R5 — PASS.
- Это подтверждает текущий main CI scope, но не коммерческую готовность и не external OFQ-1 Phase 1.

## Актуализация аудиторских доказательств — 2026-12-23 15:11 UTC

- PR [#125](https://github.com/avsuglobov/Var3-Qwen/pull/125) и [#128](https://github.com/avsuglobov/Var3-Qwen/pull/128) остаются docs-only публикациями; их merge не закрывает findings автоматически.
- Run-001: в текущем main найдены code-level remediation для AUDIT-001 (явный public DTO, `5b08d1e`), AUDIT-004 (skip guard для отсутствующего DB URL, `21fa837`) и AUDIT-005/006 (W-3.1 fail-closed Tenant authorization, `5b08d1e`, `38887b7`, `5febef5`). AUDIT-002 остаётся открытым из-за противоречивого DEPLOY.md и отсутствующих TAC keyring переменных в env examples. AUDIT-003/AUDIT-007 требуют полного повторного UI/e2e run.
- Block A: F-01/F-02 имеют runtime ACL checks и regression tests (`694e8f2`, `72b33f3`, `532e52b`); F-03 — BOM-less UTF-16 decoder (`80a8917`); F-04/F-05 — TLS check через `pg_stat_ssl` и runner version parity (`9449520`). F-06/F-07 остаются design items; независимая повторная приёмка после fixes не найдена.
- Реальная Ubuntu VM/systemd rehearsal и happy-path attestor acceptance остаются незавершёнными; Phase 1 external WORM/independent hold/server-side composition не подключена. Critical OFQ-1 EXECUTE disabled.
- Main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) на `76c1aa8` завершился success: 1 306 тестов, typecheck/lint/color checks, AI eval dry-run, production build и security E2E R4/R4b/R5. В test log остаётся pool-after-end diagnostic; он не изменил итог CI.
- W-4 current HEAD `ed567d1` не проверен: 14 Actions runs `action_required`, 0 check-runs. Более ранний run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) успешен на `8ab9888`, но шесть следующих commits не покрыты.

---

## 2026-12-24 — UI / W-4 audit status (2026-12-24 14:22 UTC)

- UI branch HEAD `eac08a8a04a2`; full UI audit [#51603468604](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51603468604) запущен на этом SHA и на момент повторной проверки остаётся `in_progress`; full build и P1a + checkpoint завершились success, P2 выполняется, P2–P5 и keyboard/a11y E2E ещё pending.
- Предыдущий UI audit [#51596033374](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51596033374) failed: timeout ожидания `[role="dialog"]` после `Ctrl+K`. Коммит `7c591948` разделил открытие dialog через видимый trigger и проверку keyboard shortcut. Это изменение harness, а не доказательство успешного UI audit.
- PR [#129](https://github.com/avsuglobov/Var3-Qwen/pull/129) merged в `UI-frontend` 2026-12-24 12:11:12Z; TAC key ID изменён с `-a11y-1` на `-test-1`, чтобы совпадать с `AIWS_TAC_ENV=test`. В main не попало.
- W-4 PR #127 current HEAD `2bc2eb69`: 27 check-runs (24 success / 2 failure / 1 skipped). CI #51602458853 failed на Vitest all-suites; W-0.1 migrations #51602458826 failed на PG16 и PG17. TC/TX PG16/PG17 acceptance #51602458856 и provisioning/security checks имеют success. Logs endpoint вернул 404, поэтому root cause двух failed workflows не установлен.
- Main CI [#51368084112](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51368084112) на docs-only HEAD `5adcc709` — success, 2/2 jobs.
- W-4 current compare: 513 ahead / 289 behind, 140 files; UI/W-4 overlap — один путь `.github/workflows/ui-audit.yml`.

---

## Повторная сверка — 2026-12-24 14:33 UTC

- UI audit #51603468604: full build и P1a + checkpoint завершились success; P2 выполняется; P2–P5 и keyboard/a11y E2E pending.
- Main HEAD до этого refresh: f1b78d514e4d; после code snapshot 5adcc709 добавлено 5 owner-doc commits, application code не менялся.
- W-4 #127 compare 513/294, UI-frontend 93/5 относительно main@f1b78. Job log 404 и причины W-4 failed workflows остаются неустановленными.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## 2026-12-25 14:55 UTC — полный GitHub и W-4/UI verification snapshot

- Main baseline before current doc series: `ec7b16fe`; current main HEAD before this update: `bab7dc26f4f088517893a30285444c0d626ebb53`; application-code snapshot: `5adcc709`.
- refs: 3; PRs: 129 (115 merged / 13 closed-unmerged / 1 open Draft #127). Branch pagination 3 + 0; PR pagination 100 + 29 + 0.
- W-4 HEAD [`a4c9abb`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7), 824 ahead / 301 behind current main after three owner-doc commits; 179 files (+20 547 / −81). 311 new commits after previous HEAD `2bc2eb69`.
- W-4 current CI [#51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673): FAILURE because PG16 and PG17 outbox/projection suites each had 7/7 errors (ambiguous `aggregate_sequence`). Quality tests/production build and security E2E succeeded. W-0.1 migrations, TC/TX, provisioning and security drift checks on same SHA succeeded.
- UI HEAD [`c0e5abf`](https://github.com/avsuglobov/Var3-Qwen/commit/c0e5abf2996894235d1e145e2b958d709ec8fc66), 129 ahead / 12 behind after three owner-doc commits; 58 files (+1 885 / −239), no open PR. Full UI audit [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) success on `5050e45`; Stage B/C still have separate acceptance gaps.
- One shared W-4/UI path: `.github/workflows/ui-audit.yml`. No duplicate current refs found.
- Global Actions feed 100/19 840 (partial); exact current-head runs checked. Main CI #51606619849 success on earlier docs-only main HEAD.
- Branch protection/rulesets remain unconfirmed; branch API reports `protected=false`.
- No application code, tests, workflows, runtime configuration, infrastructure, branch refs or PR states were changed by this audit.

## 2026-12-25 15:03 UTC — полный GitHub inventory и W-4 outbox/TC projection recheck

**Срез main:** [`201388c8d53b`](https://github.com/avsuglobov/Var3-Qwen/commit/201388c8d53bd9ba0e5a4826bf51112e8d43d46d) · application-code snapshot [`5adcc7090e6a`](https://github.com/avsuglobov/Var3-Qwen/commit/5adcc7090e6a0f963cb397783fe535b463f42b52). Между ними 12 docs-only commits; нового application-code merge не найдено.

- Branch refs: 3/3 (page 1 = 3, page 2 = 0).
- PRs: 129/129 (pages 1–2 = 100 + 29, page 3 = 0): 115 merged, 13 closed-unmerged, 1 open Draft #127.
- Main commits: 1 474/1 474 (pages 1–14 = 100 each, page 15 = 74, page 16 = 0). Сверка выявила 533 отсутствовавшие строки в прежнем commit index; они добавлены в `20-commit-history-index.md`.
- W-4: 824 unique commits / 179 files; PR #127 Draft, HEAD `a4c9abb`, compare 824/301. UI: 129 unique commits / 58 files; HEAD `c0e5abf`, compare 129/12, no open PR.
- W-4 disposable source outbox/relay/TC inbox/projection code and synthetic UUID/HMAC fixtures exist only in the W-4 branch. On exact HEAD, PG16 and PG17 acceptance fail with the same PL/pgSQL ambiguous-column error. Logs were available and inspected; this is not an inferred cause.
- W-4 W-0.1 migrations, TC/TX, provisioning, security drift and OFQ-1/TAC contract checks succeeded; the general CI workflow still fails because the two outbox/projection jobs fail.
- UI full audit #51763294988 succeeded on `5050e45`; Stage B/C remain partially unaccepted.
- Global Actions feed: 100/19 859 only; exact branch HEAD runs were checked separately. Branch-protection endpoint remains 403; rulesets endpoint returned an empty list.
- The previous commit index contained 941 main rows, not all 1 471 claimed in its metadata. This update backfills the remaining 533 main commits, yielding 1 474 rows matching the current API inventory.

No application code, tests, workflows, infrastructure, branch refs or PR states were changed.


---

## 2026-12-26 — CORE + main technical acceptance and UI integration gate

### CORE + main
- Temporary integration branch: `integration/core-main-check-20261226`.
- Tested code SHA: `2ab040e19c00d0cd6b7db60e6f014055264003cb`.
- Current temporary branch HEAD: `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3`, direct documentation-only descendant of the tested SHA.
- Verified successful GitHub Actions:
  - [Main CI #51918705501](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705501)
  - [TC/TX PG16/PG17 #51918705508](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705508)
  - [Migrations and integration PG16/PG17 #51918705548](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705548)
  - [W-3.1 Tenant integration PG16/PG17 #51918705539](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51918705539)
- All 10 jobs inspected across these runs completed successfully. Main CI included typecheck, lint, Vitest, production build, entitlement projection PG16/17 and security E2E R4/R4b/R5.
- Scope: temporary branch only. No application-code change to main, no production/staging deployment or migration.

### UI-frontend
- UI HEAD: `a424e2173cd90da873e426a7138dd3c6534d2456`.
- [UI W-4 static acceptance #51915488002](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002) completed successfully. Inspected jobs show TypeScript, ESLint, full Vitest, focused Workspace selection tests, color-token checks and production build all successful.
- Authenticated Tenant E2E, manual responsive/device review and VoiceOver/NVDA were explicitly not run by this workflow.
- This is UI branch static acceptance only; it is not combined UI + CORE + main acceptance.

### Combined compatibility and decision
- Compare from temporary CORE + main HEAD `0d06ef1e6c79b725e0e8ded41eb3a3cf325826c3` to UI HEAD `a424e2173cd90da873e426a7138dd3c6534d2456`: diverged; UI 186 ahead / 935 behind; merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`.
- This compare is not a merge simulation. It does not prove mergeability or runtime compatibility. Overlapping paths include Workspace selector, API types/adapters, app shell, dialogs, styles, E2E and audit harness.
- Required next gate: temporary combined integration and exact-SHA UI CI/runtime acceptance, with permanent CORE/UI branches and main left unchanged. Authenticated tests require an explicitly approved test identity/fixture.
- Decision: do not promote the temporary integration or UI branch into main until combined acceptance is complete. PR #127 remains Open / Draft / Unmerged.
