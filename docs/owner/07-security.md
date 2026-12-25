# Безопасность

## Что защищаем
Учётные записи, данные клиентов, секреты интеграций, API, AI-контекст, административные операции, платёжные данные и инфраструктуру.

## Обязательные направления
- аутентификация и разграничение прав;
- tenant isolation;
- безопасное хранение и ротация секретов;
- защита от prompt injection и утечки данных через AI;
- валидация внешних URL и SSRF-защита;
- защита от перебора, злоупотреблений и превышения лимитов;
- аудит действий и реагирование на инциденты;
- резервное копирование и восстановление.

## Как трактовать результаты
Статический аудит кода выявляет вероятные проблемы, но не заменяет penetration test, проверку конфигурации production и эксплуатационные испытания.

## Приёмка
Для каждой меры нужны проверяемые негативные тесты: попытка должна быть заблокирована, событие корректно зарегистрировано, чужие данные/секреты не раскрыты.


---

## W-4 disposable entitlement relay security review — 2026-12-25

В branch-only implementation предусмотрены HMAC-подпись source event envelope и payload digest; отдельные source/emergency test keys; relay без прямого table DML и без чтения signing keys, только ограниченные claim/ack/fail/quarantine/apply functions; TC FORCE RLS, NOLOGIN functional owner и tenant-scoped projection/evidence; отдельный emergency deny-only path, который не выдаёт grant, не очищает deny и не продлевает lease.

Это кодовые признаки в W-4 branch, не подтверждённая production security acceptance. Первый run на SHA `19a1ff0` не дошёл до тестов из-за SQL syntax error; следующий run на `a4c9abb` дошёл до тестов, но все 7 завершились ERROR из-за ambiguous `aggregate_sequence`. Пока PG16/PG17 matrix не проходит, security controls остаются не принятыми. См. [CI #51802685673](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51802685673).
