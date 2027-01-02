

## Актуализация Tenant lifecycle и изоляции — 2027-01-02 11:29 UTC+07

CORE реализовал существенные промежуточные элементы W5: account/bot bindings, TAC DB resolver, trusted grant, rotation/revocation generation checks, narrow vault-handle flow и strict Lead/Conversation projections. Coordination фиксирует успешные PG16/PG17 проверки на промежуточных HEAD, включая W5 [#53239047291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53239047291), resolver facade [#53240192266](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53240192266) и encrypted Workspace vault provider [#53241706961](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53241706961).

Однако текущий branch HEAD уже продвинулся до `204f1f885463b9581e15a1c759603930e3a6b725`; его W-4 #53248390898 ещё QUEUED. Поэтому перечисленные предыдущие PASS не являются доказательством приёмки текущего HEAD.

Остаются обязательными: проверенный реальный Workspace/account binding, use-time secret revocation fencing для принятой схемы, projection backfill существующих TC rows, DB-backed resolver и RLS negative integration suite. Poller → webhook → UI/API cutover, dual-write, production provisioning и runtime enablement не выполнялись и остаются заблокированными. Customer-data admission — **NO-GO**.
