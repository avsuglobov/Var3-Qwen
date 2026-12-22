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
