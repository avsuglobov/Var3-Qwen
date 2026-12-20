# D-12 — Owner Authorization for W-2.1.1b Implementation

**Status:** OWNER AUTHORIZATION RECORDED — implementation authorization is limited by the conditions below.  
**Decision date:** 2026-12-20  
**Repository:** `avsuglobov/Var3-Qwen`  
**Base commit:** `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a`

## 1. Owner decision

The owner approved the D-12 scope in the ChatGPT conversation on 2026-12-20. This record captures that authorization and its explicit boundaries. It does not expand any prior authorization for W-2.1.1a, OFQ-1 SQL/DDL, staging, or production.

## 2. Authorized implementation scope

The owner authorizes implementation of W-2.1.1b in a separate working branch, limited to the following planned files:

1. `infra/txcore/provision_tac_tool.py`
2. `infra/txcore/provision_tac_tool_tests.py`
3. `infra/txcore/run-provision-tool-matrix.sh`
4. `.github/workflows/w2-1-1b-provision-tool-matrix.yml`

The implementation must follow the pinned and approved W-2.1.1b specification and PB-01…PB-49 acceptance matrix. Any necessary change to the normative specification, acceptance matrix, file manifest, W-2.1.1a adapter, SQL, migrations, or runtime configuration is outside this authorization and requires separate owner approval.

## 3. Permitted environments

Permitted:
- a separate implementation branch;
- local disposable PostgreSQL 16 and PostgreSQL 17 test clusters;
- isolated ephemeral GitHub Actions databases and test artifacts.

No shared database, staging, production, or customer data may be used.

## 4. Explicit prohibitions

This authorization does not permit:
- changes to `main`;
- creation of a pull request, merge, or publication to `main`;
- changes to accepted W-2.1.1a adapter code or its tests;
- SQL, DDL, schema changes, migrations, or changes to `migrate.py`;
- implementation or execution of the OFQ-1(b) corrective SQL wave;
- provisioning, rotation, or revocation in shared, staging, or production environments;
- use of production credentials or secrets;
- staging/production Compose or runtime configuration changes;
- W-2.1.1c/d/e implementation;
- actual rotation/revoke operations (CLI stubs only, as specified for W-2.1.1b).

Each prohibited action requires a separate explicit owner authorization.

## 5. Conditions and blocked sub-scopes

The following constraints remain effective:

- **OD-03:** accepted with clarifications; implementation must preserve principal separation and dual-control boundaries. No staging/production operation is authorized.
- **OD-04:** accepted with clarifications; dev/test secrets must follow the approved ephemeral and secret-hygiene policy.
- **OD-05:** remains OPEN/BLOCKED. No production delivery mechanism is selected. Production/staging delivery and Compose integration are excluded. Local dev/test file delivery may be implemented only to the exact extent already specified in the pinned W-2.1.1b contract; do not infer a production design from it.
- **OFQ-1:** accepted in principle, implementation not authorized. No SQL/DDL or target index work is permitted. The W-2.1.1b tool must truthfully expose the phase-0 residual described by the normative specification and must not claim database-wide prevention of alternative provisioning paths.
- **OFQ-2:** numeric timeout defaults remain OPEN. The specification's proposed default of 30 seconds must not be silently treated as owner-approved. Any implementation decision that depends on a numeric default is BLOCKED pending a compatible owner-approved specification or a separate owner decision.
- **B-01…B-04 readiness conditions:** retain their documented limits. This authorization resolves only the separate D-12 owner-authorization requirement; it does not waive environment, trust-model, or security prerequisites.

If an unresolved decision affects the safety or correctness of a function, that function must remain BLOCKED rather than be implemented by assumption. Unaffected local dev/test work may proceed only when it remains fully within the approved specification and these constraints.

## 6. Acceptance requirements

PB-01…PB-49 must be reported individually with one of:
- `PASS`
- `FAIL`
- `BLOCKED`
- `NOT RUN`

Required evidence:
- separate PostgreSQL 16 and PostgreSQL 17 results;
- exact source commit SHA and relevant file/blob manifest;
- reproducible safe artifacts;
- secret-hygiene verification;
- tests that exercise failure paths and concurrency as specified;
- review of the final diff and evidence before any PR request.

Design-level kits are not PB acceptance. CI success alone does not establish operational readiness or independent security acceptance.

## 7. Stop conditions

Stop the affected work if:
- normative documents conflict or an unapproved default is required;
- an implementation path requires SQL/DDL, W-2.1.1a changes, staging/production access, or production secrets;
- an alternative provisioning path could invalidate a claimed invariant;
- secret exposure, environment crossover, or an isolation failure is detected;
- a test result cannot be bound to the exact commit and PostgreSQL version.

Record the issue and request a separate owner decision; do not silently broaden scope.

## 8. Separate approvals still required

This D-12 authorization does not authorize:
- PR creation or merge;
- staging or production deployment or testing;
- OD-05 closure or production keyring delivery;
- OFQ-1 SQL/DDL implementation;
- W-2.1.1c/d/e;
- operational provisioning, rotation, or revocation.

Those remain separate owner decisions.

## 9. Provenance

This document records the owner's explicit approval of the D-12 proposal in the conversation dated 2026-12-20. The GitHub commit that adds this record is a documentation action only; it is not a PR, merge, deployment, or test execution.
