# W-4.16 — Verification matrix

| Area | Verification | Expected result |
|---|---|---|
| Usage validation | Unit tests for safe integer token counts and total consistency | Invalid/overflow/inconsistent counters rejected |
| Tenant attribution | Gateway obtains Tenant/user from server-side workspace context | No client-supplied Tenant/user attribution |
| LLM success | Successful legacy and profile gateway branches | One raw token usage record for the successful provider |
| Provider fallback | Failed attempts followed by a successful fallback | Only successful provider usage recorded; fallback metadata true |
| Stable operation identity | Search + LLM in one aiReply, retries and fallback | Same operation id across all steps; category/provider-specific idempotency |
| Ambiguous LLM outcome | Exhausted retryable provider failures | Append-only unknown outcome with zero asserted usage |
| STT metering | Successful and ambiguous transcription endpoint calls | Character count on success; unknown outcome on ambiguous failure |
| Search metering | Successful and ambiguous Serper/Tavily/DDG calls | One request on success; unknown outcome on ambiguous failure |
| Generic usage dimensions | Unit validation and PostgreSQL migration | tokens/characters/requests constrained and append-only |
| Credit runtime | Reserve/settle unit tests | Active reservations, global personal limits, expiry, replay and changed-actual conflict protected |
| Idempotency | Repeat insert for the same Tenant/operation/category/provider | One durable row; bounded SHA-256 idempotency key |
| Immutability | UPDATE/DELETE provider usage row | PostgreSQL rejects mutation |
| Isolation | Tenant-scoped composite identity and membership FK | Cross-Tenant attribution rejected |
| Compatibility | No Tenant context / legacy single-workspace mode | Existing gateway response behavior preserved |
| Accounting boundary | No approved token-to-credit conversion | No AI-credit debit or invented conversion |

## CI

The W-4 PostgreSQL workflow runs the schema acceptance and contract tests on disposable PostgreSQL 16 and 17. The new focused credit-runtime and generic usage tests are included in this workflow. Results must be checked on the final branch HEAD before W-4.16 is marked accepted.

## Remaining owner-approved inputs

Provider/model-specific conversion to AI credits, rounding, mapping of STT characters/search requests into credit units, automatic reserve/settle orchestration and streaming category-cap interruption remain outside this acceptance until their technical rules are approved and implemented. No prices or conversion values are inferred.
