# AI-система Var3-Qwen

## Текущий статус AI после W-4 merge — 2026-12-26 21:32 UTC+07

W-4 теперь merged в main через PR #127 (ede4e0c3). В main находятся коммерческие plan/subscription/entitlement contracts, quota/AI-credit state, reservation transitions и source outbox → relay → TC entitlement projection. Disposable PostgreSQL 16/17 acceptance прошла на финальном W-4 HEAD f841bed6 (runs #51952256497 и #51952256487), а после UI integration повторно прошла в main CI #51954945832 и #51961370129.

**Это не означает, что metered AI billing готов для клиентов.** PR #127 прямо оставляет monetized AI provider integration заблокированной до OAD-03 и утверждения canonical accounting authority. Нет подтверждения, что AI Gateway выполняет полный production reserve/settle, все платные операции (LLM/STT/search/document processing) объединены в один фактический ledger, либо что live provider/payment routes активированы. UI не должен показывать неподтверждённые коммерческие лимиты как действующие.

Синтетическая entitlement projection проверяет протокол и изоляцию на disposable databases; она не заменяет реальную Tenant→TC mapping, shared-environment migration и production reconciliation. Полная authenticated AI acceptance в CORE+UI plan остаётся NOT RUN.

Предыдущий раздел о branch-only статусе W-4 ниже — исторический; после PR #127 код находится в main.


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


## AI PLATFORM workstream status — 2027-01-02

The assigned branch `ai-platform/SAAS-AI-PLATFORM-20261231` remains at shared baseline `bcc0b1d32799a06ebfec39b5d21172cfd1d2b1ab`; no unique commits or task-specific CI were found. Therefore the proposed tenant-safe AI gateway, RAG ACL enforcement, agent permission/approval control plane, retry/cancellation/idempotency and usage-ledger PoC are **not evidenced as implemented** in this workstream. LiteLLM/Portkey/Langfuse remain candidates, not an approved stack decision. No paid provider activation, secrets or customer data were used. First milestone remains a repository-grounded gap matrix plus isolated runnable prototype/tests.
