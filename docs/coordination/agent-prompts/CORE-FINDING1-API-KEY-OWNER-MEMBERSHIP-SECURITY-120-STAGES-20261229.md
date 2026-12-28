# CORE — FINDING-1 API-key owner membership security remediation — 120 этапов

Repository: `avsuglobov/Var3-Qwen`  
Baseline main: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
PR #137 head at assignment: `70ccf1a67b913b2bb708d414510b6dc44074de92`  
Source handoff: `docs/coordination/handoffs/inbox/DESIGN-PR137-RESIDUAL-BROWSER-ACCEPTANCE-HANDOFF-20261229.md`

## Цель

Исследуй FINDING-1: `GET /api/api-keys` фильтрует ключи по Workspace, но не перепроверяет membership владельца; специально созданная adversarial persisted запись (ключ owner A, привязанный к Workspace B) показывает ownerLogin в списке B, хотя штатный POST такой записи не создаёт. Установи точную exploitability, lifecycle membership и минимальную безопасную серверную защиту.

В репозитории сейчас нет отдельной CORE feature branch. Поэтому **не создавай ветку/PR и не меняй product code**. Выполни source tracing, threat model, безопасные disposable runtime проверки и подготовь точный patch/test proposal для отдельного owner-approved implementation wave.

## Ограничения

- Не менять main, Coordination, PR #137 или его ветку; не создавать branch/PR/commit/tag; не делать merge/deploy.
- Не менять auth/RBAC/Tenant/Workspace fencing, API-key scope/revocation semantics или migrations.
- Только disposable PostgreSQL 16/17 и synthetic fixtures; никакой production/staging/customer data.
- Не печатать secrets, raw API keys, cookies или tokens.
- Не ослаблять tests, assertions, CI или required checks.
- PASS только при конкретном доказательстве, команде/HTTP status, exit code и artifact. Source inspection не считается runtime PASS.

## 120 этапов

