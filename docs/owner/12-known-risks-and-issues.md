

## Live risk register delta — 2027-01-02 11:29 UTC+07

| ID | Приоритет | Статус на текущем срезе | Основание |
|---|---:|---|---|
| R-CORE-HEAD | P1 | Проверка pending | CORE HEAD `204f1f8`; W-4 #53248390898 queued; предыдущий SHA c63ece3 W-4 #53248280305 failed. |
| R-DESIGN-A11Y | P1 | Открыт | DESIGN HEAD `c17c9f5`; последний найденный audit #53238975163 failed на предыдущем SHA; exact-HEAD audit отсутствует. |
| R-OX0004 | P1 | Acceptance pending | SECURITY HEAD `d4e6dd8`; runs #53248345979/#53248346036/#53248345969/#53248345974/#53248345977/#53248345984 ещё не подтверждены как успешные на точном HEAD. |
| R-OPS-DR | P1 | Не начат | OPS branch остаётся на общем baseline; backup/PITR/restore и multi-instance evidence отсутствуют. |
| R-AI-PLATFORM | P1 | Не начат | AI PLATFORM branch остаётся на общем baseline; tenant-safe gateway/RAG/agent policy/usage ledger evidence отсутствует. |
| R-COMMERCIAL | P1 | Не начат | COMMERCIAL branch остаётся на общем baseline; тариф/entitlement/subscription ledger evidence отсутствует. |
| R-MAIN-INTEGRATION | P1 | Открыт | Рабочие изменения CORE/DESIGN/SECURITY не находятся в main; main CI green не доказывает их интеграцию. |

Сохраняются прежние риски R-STORAGE, R-SESSION, R-TENANT-MAP, R-TENANT-FENCE, R-AUTHZ, R-UI-ACCEPT, R-AI-BILLING и R-GITHUB-GOV. AUDIT-008/009 не закрывать без доказательств; customer-data admission и SaaS launch — NO-GO.


## Риски на 2027-01-02 11:40 UTC+07

| ID | Приоритет | Текущий статус | Доказательство |
|---|---:|---|---|
| R-CORE-HEAD | P1 | FAIL / remediation required | CORE `dcea957`, W-4 #53249023366 FAILURE на PG16 и PG17. |
| R-DESIGN-A11Y | P1 | RUNNING | DESIGN `c17c9f5`, full UI audit #53248452116 ещё выполняется на двух PG версиях. |
| R-OX0004 | P1 | PARTIAL PASS | SECURITY `d4e6dd8`: CI/W-4/W-3.1/static/drift PASS; UI audit #53248406581 running; AUDIT-008/009 open. |
| R-OPS-DR | P1 | NOT STARTED | OPS branch на общем baseline, task CI отсутствует. |
| R-AI-PLATFORM | P1 | NOT STARTED | AI PLATFORM branch на общем baseline, task CI отсутствует. |
| R-COMMERCIAL | P1 | NOT STARTED | COMMERCIAL branch на общем baseline, task CI отсутствует. |
| R-MAIN-CI | P2 | PASS | main `3ed1bcd`, CI #53248865414 SUCCESS; это не SaaS acceptance. |

Риски storage/multi-instance, shared sessions, Tenant mapping, authorization, AI billing, legal/residency и GitHub governance остаются открытыми до отдельных доказательств/owner decisions. Customer-data admission и SaaS launch — NO-GO.
