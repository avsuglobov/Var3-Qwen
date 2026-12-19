# OFQ-1 B-08 — Model B SECURITY DEFINER routine contract

**Decision:** Model B was selected by the repository owner on 2026-12-19.
**Status:** Design contract only. This document does not define executable SQL, bootstrap the journal, or authorize DDL.

## 1. Security objective

The login identity used by the trusted runner must not own the TAC table or corrective journal, must not be a member of the owner role, and must not possess broad DDL/DML privileges. The only mutation capability exposed to that login is an explicitly granted `EXECUTE` privilege on one narrowly scoped server-owned routine.

The routine is not a general SQL proxy. It must not accept SQL text, relation names, index names, column names, predicates, schema names, or executable fragments from the caller.

## 2. Roles and ownership — required proof before implementation

Candidate role separation:

- **`ofq1_owner` (NOLOGIN):** owns the corrective journal and the SECURITY DEFINER routine. It must not be assumable by the runner login.
- **`ofq1_runner` (LOGIN):** trusted execution identity. It receives only the minimum connection/session privileges and `EXECUTE` on the single approved routine. It is not a member of `ofq1_owner`.
- **Bootstrap identity:** separate controlled identity used only by the separately versioned journal bootstrap. It is not available to the runtime runner.

**Important PostgreSQL ownership constraint:** creating an index on an existing table requires ownership authority over that table; a normal table-level grant is not sufficient. Therefore the function owner must also have the required ownership authority over `app.actor_context_keys`, or a separately reviewed narrowly scoped ownership/routine arrangement must be designed. The current repository evidence does not establish that transferring or assigning this ownership is safe. This is an explicit design blocker, not an assumed grant.

Before implementation, capture sanitized catalog evidence for:
- actual owner of `app.actor_context_keys` and all relevant dependent objects;
- actual journal owner, schema owner, routine owner and routine security mode;
- direct and inherited role memberships for runner and owner;
- effective privileges, default privileges, PUBLIC grants and ownership dependencies;
- whether the proposed owner can perform any unrelated DDL or access unrelated customer data.

No role membership, ownership transfer, or grant is authorized by this document.

## 3. Routine contract

The eventual routine must be a single-purpose operation tied to one immutable corrective operation/version. It must:

1. Be declared `SECURITY DEFINER` and owned by the dedicated NOLOGIN owner.
2. Set a fixed safe `search_path` at function definition time, with `pg_catalog` first and only the explicitly required trusted schema(s); schema-qualify all application objects regardless.
3. Revoke `EXECUTE` from `PUBLIC`; grant it only to the exact trusted runner principal after catalog verification.
4. Accept only narrowly typed operation metadata (operation ID, operation version, immutable checksum and any strictly necessary correlation value). Validate exact expected values and lengths.
5. Derive target relation, index name, indexed expression and predicate from server-owned immutable operation definition, never from caller input.
6. Use parameter binding for journal values. If PostgreSQL requires dynamic execution for the fixed index DDL, the command text must be a server-owned constant selected by the immutable operation version; no caller value may be interpolated into SQL text.
7. Acquire the required table lock, recheck duplicate active-key preconditions under that lock, reject any pre-existing index with missing/invalid/unexpected catalog state, and create the expected index without `IF NOT EXISTS` or `CONCURRENTLY`.
8. Insert exactly one `SUCCEEDED` row into the pre-bootstrapped corrective journal in the same PostgreSQL transaction as the DDL. There must be no committed `STARTED` row and no internal COMMIT.
9. Fail closed on any mismatch, duplicate, journal drift, privilege drift, unexpected object, timeout, or catalog discrepancy.
10. Avoid leaking secrets or sensitive row contents through return values, exceptions, notices, logs or audit payloads.

The transaction boundary is owned by the trusted caller: the runner opens the transaction only after durable external `EXECUTION_INTENT`, obtains durable `EXECUTION_STARTED` acknowledgement before lock/DDL, calls the one approved routine, then confirms COMMIT and performs read-only post-checks. The routine must not manage transaction boundaries.

## 4. Mandatory negative security tests

The implementation is not acceptable until disposable PostgreSQL 16 and 17 tests prove:

- runner cannot `CREATE INDEX` directly on the target table;
- runner cannot INSERT/UPDATE/DELETE/TRUNCATE the journal directly;
- runner cannot `SET ROLE` to or otherwise assume the owner role;
- unauthorized roles, including PUBLIC, cannot execute the routine;
- the routine is SECURITY DEFINER, owned by the expected NOLOGIN role, and has the exact fixed `search_path`;
- malicious caller-controlled `search_path`, temporary objects, shadow schemas and similarly named relations cannot redirect any object reference;
- malformed, oversized, null, wrong-version, wrong-checksum and replayed operation arguments fail closed;
- no caller-controlled SQL, identifier, predicate or executable fragment is accepted;
- the routine cannot mutate any relation other than the exact allowlisted target and corrective journal;
- duplicate precondition, lock timeout, statement timeout, index-name collision, invalid existing index, journal uniqueness conflict and journal schema drift all abort the transaction;
- DDL and exactly one successful journal row commit atomically; rollback leaves neither committed effect;
- a lost/uncertain COMMIT never triggers a blind retry and leaves the external execution hold in force.

Tests must inspect effective privileges and catalog state, not merely assert that the function call returned an error.

## 5. Explicitly unresolved prerequisites

This contract does not close the following blockers:

- physical corrective-journal schema, ownership, grants and separately controlled bootstrap;
- ownership feasibility for `app.actor_context_keys` and any safe ownership transition;
- exact routine signature, operation registry and immutable DDL definition;
- signed target attestation bound to the actual PostgreSQL backend and selected provider trust root;
- durable external audit identity, idempotency, acknowledgement and reconciliation semantics;
- one-time approval authority, replay prevention and separation of duties;
- external execution-hold authority and owner-controlled release;
- authoritative primary/fencing/timeline evidence for uncertain-COMMIT reconciliation;
- approved, measured timeout policy;
- independent security review of the final routine, role graph, SQL and adversarial test evidence.

## 6. Non-authorizations

This is a design-only contract. It does not authorize:
- SQL/DDL or journal bootstrap implementation;
- role creation, grants, ownership transfer or database access;
- execution against any database;
- staging or production operations;
- PR merge.

W-1 `migrate.py`, `migration.schema_migrations`, TC-0101…TC-0108 and the accepted W-2.1.1a adapter remain outside this scope.
