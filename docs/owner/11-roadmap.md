# Дорожная карта Var3-Qwen

**Срез:** 2026-12-21 · **База:** `main @ 3f4d61ff3d411c2f163a88211fca5518a972e948`

Дорожная карта отражает зависимости и контрольные ворота, а не обещание сроков.

## 1. Сохранить принятый безопасный фундамент
**Статус: PR #121 принят в main.**
- W-2.1.1d/e, F-06 и F-02 gates объединены.
- На merge SHA main checks 7/7 success.
- OFQ-1 critical execution остаётся DENY-BY-DEFAULT / DISABLED.
- Внешний WORM audit provider, независимый execution hold, independent review и полная F-02 rehearsal — отдельные ворота critical enablement, не обычные SaaS merge gates.

## 2. Завершить SaaS Product Foundation
**Статус: PR #122 — Draft, не в main.**
1. Утвердить карту Workspace → Tenant; не выводить соответствие из предположений.
2. Подключить реальный PostgreSQL/TAC/Transaction Manager provider.
3. Подключить Tenant context к реальным серверным маршрутам и фоновой обработке.
4. Провести негативные тесты межtenant/workspace изоляции на реальном транзакционном пути.
5. Доказать, что все операции чтения и записи используют server-side tenant context.
6. Только после provider и проверок подключать SaaS API routes, workers и webhooks.

**Зависимость:** реальный TAC/TM provider и утверждённая карта tenant/workspace. Синтетические policy tests PR #122 не заменяют интеграционную приёмку.

## 3. Тарифы, entitlement и биллинг
**Статус: требует реализации и доказательств.**
- Версионируемый каталог тарифов.
- Server-enforced entitlements на защищённых операциях.
- Подписки и идемпотентные переходы жизненного цикла.
- Единый append-only AI usage ledger.
- Атомарные reserve/settle, конкурентные сценарии и защита от двойного списания.
- Лимиты периода, overage и прозрачная аналитика.
- Платёжный provider и коммерческие решения — после отдельного согласования владельца.

## 4. Интерфейс и пользовательские сценарии
**Статус: в работе; PR #119/#120 и другие UI PR открыты.**
- Завершить аудит UI harness.
- Повторить полный UI-аудит после исправлений.
- Проверить доступы, диалоги, задачи, CRM, KPI и переключение workspace.
- Разделять успешные проверки отдельных сценариев и полный acceptance интерфейса.

## 5. Надёжность AI-контура
**Статус: прежние статические риски требуют повторной проверки актуального кода.**
- Единый учёт usage для LLM/STT/search.
- Тайм-ауты, retry, идемпотентность и неопределённые результаты.
- Защита от prompt injection и недоверенной истории.
- PII masking, SSRF-защита, мультимодальная целостность.
- Наблюдаемость и воспроизводимые eval/regression проверки.

## 6. Операционная готовность
**Статус: не подтверждена.**
- Реальная репетиция на целевом Ubuntu Server.
- Backup/restore, мониторинг, cleanup safety, WAL/PITR и эксплуатационные процедуры.
- TLS, идентичность хоста/кластера и anti-replay там, где требуется.
- Не подменять собственный staging CI и AI-agent sandbox.
- Production — только после отдельного решения и приёмки владельца.

## 7. Кастомизация и экосистема модулей
**Статус: продуктовая цель; полный runtime не подтверждён.**
- Визуальный конструктор по тарифным уровням.
- API и собственные расширения.
- Безопасная модель permissions/scopes и изоляции модулей.
- Версионирование, аудит и откат.
- Подготовка к будущему marketplace без преждевременного открытия стороннего исполнения кода.

## Граф зависимостей
```mermaid
flowchart TD
 A["Принятый безопасный фундамент main / PR #121"] --> B["TAC + Transaction Manager provider"]
 B --> C["Tenant context в реальных routes/workers"]
 C --> D["Доказанная tenant/workspace isolation"]
 D --> E["Server-enforced plans & entitlements"]
 E --> F["AI usage reserve / settle / ledger"]
 F --> G["Подписки и платёжный цикл"]
 G --> H["Коммерческая SaaS-приёмка"]
 I["UI audit harness + UI fixes"] --> H
 J["Ubuntu/staging operational rehearsal"] --> H
 K["OFQ-1 external audit + hold + independent review"] -. "только для critical operations" .-> L["Разрешение критического исполнения"]
```
