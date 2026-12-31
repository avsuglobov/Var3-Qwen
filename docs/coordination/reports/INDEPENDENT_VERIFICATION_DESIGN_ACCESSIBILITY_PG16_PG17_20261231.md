# Независимая проверка DESIGN Accessibility PG16/PG17 отчёта

**Дата проверки:** 2026-12-31  
**Ветка публикации:** `Coordination`  
**Проверяемый документ:** [DESIGN_ACCESSIBILITY_PG16_PG17_VERIFICATION_20261231.md](../DESIGN_ACCESSIBILITY_PG16_PG17_VERIFICATION_20261231.md)  
**Проверяемый commit исходного отчёта:** `83569a4d2ba5afae4ae72e2f9e93e0c5d144c466`  
**Blob SHA исходного отчёта:** `0e7ee815570209122a32024b307c49302d877a64`  
**Проверенный DESIGN HEAD:** `958b950fa5e55aaed59513e62fd72a1d029d4785`

## 1. Итог независимой проверки

**Вердикт: PARTIAL PASS.** Основные факты о завершении CI, PG16/PG17 audit phases, route-level axe scan и billing fixture responses подтверждаются исходными GitHub Actions run и логами. Однако исходный отчёт неполон: он не отражает провал отдельного system E2E, пропуск этого же набора на PG17, условные пропуски двух accessibility subchecks и значительное число обнаруженных clipped hit areas / элементов меньше 44 px.

Проверка выполнена чтением GitHub run metadata, job steps, полных job logs, workflow definition на проверяемом SHA, исходников тестов и обоих полных audit artifacts. Новые CI-запуски и исправления не выполнялись.

## 2. Матрица критериев PASS / FAIL / INCONCLUSIVE

