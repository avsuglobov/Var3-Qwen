# AI-система Var3-Qwen

## Назначение
AI-контур принимает запросы от клиента, проверяет контекст и ограничения, выбирает провайдера/модель, получает ответ и фиксирует расход.

## Известно по статическому аудиту
В просмотренном коде обнаружены AI Gateway, несколько адаптеров провайдеров, fallback-механизмы, workspace-specific настройки и секреты, STT, web search и база знаний. Секреты workspace хранились отдельно и шифровались AES-256-GCM; контекст workspace использовался на серверной стороне.

**Ограничение:** это результаты предыдущего просмотра кода, не повторная проверка текущего main.

## Риски, выявленные в том аудите
- JSON-файлы для части usage accounting вместо атомарного транзакционного механизма.
- Не все платные операции (например, STT и web search) были объединены в общий учёт.
- Клиентская история диалога могла включать сообщения assistant, что требует проверки доверия к контексту.
- PII masking, timeout/retry и идемпотентность требовали усиления.
- Требовалась SSRF-защита пользовательских адресов провайдеров.
- Требовалась проверка мультимодальных адаптеров и точности usage analytics.

## Целевой путь запроса
1. Идентифицировать клиента и workspace.
2. Проверить права и entitlement тарифа.
3. Зарезервировать допустимый лимит.
4. Выполнить AI-операцию.
5. Получить фактическое потребление и стоимость.
6. Завершить расчёт, вернуть неиспользованный резерв.
7. Записать операцию в неизменяемый журнал.
8. Показать клиенту понятную статистику.

## Что измерять
Запросы, токены/единицы потребления, стоимость провайдера, начисления клиенту, ошибки, задержки, отказы по лимиту и операции по каждому workspace.


---

## Entitlement source outbox and TC projection — 2026-12-25

В W-4 branch добавлен disposable-only vertical slice для передачи commercial entitlement state в TC: source subscription transition + audit + immutable signed outbox; relay library с at-least-once delivery и TC commit до source acknowledgement; TC inbox/receipt, sequence checkpoint, Tenant-scoped projection, freshness watermark, quarantine и emergency deny-only path.

Это контур синхронизации подписочного entitlement, а не реализация AI usage ledger и не подключение AI provider. Он не включает reserve/settle integration в AI Gateway и не активирует платежи. Код и тесты находятся только в `saas/w4-product-foundation`; текущая acceptance выполняется на disposable PostgreSQL 16/17 с synthetic UUID/key fixtures. См. [PR #127](https://github.com/avsuglobov/Var3-Qwen/pull/127) и [current CI #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673).
