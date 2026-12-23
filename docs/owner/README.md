# Var3-Qwen — База знаний владельца

**Актуализация:** 2026-12-23 14:43 UTC  
**Кодовый срез GitHub:** `main @ c1e347913a17b48c5da1f6cdd247adc2bacd6e01` (последний commit — owner-документация)  
**Последний code-bearing merge на момент актуализации:** PR #124 (`a16b573`); W-3.1 PR #123 (`f3fb58b`) также merged.  
**Текущая структура:** 2 текущих branch refs · 128 PR · 1 open Draft (#127) · 114 merged · 13 closed-unmerged · 1 460 коммитов main. Branch matrix 34 веток — исторический snapshot 2026-12-22; текущие refs: main и W-4. Global Actions: 100/13 577.  
**Индекс коммитов:** [20](20-commit-history-index.md) обновляется до 1 460 коммитов main; pages 1–15 проверены, page 16 пуста; для W-4 отдельно учтены 314 unique commits.

Корневой `README.md` в репозитории на момент проверки отсутствует (GitHub 404); существующий `docs/owner/README.md` обновлён. Новый корневой README не создавался.

Единая база знаний владельца: сущность продукта, текущий статус, принятые результаты, незавершённые работы, архитектура, риски, история и развитие. Основные документы обновляются на месте; историю изменений хранит Git.

## Главный обзор платформы

- [21 — Общая сущность платформы](21-platform-essence.md): назначение, бизнес-модель, основные компоненты и целевая архитектура.
- [22 — Что сделано и принято](22-accepted-work.md): результаты в main и основания приёмки.
- [23 — Что не принято или в работе](23-in-progress-and-unaccepted.md): открытые PR, незавершённые проверки и системные пробелы.
- [24 — Планы, сложности и наложения](24-roadmap-overlaps.md): последовательность этапов, зависимости, конфликты и пересечения работ.

## Основные документы

- [Текущее состояние](00-project-status.md)
- [Паспорт](00-project-passport.md)
- [Руководство владельца](01-owner-manual.md)
- [Бизнес-модель](02-business-model.md)
- [Архитектура](03-platform-architecture.md)
- [AI-система](04-ai-system.md)
- [Клиенты и изоляция](05-tenants-and-isolation.md)
- [Тарифы и биллинг](06-tariffs-and-billing.md)
- [Безопасность](07-security.md)
- [Тестирование и качество](09-testing-and-quality.md)
- [Инфраструктура и эксплуатация](10-infrastructure-and-operations.md)
- [Дорожная карта](11-roadmap.md)
- [Риски и блокеры](12-known-risks-and-issues.md)
- [Журнал решений](13-decisions-register.md)
- [История аудитов](14-audit-history.md)
- [История изменений owner-документации](16-change-history.md)

## Карта GitHub-разработки

- [17 — Карта разработки](17-development-map.md)
- [18 — Реестр веток (2 текущих refs)](18-branches-register.md)
- [19 — Реестр PR (128)](19-pull-requests-register.md)
- [20 — Индекс коммитов main (1 460)](20-commit-history-index.md)

## Правило достоверности

Каждое утверждение о реализации должно иметь дату и основание: код/commit, тест, эксплуатационное наблюдение или решение владельца. Планируемое не выдавать за реализованное. При расхождении документа, кода и тестов фиксировать противоречие.

## Статусы

- **Подтверждено** — есть проверяемое основание.
- **Реализовано** — функциональность найдена в коде.
- **Проверено** — пройдены относящиеся к ней проверки.
- **Запланировано** — решение принято, реализация не подтверждена.
- **В работе** — выполняется.
- **Требует проверки** — доказательств недостаточно.
- **Историческое** — ранее было актуально, но не описывает текущее состояние.
- **Принято владельцем** — владелец явно согласовал результат.

Срезы и SHA в реестрах относятся к датам, указанным внутри документов. Перед выводами о текущем состоянии сверяйте GitHub и точный HEAD.


## Обновление GitHub-среза — 2026-12-22 15:18 UTC

- `main` теперь на owner-docs commit [d15d4d1d60ebcb79684f1700aeab9b624e6aa179](https://github.com/avsuglobov/Var3-Qwen/commit/d15d4d1d60ebcb79684f1700aeab9b624e6aa179); кодовая база приложения не менялась, последний code-bearing merge остаётся PR #121.
- PR #123 на pre-merge snapshot [b7a5938](https://github.com/avsuglobov/Var3-Qwen/commit/b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8) имел 1 296/1 296 тестов PASS и PG16/17 8/8; позднее PR merged с финальным CI 1,306 tests и PG16/17 11/11.
- Глобальная лента Actions просмотрена частично (100 из 9 477); текущие 13 открытых PR проверены по HEAD отдельно.
- Добавлены факты по независимому Block A audit branch и подтверждено, что P0 blob-GC исправление уже находится в main через PR #60.


### Проверка документационного коммита

Owner-doc refresh [264af713](https://github.com/avsuglobov/Var3-Qwen/commit/264af7138f33b9caa3c914ad4825505cbc55c1fc) прошёл CI [#51097749919](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51097749919): 96 test files, 1 242/1 242 tests, typecheck/lint/check:colors/eval:ai dry-run/production build и security e2e R4/R4b/R5 — PASS. Это CI main, не branch-only 1 296 tests PR #123.

## Актуальный GitHub-срез — 2026-12-23

- Проверенный main HEAD: `d2580c7e8571705529320790cddd51af0bb97d23`.
- Последний code-bearing merge: [PR #124](https://github.com/avsuglobov/Var3-Qwen/pull/124), `a16b573fa54942d387df4723622cce32c74b9a39`.
- W-3.1 PR [#123](https://github.com/avsuglobov/Var3-Qwen/pull/123) merged; не обозначать как Draft.
- Единственный открытый PR: [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft; W-4, проверки на момент сверки queued.
- Последние merged PR: #123 W-3.1, #124 UI touch polish, #125 audit publication (docs-only), #126 dependency update, #128 Block A audit publication (docs-only).
- GitHub branch refs: `main`, `saas/w4-product-foundation`. Старый реестр 34 веток — исторический snapshot 2026-12-22.
- Политика Free и архитектура trial abuse: [06 — Тарифы и биллинг](06-tariffs-and-billing.md), [OAD-TCP-01](../architecture/tenant-control-plane/OAD-TCP-01-TRIAL-ELIGIBILITY-AND-ABUSE-PROTECTION.md).
- Подробности и границы доказательств — [00 — Текущее состояние](00-project-status.md), [17 — Карта разработки](17-development-map.md), [18 — Реестр веток](18-branches-register.md), [19 — Реестр PR](19-pull-requests-register.md).

## Актуальный GitHub-срез — 2026-12-23 14:43 UTC
- main HEAD: [c1e347913a17b48c5da1f6cdd247adc2bacd6e01](https://github.com/avsuglobov/Var3-Qwen/commit/c1e347913a17b48c5da1f6cdd247adc2bacd6e01); последний code-bearing merge — [PR #124](https://github.com/avsuglobov/Var3-Qwen/pull/124), merge [a16b573fa54942d387df4723622cce32c74b9a39](https://github.com/avsuglobov/Var3-Qwen/commit/a16b573fa54942d387df4723622cce32c74b9a39).
- Ветки: 2 refs (main, saas/w4-product-foundation). Единственный open PR — [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127), Draft; HEAD [ed567d1](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), 314 ahead / 287 behind, 118 файлов.
- PR: 128 всего — 114 merged, 13 closed-unmerged, 1 open. Полный snapshot находится в [19](19-pull-requests-register.md).
- Коммиты main: 1 460; полная пагинация завершена. В [20](20-commit-history-index.md) добавляются 525 SHA, отсутствовавших в предыдущем индексе.
- Main CI: 104 test files, 1 306/1 306 tests PASS; typecheck, lint, color checks, AI eval dry-run, production build и security E2E PASS.
- Последний HEAD PR #127 не проверен: 14 Actions runs action_required, 0 check-runs, job records не возвращены. Ранее успешный W-4 run относится к более старому SHA 6212a1f.
- Глобальная Actions лента просмотрена частично (100/13 577). Tags/releases не удалось перечислить через доступный endpoint; отсутствие релизов не утверждается.
- Корневой README.md по-прежнему отсутствует (404); новый корневой файл не создавался.
