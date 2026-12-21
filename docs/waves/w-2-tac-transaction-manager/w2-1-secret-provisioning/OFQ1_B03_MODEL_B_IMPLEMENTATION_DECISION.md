# OFQ-1 B-03 — implementation decision for roles, journal ownership and runner boundary

**Decision record:** PR #121 remediation, Block A  
**Status:** OWNER-SELECTED IMPLEMENTATION DIRECTION; code-level and independent acceptance remain OPEN.  
**Supersedes:** the unresolved candidate-owner choice in `OFQ1_B08_MODEL_B_ROUTINE_CONTRACT.md` where it conflicts with the accepted W-1 ownership contract.  
**Protected dependency:** W-1 TC-0108 and the accepted `aiws_migrator` ownership model remain unchanged.

## 1. Decision

Implement Model B using the existing W-1 NOLOGIN owner as the SECURITY DEFINER execution owner:

- `aiws_migrator` remains NOLOGIN, non-membered, and owner of `app.actor_context_keys`. No LOGIN attribute, membership, or ownership transfer is added to it.
- The one allowlisted OFQ-1 SECURITY DEFINER routine is owned by `aiws_migrator`. The routine contains the fixed server-owned operation; it is not a general SQL/DDL proxy.
- A dedicated `ofq1_runner` LOGIN principal is created by the separately controlled bootstrap. It is not a member of `aiws_migrator` or any functional role, has no dangerous role attributes, and receives no direct privileges on `app.actor_context_keys` or the corrective journal.
- `ofq1_runner` receives only database CONNECT, schema USAGE required to resolve the routine, and EXECUTE on the exact reviewed routine signature. No arbitrary routine execution, table grants, owner membership, SET ROLE path, or direct DDL is permitted.
- `ops` and `ops.corrective_wave_journal` are owned by `aiws_migrator`. This is consistent with the routine's definer identity and avoids transferring W-1 objects to a new owner.
- A separate bootstrap DBA identity performs the one-time role/schema/journal bootstrap. The operational runner cannot invoke or repeat bootstrap.

This is the narrowest implementable Model B that preserves the existing W-1 owner contract. The runner's authenticated database identity remains `session_user=ofq1_runner`; inside the reviewed SECURITY DEFINER routine `current_user=aiws_migrator`. Both values must be captured and validated. Requiring them to be equal would incorrectly reject the deliberately selected SECURITY DEFINER boundary.

## 2. Why not change W-1 ownership

The accepted W-1 contract deliberately makes `aiws_migrator` a NOLOGIN owner and denies functional-role membership. The target index DDL requires ownership authority over `app.actor_context_keys`; a normal table grant cannot provide it. Transferring the table to a new `ofq1_owner`, adding `ofq1_runner` to `aiws_migrator`, or making `aiws_migrator` LOGIN would alter the accepted W-1 trust boundary and create an unnecessary migration/privilege expansion.

The SECURITY DEFINER routine uses the already-established table owner only for one immutable, reviewed operation. The LOGIN runner cannot assume that role and cannot execute arbitrary SQL. This does not make the broad owner intrinsically low-risk: routine source, owner, ACL, dependencies, configuration, and effective privileges are therefore part of the pre-execution catalog attestation and independent review.

## 3. Routine requirements

The final routine must:

1. Be SECURITY DEFINER, owned by `aiws_migrator`, with a fixed safe `search_path` beginning with `pg_catalog`; schema-qualify all application objects.
2. Have EXECUTE revoked from PUBLIC and every role except the exact `ofq1_runner` principal.
3. Accept only fixed operation/version/checksum and bounded correlation metadata. No SQL, identifiers, predicate, relation, schema, index name or executable fragment is caller-controlled.
4. Use only a server-owned immutable DDL definition for the approved operation/version.
5. Verify the authenticated `session_user` is exactly `ofq1_runner`, `current_user` is exactly `aiws_migrator`, and the target table and journal owners are exactly `aiws_migrator`.
6. Verify runner membership is empty, the runner cannot SET ROLE to any owner/functional role, and its direct/effective privileges outside the one EXECUTE capability are absent.
7. Perform target preflight, lock/recheck, exact allowlisted DDL and exactly one SUCCEEDED journal insert in the caller-owned transaction. The function must not issue COMMIT/ROLLBACK.
8. Return only bounded non-secret status identifiers. No TAC secret, key material, DSN, host details or raw exception text may escape.
9. Fail closed on owner/ACL/function-definition drift, PUBLIC grants, unexpected dependencies, unsafe search_path, unexpected role memberships, target mismatch, journal mismatch, or uncertain transaction state.

