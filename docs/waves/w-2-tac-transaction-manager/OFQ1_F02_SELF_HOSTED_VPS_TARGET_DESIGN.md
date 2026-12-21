# F-02 — Self-hosted VPS target-attestation design

**Selected deployment class:** owner-operated Linux VPS with self-managed PostgreSQL.  
**Status:** platform direction selected; implementation and independent security proof still OPEN. F-02 remains HIGH until the live-session attestor is implemented and independently reviewed.

## 1. What the VPS choice means

A generic VPS does not provide a managed-database control-plane attestation API. Therefore DNS, public IP, VPS hostname, database name, PostgreSQL system_identifier, PID or TLS certificate alone cannot be treated as proof of the actual target. The design must establish an owner-controlled trust chain on the VPS itself.

The deployment baseline is:
- Linux VPS under owner-controlled account and root administration;
- PostgreSQL 16 and 17 supported;
- direct PostgreSQL TLS connections preferred; no transaction-pooling proxy in the first implementation;
- PostgreSQL server certificate validated against a pinned owner-controlled trust root and expected SAN;
- immutable target registry maps DB-DEV/DB-TEST/DB-STAGE/DB-PROD to distinct host identity, database, TLS identity, login principal, environment and enrollment incarnation;
- per-environment credentials and TAC keyrings remain independent;
- application/runtime users cannot modify the registry, TLS trust roots, attestor executable or its signing key.

This is a provider-agnostic VPS baseline, not a claim that a particular hosting provider has been selected.

## 2. Trusted VPS attestor

Implement a small root-owned attestor service on the database host (systemd service, dedicated OS account, Unix-domain socket with restrictive permissions). It must not accept arbitrary DSNs or caller-constructed BackendSession objects.

The attestor is responsible for:
1. loading a signed, root-owned target registry and pinned TLS trust configuration;
2. opening/owning the exact direct PostgreSQL connection for the operation;
3. validating TLS peer identity and authenticated database principal;
4. obtaining a fresh one-use challenge from the local attestation authority;
5. observing backend PID, backend start, database, session_user/current_user and PostgreSQL cluster identity over that exact connection;
6. binding the challenge and observations to the same connection handle and operation attempt;
7. returning a signed, short-lived attestation bound to registry revision, target incarnation, connection/backend identity, TLS peer, operation ID and challenge ID;
8. refusing proxy/pooler mode unless an independently verified frontend-to-backend mapping is available.

The mutation executor must consume the same live connection handle and attestation object in one unbroken trusted call path. The caller cannot supply a second connection or replace evidence between observation and mutation.

## 3. Cluster identity and enrollment

PostgreSQL `system_identifier` is necessary evidence but is not clone-proof: physical clones/restores may retain it. The protected registry therefore also contains an owner-generated target incarnation/enrollment ID and the host's immutable VPS resource identity as observed by the root-owned host agent.

A restore, clone, migration to another VPS, TLS key rotation outside policy, or host replacement quarantines the target until owner-controlled re-enrollment. HA/failover is not in the initial topology; adding it requires a new reviewed design that proves primary fencing and lineage.

Reading system identifier must use a narrowly scoped, reviewed mechanism. Do not grant the runtime role SUPERUSER or broad catalog/control privileges. If PostgreSQL cannot expose the value through an independently reviewed read-only interface, a narrowly scoped server-side extension/function with a dedicated owner-controlled signing key is a candidate; it is not selected or implemented by this document.

## 4. Rejected shortcuts

- caller-supplied BackendSession or backend_binding_digest;
- trusting a DSN, IP, DNS, hostname, database name, role, PID or system_identifier alone;
- a generic `authenticated=true` or `fresh=true` boolean;
- a challenge generated only in the application process without proof it reached the exact backend;
- a separate attestation connection followed by mutation on another connection;
- PgBouncer transaction pooling without cryptographic backend mapping;
- silently accepting restored/cloned databases based on matching system_identifier.

## 5. Required implementation and evidence

Before F-02 closure:
- threat model and protocol sequence independently reviewed by PostgreSQL/platform-security reviewer;
- root-owned target registry format, signing and revocation contract implemented;
- attestor service, one-use durable challenge store and exact-connection mutation API implemented;
- direct TLS PG16/17 integration tests with fabricated evidence, connection A/B swap, replay, expiry, clone/restore, endpoint redirection and restart cases;
- explicit proof reconnect invalidates previous attestation;
- no broad superuser grant to application or runner;
- source hashes, dependency versions, trust-root custody and immutable CI evidence retained.

## 6. Scope and operational boundary

This design does not provision a VPS, open network ports, install PostgreSQL, alter firewall/TLS certificates, create database roles, execute SQL/DDL or access staging/production. Those operations require a separate target-specific operational authorization. Until implementation and review evidence exists, F-02 remains HIGH/OPEN and any W-2 runner requiring target attestation remains fail-closed.
## 7. Local Ubuntu Server reference implementation

A provider-neutral first implementation is added in `infra/txcore/ofq1_local_attestor.py`:
- accepts an enrolled target ID only; no caller-provided DSN or connection;
- requires root-owned mode-0600 registry, DSN, HMAC key and host-incarnation files;
- connects directly over PostgreSQL TLS with `sslmode=verify-full`, checks database, login role, server address and PG16/17;
- opens and retains the exact connection through challenge observation, OFQ-1 execution and post-commit verification;
- uses a durable SQLite challenge ledger (WAL, synchronous FULL) and content-addresses the registry revision;
- records a hash of `/etc/machine-id` plus an owner-generated host enrollment incarnation;
- refuses stage/prod. The initial systemd unit is a hardened one-shot example; it is not enabled automatically.

The registry example is `infra/txcore/examples/ofq1-target-registry.example.json`. The unit is `infra/txcore/systemd/var3-ofq1-attestor.service`.

### Ubuntu host provisioning contract

Install the repository under `/opt/var3-qwen`. Create `/etc/var3-qwen` as root-owned 0750 and `/var/lib/var3-qwen` as root-owned 0700. Provision registry and DSN files under `/etc/var3-qwen` with mode 0600; create a 32-byte random HMAC key at `ofq1-attestor.key` (0600) and a fresh random UUID in `host-incarnation` (0600). Configure PostgreSQL with a direct TCP endpoint and a server certificate whose SAN matches the DSN hostname; do not use transaction-pooling proxies. Adapt the sample target, database role and paths before invoking the unit manually. The repository does not create roles, alter PostgreSQL TLS settings, open firewall ports, or enable the service.

### Limits

This is an owner-controlled local host trust anchor, not provider-issued resource identity. It does not protect against a malicious root administrator, compromised kernel, cloned whole-host image or compromised PostgreSQL superuser. HMAC evidence is locally verifiable only by custody of the root-only key. A host clone/restore must be quarantined and re-enrolled. The local agent has not yet been installed or exercised on the user's Ubuntu Server.

**F-02 remains HIGH/OPEN** pending PG16/PG17 host-level negative integration tests, evidence for registry/key/state ownership and backup/restore handling, and independent PostgreSQL/platform-security review. B-01/B-02/B-03 and operational F-06 acceptance are not implied.

The enrolled DSN must also set `sslrootcert` to an explicit root-owned CA bundle. The agent checks that this file is a regular root-owned file and is not group/world writable; system trust-store fallback is not accepted for this operation. The registry hostname must equal the DSN `host`, so libpq's `verify-full` validates the intended TLS name.
