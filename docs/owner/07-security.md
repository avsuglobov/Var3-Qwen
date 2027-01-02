

## Актуализация async Tenant security — 2027-01-02 11:29 UTC+07

В SECURITY реализованы Outbox adapter timeout/shutdown и OX-0004 design/implementation для ограниченного dead-letter replay с immutable audit, dedicated replay-admin role, session_user attribution, worker readiness manifests и PG acceptance tests. На более раннем SHA `f3aa43e5` полный CI #53239301453, W-4 #53239301481, W-3.1 #53239301360, drift #53239301482 и UI audit #53239301581 завершились SUCCESS. Последующий OX-0004 corrective pass выявил и исправлял ошибки manifest, audit FK и claim fencing.

Текущий SECURITY HEAD: `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`. Последние запуски на предыдущем SHA `11c84b4d` — CI #53248345979, W-4 #53248346036, W-3.1 #53248345969, UI audit #53248345974, UI W-4 #53248345977 и drift #53248345984 — были IN_PROGRESS на момент проверки. **OX-0004 acceptance на точном текущем HEAD не подтверждена.** PR #180 открыт и не слит.

AUDIT-008/009 остаются открытыми до независимого подтверждения всех async context boundaries, cross-tenant negative tests, replay authorization/revocation и точного PG16/PG17 результата. Production worker/adapter не включены; dead-letter replay в production не выполнялся.


## Проверка SECURITY exact HEAD — 2027-01-02 11:40 UTC+07

Текущий HEAD `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`. На нём SUCCESS: CI [#53248406625](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406625), W-4 [#53248406571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406571), W-3.1 [#53248406621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406621), UI W-4 static [#53248406578](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406578) и TXCORE drift [#53248406565](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406565). UI audit [#53248406581](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406581) ещё IN_PROGRESS.

Это улучшает статус относительно прежнего snapshot: OX-0004 базовые CI/PG проверки зелёные на точном HEAD, но нельзя закрывать AUDIT-008/009 до завершения UI audit и проверки оставшихся cross-tenant/async acceptance criteria. PR #180 остаётся OPEN / UNMERGED; production replay/worker activation не выполнялись.
