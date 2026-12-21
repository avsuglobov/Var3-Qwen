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