001. Gate and repository baseline: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
002. Gate and repository baseline: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
003. Gate and repository baseline: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
004. Gate and repository baseline: Сформулируй positive и negative сценарии, включая adversarial persisted record.
005. Gate and repository baseline: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
006. Gate and repository baseline: Сопоставь поведение GET list с POST create и существующими API-key semantics.
007. Gate and repository baseline: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
008. Gate and repository baseline: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
009. Gate and repository baseline: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
010. Gate and repository baseline: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
011. GET/POST route source tracing: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
012. GET/POST route source tracing: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
013. GET/POST route source tracing: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
014. GET/POST route source tracing: Сформулируй positive и negative сценарии, включая adversarial persisted record.
015. GET/POST route source tracing: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
016. GET/POST route source tracing: Сопоставь поведение GET list с POST create и существующими API-key semantics.
017. GET/POST route source tracing: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
018. GET/POST route source tracing: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
019. GET/POST route source tracing: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
020. GET/POST route source tracing: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
021. Identity and membership model: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
022. Identity and membership model: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
023. Identity and membership model: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
024. Identity and membership model: Сформулируй positive и negative сценарии, включая adversarial persisted record.
025. Identity and membership model: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
026. Identity and membership model: Сопоставь поведение GET list с POST create и существующими API-key semantics.
027. Identity and membership model: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
028. Identity and membership model: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
029. Identity and membership model: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
030. Identity and membership model: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
031. Threat model and exploitability: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
032. Threat model and exploitability: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
033. Threat model and exploitability: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
034. Threat model and exploitability: Сформулируй positive и negative сценарии, включая adversarial persisted record.
035. Threat model and exploitability: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
036. Threat model and exploitability: Сопоставь поведение GET list с POST create и существующими API-key semantics.
037. Threat model and exploitability: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
038. Threat model and exploitability: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
039. Threat model and exploitability: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
040. Threat model and exploitability: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
041. API contract and product policy: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
042. API contract and product policy: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
043. API contract and product policy: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
044. API contract and product policy: Сформулируй positive и negative сценарии, включая adversarial persisted record.
045. API contract and product policy: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
046. API contract and product policy: Сопоставь поведение GET list с POST create и существующими API-key semantics.
047. API contract and product policy: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
048. API contract and product policy: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
049. API contract and product policy: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
050. API contract and product policy: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
051. Focused test and fixture design: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
052. Focused test and fixture design: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
053. Focused test and fixture design: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
054. Focused test and fixture design: Сформулируй positive и negative сценарии, включая adversarial persisted record.
055. Focused test and fixture design: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
056. Focused test and fixture design: Сопоставь поведение GET list с POST create и существующими API-key semantics.
057. Focused test and fixture design: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
058. Focused test and fixture design: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
059. Focused test and fixture design: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
060. Focused test and fixture design: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
061. Disposable PostgreSQL 16/17 execution: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
062. Disposable PostgreSQL 16/17 execution: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
063. Disposable PostgreSQL 16/17 execution: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
064. Disposable PostgreSQL 16/17 execution: Сформулируй positive и negative сценарии, включая adversarial persisted record.
065. Disposable PostgreSQL 16/17 execution: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
066. Disposable PostgreSQL 16/17 execution: Сопоставь поведение GET list с POST create и существующими API-key semantics.
067. Disposable PostgreSQL 16/17 execution: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
068. Disposable PostgreSQL 16/17 execution: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
069. Disposable PostgreSQL 16/17 execution: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
070. Disposable PostgreSQL 16/17 execution: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
071. Cross-Tenant regression matrix: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
072. Cross-Tenant regression matrix: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
073. Cross-Tenant regression matrix: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
074. Cross-Tenant regression matrix: Сформулируй positive и negative сценарии, включая adversarial persisted record.
075. Cross-Tenant regression matrix: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
076. Cross-Tenant regression matrix: Сопоставь поведение GET list с POST create и существующими API-key semantics.
077. Cross-Tenant regression matrix: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
078. Cross-Tenant regression matrix: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
079. Cross-Tenant regression matrix: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
080. Cross-Tenant regression matrix: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
081. Minimal remediation architecture: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
082. Minimal remediation architecture: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
083. Minimal remediation architecture: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
084. Minimal remediation architecture: Сформулируй positive и negative сценарии, включая adversarial persisted record.
085. Minimal remediation architecture: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
086. Minimal remediation architecture: Сопоставь поведение GET list с POST create и существующими API-key semantics.
087. Minimal remediation architecture: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
088. Minimal remediation architecture: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
089. Minimal remediation architecture: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
090. Minimal remediation architecture: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
091. Security and compatibility review: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
092. Security and compatibility review: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
093. Security and compatibility review: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
094. Security and compatibility review: Сформулируй positive и negative сценарии, включая adversarial persisted record.
095. Security and compatibility review: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
096. Security and compatibility review: Сопоставь поведение GET list с POST create и существующими API-key semantics.
097. Security and compatibility review: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
098. Security and compatibility review: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
099. Security and compatibility review: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
100. Security and compatibility review: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
101. CI evidence and handoff: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
102. CI evidence and handoff: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
103. CI evidence and handoff: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
104. CI evidence and handoff: Сформулируй positive и negative сценарии, включая adversarial persisted record.
105. CI evidence and handoff: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
106. CI evidence and handoff: Сопоставь поведение GET list с POST create и существующими API-key semantics.
107. CI evidence and handoff: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
108. CI evidence and handoff: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
109. CI evidence and handoff: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
110. CI evidence and handoff: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.
111. Coordinator acceptance and residual risks: Прочитай handoff и зафиксируй исходный факт/контракт для этой области.
112. Coordinator acceptance and residual risks: Проследи реализацию до конкретного server-side enforcement point и укажи файлы/строки.
113. Coordinator acceptance and residual risks: Определи доверенный источник identity, Tenant, Workspace и membership; исключи client-supplied authority.
114. Coordinator acceptance and residual risks: Сформулируй positive и negative сценарии, включая adversarial persisted record.
115. Coordinator acceptance and residual risks: Проверь последствия revoke, suspend, delete, stale и orphaned owner references.
116. Coordinator acceptance and residual risks: Сопоставь поведение GET list с POST create и существующими API-key semantics.
117. Coordinator acceptance and residual risks: Определи безопасные assertions и evidence, не раскрывающие secrets или чужие данные.
118. Coordinator acceptance and residual risks: Проведи доступную focused проверку; если не запускалась, укажи BLOCKED/NOT RUN.
119. Coordinator acceptance and residual risks: Сверь результат с PostgreSQL 16 и PostgreSQL 17 либо явно зафиксируй недоступность среды.
120. Coordinator acceptance and residual risks: Запиши вывод, точные evidence paths, exit code и нерешённые вопросы.

## Обязательный handoff

Подготовь ровно 120 индивидуальных строк ledger. Раздели source findings, exploitability, PG16, PG17, real HTTP, persisted DB evidence, patch proposal, tests, CI и independent reviewer. Вердикт: CONFIRMED / FIXED-VERIFIED / INCONCLUSIVE. FIXED-VERIFIED невозможен без разрешённого patch, PG16/17 real HTTP и persisted-row evidence, concurrency tests и независимого review. Публикуй handoff в Coordination только если это не требует запрещённого commit/branch; иначе верни полный Markdown artifact координатору. Не закрывай FINDING-1 самостоятельно.
