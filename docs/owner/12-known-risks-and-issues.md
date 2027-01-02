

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
