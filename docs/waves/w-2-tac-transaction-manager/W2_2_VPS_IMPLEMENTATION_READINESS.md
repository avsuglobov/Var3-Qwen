# W-2.2 — TAC implementation readiness for self-hosted VPS

**Status:** implementation preparation only. W-2.1.1 is not yet accepted; D-11 is not confirmed. No staging/production connection or operation has been made.

## 1. Entry gates

W-2.2 implementation may be developed against disposable local PostgreSQL 16/17, but staging acceptance remains blocked until all are true:
- W-2.1.1a–e accepted in dependency order;
- F-02 live-session attestor implemented and independently reviewed;
- OFQ-1/F-06 database invariant implemented and verified on disposable PG16/17;
- D-11 confirmed: actual staging PG16 and PG17 endpoints, eight LOGIN-role credentials provisioned by DB administrator, execution owner and manual-run procedure;
- separate owner authorization for staging execution.

No staging credential is to be requested from CI or placed in GitHub secrets for this wave.

## 2. Target topology

Initial supported topology is direct TLS from the Node.js backend to self-managed PostgreSQL on an owner-operated Linux VPS. Transaction-pooling proxies are unsupported until an independently reviewed frontend-to-backend binding exists. A VPS host label, IP, DNS, PostgreSQL system_identifier or database name is never sufficient target proof.

The F-02 attestor must create and own the exact connection handle used for the operation. TAC issuer/establish must not accept caller-constructed session evidence or switch connections after attestation.

## 3. W-2.2 implementation slices

### 2.2a — Canonical payload and issuer
- `web/lib/server/tac/canonical.ts`: one canonical byte representation shared with SQL integration fixtures.
- `web/lib/server/tac/issuer.ts`: issue short-lived TAC only after authenticated actor/tenant/workspace/scope validation; use active key metadata and `signTacPayload`; generate unpredictable nonce; enforce TTL upper bound; no token logging.
- Deterministic fixtures prove Node and PostgreSQL HMAC parity.

### 2.2b — Establish on exact connection
- Establish must execute on the same connection that the transaction will use.
- Bind actor, tenant, workspace, scope, key_id, nonce, expiry and signature.
- Do not retry 42501 with the same nonce. A retry creates a new nonce and a new establishment attempt.
- Any reconnect invalidates previous connection binding and requires a fresh establish.

### 2.2c — Pool hygiene
- `tac/pool-hygiene.ts`: call `app.fn_actor_session_clear()` on the same connection before release.
- If clear fails, destroy the connection; never return it to the pool.
- No TAC token or actor context is cached between requests.
- Verify reset on normal return, exception, cancellation, timeout, rollback and connection replacement.

### 2.2d — Negative security matrix
Preserve canonical test IDs and cover ACT-01…18, SPOOF-01…07, TAC-03…10, T-04-04…10/15 and IMPL-SEC-02…04 / IMPL-TAC-06…08. Include caller-fabricated session evidence, connection A/B swap, nonce replay, expired challenge, wrong environment, retired key, role switch, proxy/pooler mismatch and reconnect.

## 4. Explicit non-goals

- Do not switch existing application routes to TAC or Transaction Manager in W-2.2.
- Do not alter the accepted W-1 SQL contract or migration runner.
- Do not implement W-2.3 transaction manager modules as part of W-2.2.
- Do not treat local PG16/17 tests as staging acceptance.
- Do not declare F-02 closed based on documentation or a signed object that is not bound to the exact live backend.

## 5. W-2.2 exit evidence

- exact commit SHA and source/dependency hashes;
- PG16 and PG17 local disposable integration evidence;
- full ACT/SPOOF/TAC negative matrix;
- direct-TLS and same-connection proof;
- connection-pool hygiene tests including destruction on clear failure;
- immutable CI results and sanitized artifacts;
- independent review of F-02 adapter and target registry;
- staging results only after D-11 and explicit staging authorization.

Until those items exist, W-2.2 is PREPARED, not IMPLEMENTED or ACCEPTED.