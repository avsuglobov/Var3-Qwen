# DESIGN Accessibility Follow-up — PG16/PG17 Verification Report

**Дата:** 2026-12-31  
**Целевая ветка с исправлениями:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`  
**Проверенный HEAD:** `958b950fa5e55aaed59513e62fd72a1d029d4785`  
**Область:** UI/E2E, доступность интерфейса и billing audit fixtures.  
**Ограничения:** backend/API, DDL, миграции и `main` не изменялись; merge не выполнялся.

## 1. Результат CI

- [Production CI — run 52958661273](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661273): **success**.
- [Полный UI audit PG16/PG17 — run 52958661224](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224): **success**.
- Оба audit jobs завершились успешно.

## 2. Проверки интерфейса

На обоих PostgreSQL окружениях подтверждены:

- axe WCAG 2.1 A/AA: 18 маршрутов × 2 темы, нарушений не обнаружено;
- overlay-проверки меню, командной палитры, мобильного drawer и диалогов — без дополнительных axe-нарушений;
- проверка клавиатурного поведения и доступных имён/ролей интерактивных элементов;
- проверяемые основные touch targets: не менее 44 px, включая billing/settings shell, workspace switcher, мобильную навигацию и формы;
- responsive-проверки при ширинах 390, 768, 1024 и 1920 px в светлой и тёмной темах — без document overflow;
- 404 return link — target не менее 44 px.

Исправление notification bell: коммит `958b950` явно задаёт `h-11 min-h-11 w-11 min-w-11`, устраняя ранее выявленную фактическую высоту 36 px.

## 3. Billing API contract fixtures

На PG16 и PG17 все три fixture-проверки завершились HTTP 200:

1. `/api/billing/settings`;
2. claim invoice через `POST /api/billing/claim`;
3. update invoice status через `PATCH /api/billing/invoices/[id]`.

Изменения ограничены тестовой фикстурой/аудиторским сценарием; backend/API-контракт не менялся.

## 4. Сводка findings.md

Автоматические отчёты используют технические сигналы axe-core, консоли, сети и геометрии снимков. Классификация по severity не равна подтверждённому дефекту приложения.

| Категория | PG16 | PG17 | Интерпретация |
|---|---:|---:|---|
| Critical snapshots | 3 | 3 | 503 в тестовой среде D; ожидаемый 429 при lockout; намеренный 404 на несуществующем URL |
| Important snapshots | 5 | 6 | недоступность `/api/workspaces` в среде D; структурные axe-сигналы в контексте открытых dropdown |
| Minor snapshots | 275 | 275 | геометрические замечания, небольшие цели и усечения; требуют приоритизации по реальному пользовательскому влиянию |

### Разбор Critical

- `503` — сбой тестовой среды/зависимого endpoint, не доказательство UI-дефекта.
- `429 /api/auth/login` — ожидаемая реакция сценария блокировки после неудачных попыток.
- `404 /no-such-page-000` — намеренный negative-path тест.

### Разбор Important

- `/api/workspaces` не отвечает в среде D для TOTP setup/reused-code сценариев.
- Axe отмечает `landmark-one-main` и `page-has-heading-one` только в контексте открытых dropdown; это структурные проверки документа в overlay-контексте. В маршрутных проверках axe и проверках overlay дополнительных нарушений не выявлено.
- На PG17 есть дополнительный снимок TOTP reused-code с недоступным `/api/workspaces`.

### Minor

275 снимков на каждой СУБД содержат разнообразные геометрические замечания. Их нельзя агрегировать как 275 независимых подтверждённых багов: снимки повторяются между ролями, темами, viewport и состояниями. Отдельная продуктовая приоритизация остаётся необходимой. Порог 44 px использовался как эргономический audit gate и не является универсальным критерием WCAG 2.1 AA.

## 5. Остаточные ограничения

- Ручная проверка NVDA и VoiceOver **не проводилась**; поведение со screen reader не подтверждено этим отчётом.
- Некоторые сценарии зависят от недоступных endpoints тестовой среды D; это ограничивает полноту проверки соответствующих auth/TOTP flows.
- Автоматический PASS не означает безусловную сертификацию соответствия доступности и не заменяет ручную проверку.

## 6. Артефакты и трассировка

- [GitHub Actions CI](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661273)
- [GitHub Actions UI audit PG16/PG17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224)
- [Artifact PG16 — полный архив, screenshots и findings](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224/artifacts/18327189968)
- [Artifact PG17 — полный архив, screenshots и findings](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224/artifacts/18327702744)

**Итог:** CI и автоматические UI-аудиты PG16/PG17 на указанном HEAD завершились успешно. Подтверждённая регрессия notification bell устранена; billing fixtures соответствуют проверяемому API-контракту. Screen-reader проверка остаётся открытой, а findings из тестовых сред и minor snapshots требуют отдельной оценки, а не автоматического объявления дефектами.