The attestor and runner must use one unbroken PostgreSQL connection. The routine's SECURITY DEFINER context does not replace the independently verified target-attestation, approval, external-audit or execution-hold gates.

## 4. Bootstrap contract

The versioned bootstrap:

- is a separate DBA-only prerequisite and must run after the normal W-1 migrations;
- requires the expected `aiws_migrator` NOLOGIN role and verifies it owns `app.actor_context_keys`;
- refuses to adopt an existing `ops` schema, journal, or pre-existing `ofq1_runner` role;
- creates the dedicated runner with LOGIN, NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION and NOBYPASSRLS; no password is embedded (authentication is provisioned out-of-band, preferably client certificate);
- creates `ops` and journal as `aiws_migrator`;
- revokes PUBLIC and runner access to journal data; the runner receives schema USAGE only;
- grants only CONNECT to the current database and schema USAGE; routine EXECUTE is granted only by the separately reviewed routine installation after its catalog checks;
- removes any direct runner privileges in `app` and verifies there is no role membership;
- uses a transaction so any failed assertion rolls back the complete bootstrap.

Bootstrap is not the routine installation and does not authorize an operation. It is not run by CI against persistent services or by the Ubuntu agent at boot.

## 5. Journal semantics

The journal remains a local transactional success record, not the independent audit system. DDL and one SUCCEEDED row commit atomically. No STARTED row is committed in the database. Failed/preflight/intent/uncertain events belong in the external append-only audit channel. Journal drift, missing schema/table, extra ACLs, RLS, triggers, rules, partitioning/inheritance, altered columns/constraints or owner mismatch are hard stops. The executor cannot UPDATE, DELETE or TRUNCATE journal records.

## 6. Independent audit and execution hold

The external audit and hold services are mandatory preconditions, not optional telemetry. The runner must obtain authenticated, durable, idempotent acknowledgements for INTENT and STARTED before mutation and a terminal outcome acknowledgement after reconciliation. An uncertain COMMIT, lost ACK, audit outage, target uncertainty or contradictory evidence transitions the attempt to UNKNOWN and retains an external hold. A terminal ACK does not itself release the hold; release requires a separate owner-controlled dual-control action.

A local SQLite file, local HMAC, stdout, GitHub Actions log, or a boolean adapter assertion is not an independent append-only provider. Until an actual external provider/trust domain and its key custody, durable ACK, sequence/retention, failover and release semantics are selected and independently reviewed, production execution remains DENY.

## 7. Required acceptance evidence

- exact bootstrap SQL applied after TC-0101…TC-0108 to disposable PostgreSQL 16 and 17;
- catalog evidence for owner, role attributes, all role memberships, direct/effective grants, PUBLIC grants, function ACL/owner/security/search_path/dependencies and journal object shape;
- runner negative tests proving no direct target DDL/DML, no journal read/write, no SET ROLE, no membership, no arbitrary SQL and no function access by PUBLIC/other principals;
- function negative tests for hostile search_path/temp objects, malformed/replayed arguments, owner/ACL drift, unexpected dependent objects, duplicate active keys, lock timeout and atomic rollback;
- proof that DDL and journal row commit/rollback together;
- real external audit and hold provider tests for duplicate event IDs, lost/late ACK, provider restart/failover, tampered/out-of-order ACK, UNKNOWN and dual-control release;
- independent PostgreSQL/security review of the final SQL, role graph and effective privileges.

Until these are supplied, Block A and operational F-06 remain OPEN. No staging/production action is authorized.
