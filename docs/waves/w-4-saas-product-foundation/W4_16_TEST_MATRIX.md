# W-4.16 — Verification matrix

| Area | Verification | Expected result |
|---|---|---|
| Usage validation | Unit tests for safe integer token counts and total consistency | Invalid/overflow/inconsistent counters rejected |
| Tenant attribution | Gateway obtains Tenant/user from server-side workspace context | No client-supplied Tenant/user attribution |
| LLM success | Successful legacy and profile gateway branches | One raw usage record for the successful provider |
| Provider fallback | Failed attempts followed by a successful fallback | Only successful provider usage recorded; fallback metadata true |
| Idempotency | Repeat insert for the same Tenant/operation key | One durable row |
| Immutability | UPDATE/DELETE provider usage row | PostgreSQL rejects mutation |
| Isolation | Tenant-scoped composite identity and membership FK | Cross-Tenant attribution rejected |
| Compatibility | No Tenant context / legacy single-workspace mode | Existing gateway response behavior preserved |
| Accounting boundary | No approved token-to-credit conversion | No AI-credit debit or invented conversion |

## CI

The W-4 PostgreSQL workflow runs the schema acceptance and contract tests on disposable PostgreSQL 16 and 17. Results must be checked on the final branch HEAD before W-4.16 is marked accepted.

## Remaining owner-approved inputs

Provider/model-specific conversion to AI credits, rounding, STT/search units and streaming category-cap interruption remain outside this acceptance until their technical rules are approved and implemented. No prices or conversion values are inferred.