| Критерий | Статус | Независимое доказательство и замечание |
|---|---|---|
| Исходный отчёт находится в Coordination на commit 83569a4 | **PASS** | Commit `83569a4d2ba5afae4ae72e2f9e93e0c5d144c466` добавляет ровно исходный отчёт; blob SHA зафиксирован выше. |
| CI run 52958661273 относится к нужной ветке и SHA | **PASS** | Run completed/success на `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`, HEAD `958b950...`; job со статическими проверками и production build завершился success. |
| UI audit run 52958661224 относится к нужной ветке и SHA | **PASS** | Run completed/success на том же HEAD; оба matrix jobs PG16 и PG17 завершились success. |
| Полные фазы P1a–P5 на PG16 | **PASS** | Логи: P1a 4/0, P1b 4/0, P2 2/0, P3 1/0, P4 3/0, P5 7/0. |
| Полные фазы P1a–P5 на PG17 | **PASS** | Аналогичные checkpoints и успешные завершения P1a–P5 в PG17 job. |
| Axe route scan: 18 маршрутов × 2 темы | **PASS** | В обоих a11y job присутствует явный результат `axe WCAG 2.1 A/AA: нарушений нет — 18 маршрутов × 2 темы`. Код использует WCAG 2.0/2.1 A/AA и WCAG 2.2 AA tags. |
| Axe overlays | **PASS WITH EXCEPTION** | Overlay regression checks прошли, но проверки явно исключают из дополнительных нарушений `landmark-one-main` и `page-has-heading-one`. В каждом screenshot artifact эти два правила всё ещё присутствуют в четырёх overlay snapshots. Это не нулевой axe finding по всему overlay corpus. |
| Диалоги, меню, клавиатура и возврат фокуса | **PARTIAL PASS** | Проверены Tab/Shift+Tab, Escape, возврат фокуса, ArrowDown, accessible names/roles и skip-link. В a11y job есть два явных SKIP: Analytics CSAT table (нет групповых оценок в fixture) и Agents traces (нет строк трассировки; клавиатурный скролл не проверен). Итоговая строка «109 checks passed» не отменяет эти пропуски. |
| Выбранные 44px touch targets | **PARTIAL PASS** | Конкретные проверки auth gate, меню, mobile tabbar/drawer, форм, security, billing/settings shell, workspace switcher, sidebar toggle и 404 link прошли. |
| Глобальный touch-target audit | **FAIL AS A GLOBAL 44px GATE** | В PG16 и PG17 по `coverage.md`: 268 из 408 снимков имеют интерактивные цели меньше 44 px; manifest суммарно содержит 3,002 таких target detections. Это повторяющиеся снимки/цели, не 3,002 уникальных дефекта, и 44 px не является универсальным WCAG 2.1 AA требованием. Но отчёт должен явно сообщать, что глобальный 44px gate не пройден; прошли только перечисленные целевые assertions. |
| Responsive: отсутствие document overflow на 390/768/1024/1920 в обеих темах | **PASS** | В обоих job logs есть успешные проверки четырёх маршрутов на каждом из указанных размеров и обеих тем. |
| Responsive: отсутствие clipped hit areas | **FAIL / NOT DISCLOSED** | В тех же логах явно записаны non-blocking WARN. Примеры: CRM Docs action buttons полностью обрезаны (visible width 0), settings tabs частично обрезаны, на 390px CRM Docs controls теряют 100% видимой области; на 1920px есть частично/полностью clipped controls и source row. Отсутствие document overflow не означает отсутствие clipping. |
| 404 return link ≥44px | **PASS** | Явный успешный результат в обоих a11y logs. |
| Notification bell 44px regression fix | **PASS** | Commit `958b950` меняет `notification-bell.tsx` с min-only размеров на явные `h-11 w-11`; в a11y check bell включён в набор billing/settings controls, который проходит ≥44px assertion. |
| Billing fixture checks: три HTTP 200 | **PASS** | В каждом PG job логирует 200/ok для `/api/billing/settings`, invoice claimed fixture и invoice paid fixture. |
| Сводные числа findings | **PASS** | PG16: Critical 3 / Important 5 / Minor 275. PG17: Critical 3 / Important 6 / Minor 275. Совпадает с findings.md в обоих артефактах. |
| Интерпретация 429 и намеренного 404 | **PASS** | 429 связан с тестом lockout после пяти неверных паролей; 404 — намеренный negative-path URL `/no-such-page-000`. |
| Причина 503 в среде D | **INCONCLUSIVE** | Артефакты подтверждают 503 на first-run/bootstrap endpoints, но сами по себе не доказывают, что причина исключительно в тестовой среде, а не в приложении/его конфигурации. Корректно говорить «не классифицируется как подтверждённый UI-дефект», но первопричина не установлена. |
| Viewer role / 403 / system browser regression suite | **FAIL / SKIPPED** | Workflow YAML запускает `e2e:system` только на PG16 и с `continue-on-error: true`. В PG16 лог показывает exit code 1: `page.waitForFunction: Timeout 30000ms exceeded` в `e2e/system.check.mjs:612`; ошибка не провалила общий job из-за continue-on-error. На PG17 шаг пропущен условием matrix.postgres == 16. Следовательно, зелёный общий UI audit не подтверждает этот набор на обеих СУБД. |
| Ручная проверка NVDA / VoiceOver | **INCONCLUSIVE** | В исходном отчёте правильно указано, что ручная проверка не проводилась; автоматический axe не заменяет screen-reader test. |
| Воспроизводимость | **PARTIAL / INCONCLUSIVE** | Workflow, SHA, Node 22, Playwright/Chromium, PostgreSQL major, scripts и checkpoint manifests позволяют повторить автоматический сценарий. Независимый повторный запуск в рамках этой проверки не выполнялся; поэтому воспроизводимость по второму независимому прогону не доказана. |

## 3. Ключевые пропуски и противоречия исходного отчёта

### 3.1. Скрытый провал system E2E

Workflow `.github/workflows/ui-audit.yml` содержит шаг `Viewer role, 403 and system browser regressions (temporarily non-blocking)` с `continue-on-error: true` и условием запуска только для PostgreSQL 16. PG16 лог заканчивается ошибкой Playwright timeout и exit code 1; PG17 этот шаг не запускает вообще. Общий UI workflow поэтому может быть зелёным при провале PG16 system E2E и полном отсутствии такого прогона на PG17.

### 3.2. Глобальный 44px критерий не выполнен

В `coverage.md` обоих артефактов зафиксировано 268/408 снимков с целями меньше 44 px. В отчёте упомянуты 275 minor snapshots и отдельные прошедшие целевые assertions, но это не заменяет прямого указания, что полный scan продолжает находить under-44px элементы в большинстве снимков.

### 3.3. Clipped hit areas маскируются успешным no-overflow

Responsive test логирует clipping как WARN/non-blocking и затем ставит check по отсутствию document overflow. В результате одновременно истинны оба факта: page-level horizontal overflow не обнаружен, но отдельные action controls обрезаны контейнерами и не видны/не доступны в текущем viewport. Исходный отчёт приводит только первый факт.

### 3.4. Два accessibility subchecks пропущены

В `e2e:a11y` отсутствуют тестовые данные для Analytics CSAT и Agents traces; оба сценария явно SKIP. Итог `109 checks passed` не следует интерпретировать как отсутствие пропусков.

### 3.5. Axe overlay результат — не абсолютный ноль

