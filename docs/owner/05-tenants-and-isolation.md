# Клиенты, tenants и изоляция

## Простое объяснение
Каждая компания получает своё рабочее пространство. Общая инфраструктура не должна означать общий доступ к данным.

## Требования
- каждый запрос связан с проверенным tenant/workspace;
- сервер проверяет принадлежность запрашиваемых данных;
- нельзя доверять tenant ID, присланному клиентом, без проверки;
- секреты, файлы, журналы и AI-контекст не должны смешиваться;
- фоновые задачи и интеграции обязаны сохранять контекст клиента;
- административный доступ ограничен и журналируется.

## Проверки
Проверять доступ между двумя тестовыми клиентами через интерфейс, API, поиск, файлы, фоновые задачи, логи и AI-контекст. Отдельно проверять попытки подмены идентификаторов.

**Статус:** наличие workspace-контекста было обнаружено в ранее просмотренном коде; полноценная изоляция должна подтверждаться актуальными тестами.

## Актуализация Tenant Control Plane — 2026-12-23

PR #123 W-3.1 merged в main (`f3fb58b`). Tenant resolver/context, memberships, role checks, control-plane operations и route guard integration теперь входят в основную ветку. Финальная CI evidence: 1,306 tests; PostgreSQL suite 11/11 на PG16 и 11/11 на PG17.

Ограничения сохраняются: analyzer read-only; реальная карта Workspace→Tenant требует owner approval; merged W-3.1 оставляет создание Workspace fail-closed 409 до atomic provisioning из W-4. PR #127 с таким provisioning остаётся Draft и не принят.

Защита повторного Trial описана отдельно в [OAD-TCP-01](../architecture/tenant-control-plane/OAD-TCP-01-TRIAL-ELIGIBILITY-AND-ABUSE-PROTECTION.md); не смешивать Tenant identity/control-plane базу с уже реализованным anti-abuse runtime.


---

## Synthetic commercial-to-TC mapping boundary — 2026-12-25

Новая W-4 acceptance harness содержит только synthetic mapping fixture `source_tenant_id → tc_tenant_id` в disposable TC database. Это проверяет технический протокол и изоляцию на синтетических UUID, но **не** является утверждённой картой коммерческий Tenant → canonical TC Tenant.

Реальная карта не предоставлена/не утверждена; нельзя подставлять реальные Tenant IDs, автоматически выводить соответствия или применять mapping к shared/staging/production. До отдельного owner approval route integration и migration/cutover остаются заблокированными. Основание: W-4 PR #127, current commit [`a4c9abb`](https://github.com/avsuglobov/Var3-Qwen/commit/a4c9abbcbac3b25bcd198031878b73340dbca3c7), disposable acceptance code `infra/entitlements/test_entitlement_projection.py`.