Route-level axe scan действительно чистый. Для overlay тесты допускают два page-level violations, а screenshot manifests сохраняют их в четырёх снимках на каждую СУБД. Это корректно описывать как «нет дополнительных overlay-specific нарушений после исключения известных page-structure rules», но не как полностью нулевые axe violations во всех overlay captures.

## 4. Проверка артефактов

Оба основных артефакта скачаны и проверены локально по содержимому ZIP.

| Параметр | PG16 | PG17 |
|---|---:|---:|
| Artifact ID | 18327189968 | 18327702744 |
| ZIP size | 54,775,769 bytes | 54,786,365 bytes |
| SHA-256 digest из GitHub metadata | `e9566406207ba655798b42b0a0391683ae0f6985b8b88044bfc4c974f1ebe466` | `5bbdf3db019680a91559f015348a1af63ef50a3b14d86189d02eb6e8c6b17ca7` |
| Manifest rows | 408 | 408 |
| Unique URLs | 26 | 26 |
| Themes | light / dark | light / dark |
| Roles | admin / manager / viewer | admin / manager / viewer |
| Viewports in screenshot manifest | 360, 390, 430, 1024, 1440 | 360, 390, 430, 1024, 1440 |
| Nested light/dark PNG evidence | 198 PNG | 198 PNG |
| Axe findings in screenshot manifest | 4 overlay snapshots | 4 overlay snapshots |
| Under-44px snapshots | 268 / 408 | 268 / 408 |

Состав каждого архива: `findings.md`, `coverage.md`, `manifest.csv`, `audit-index.pdf`, `aiws-audit-pairs.zip`, а также фазовые state manifests P1a–P5. Артефакты PG16/PG17 не истекли на момент проверки.

## 5. Проверка границ изменений

Сравнение `9269e5f...958b950` показывает 18 commits и 11 изменённых файлов. Они относятся к UI components и audit/e2e scripts; backend/API implementation, DDL и migration files в diff отсутствуют. Сам commit `958b950` меняет только `web/components/layout/notification-bell.tsx` (1 insertion, 1 deletion). Исходный отчёт в этой публикации не редактируется; DESIGN-код не изменялся.

## 6. Первичные доказательства

- [CI run 52958661273](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661273)
- [UI audit run 52958661224](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224)
- [PG16 artifact 18327189968](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224/artifacts/18327189968)
- [PG17 artifact 18327702744](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52958661224/artifacts/18327702744)
- [Workflow definition at audited SHA](https://github.com/avsuglobov/Var3-Qwen/blob/958b950fa5e55aaed59513e62fd72a1d029d4785/.github/workflows/ui-audit.yml)
- [Accessibility E2E at audited SHA](https://github.com/avsuglobov/Var3-Qwen/blob/958b950fa5e55aaed59513e62fd72a1d029d4785/web/e2e/a11y.check.mjs)
- [Audit capture script at audited SHA](https://github.com/avsuglobov/Var3-Qwen/blob/958b950fa5e55aaed59513e62fd72a1d029d4785/web/scripts/audit-screens.mjs)
- [Audit post-processing at audited SHA](https://github.com/avsuglobov/Var3-Qwen/blob/958b950fa5e55aaed59513e62fd72a1d029d4785/web/scripts/audit-post.py)
- [System E2E at audited SHA](https://github.com/avsuglobov/Var3-Qwen/blob/958b950fa5e55aaed59513e62fd72a1d029d4785/web/e2e/system.check.mjs)
- [Исходный отчёт, проверяемый commit 83569a4](https://github.com/avsuglobov/Var3-Qwen/blob/83569a4d2ba5afae4ae72e2f9e93e0c5d144c466/docs/coordination/reports/DESIGN_ACCESSIBILITY_PG16_PG17_VERIFICATION_20261231.md)

## 7. Заключение

Исходный отчёт **верно подтверждает зелёные CI и основной автоматический UI-аудит PG16/PG17**, чистый route-level axe scan на 18 маршрутах × 2 темы и успешные billing fixture responses. Но его итоговая картина неполна: не отражён скрытый failure system E2E на PG16 и skip на PG17, не раскрыты два пропуска a11y subchecks, не выделены responsive clipped controls и не приведено количественное состояние глобального 44px scan (268/408).

Поэтому отчёт можно использовать как подтверждение успешного основного CI/a11y набора с ограничениями, но **не как доказательство полного прохождения всех связанных UI/system регрессий или глобального 44px touch-target gate**. Screen-reader проверка остаётся вне охвата. Никаких исправлений, новых тестовых запусков, merge или изменений исходного отчёта в рамках независимой проверки не выполнялось.
