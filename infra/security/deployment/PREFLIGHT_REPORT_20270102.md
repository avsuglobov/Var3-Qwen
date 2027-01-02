# SECURITY deployment preflight — 2027-01-02

## Status

**PREPARED / NEGATIVE-TEST FIXED; EXACT-HEAD RERUN PENDING.** This is a repository-only preparation stage. No VPS
was available, no database was contacted, and no production migration,
crosswalk, principal, TAC key, or external adapter was provisioned or enabled.

## Candidate implementation

- Working branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Candidate implementation commit before this report: `418197607096a8acbd5867f674dbe81a31678e28`
- Added declarative contract: `infra/security/deployment/security-deployment-contract.json`
- Added deployment boundaries and activation gates: `infra/security/deployment/README.md`
- Added static consistency checker and negative tests:
  `check_security_deployment.py`, `test_security_deployment.py`
- Added GitHub Actions workflow: `.github/workflows/security-deployment-preflight.yml`

## Security invariants

- Production activation, worker, webhook, and external adapters remain disabled.
- PostgreSQL 16/17 are both declared; existing isolated loopback staging
  harnesses are reused, not replaced.
- PostgreSQL public ingress is prohibited.
- W-3→TC mapping requires explicit approval and source generation epoch;
  identifier/name/slug inference is prohibited.
- Worker and webhook principals remain separate and uncreated.
- TAC keyring file contract requires runtime ownership, mode 0600 and read-only
  mount. Production secret-provider selection remains unresolved; Vault is not
  declared selected. No secrets are stored in the repository or chat.
- OX Tenant outbox actors remain distinct from Workspace worker/webhook principals.

## CI evidence

- SECURITY deployment preflight run:
  https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263519131
- Initial run #4 reached the static checker successfully, then exposed a faulty negative-test mutation (only the first occurrence of the approval predicate was altered).
- Corrected the test to remove every matching approval predicate; fix commit: `4c08039a0794a90ae921a8ab1367ec88d0edc4de`.
- The initial run is **FAIL** by design of the test gate; no PASS is claimed until a fresh run on the corrected exact HEAD completes.
- Full CI, W-4 PG16/PG17, W-3.1, drift and UI checks are also attached to the
  same PR candidate and must be checked at the final exact HEAD before acceptance.

## Remaining gates

1. Confirm this exact HEAD passes the new static preflight and all required
   SECURITY/TXCORE PG16/PG17 checks.
2. Review deployment contract against W-2 secret-provisioning owner decisions.
3. After VPS exists, verify OS/network/backup/restore/runtime UID and actual
   secret-provider delivery before any staging provisioning.
4. Production provisioning and activation require a separate explicit approval.

A static checker PASS, when obtained, proves only repository consistency; it
does not prove infrastructure readiness or security acceptance.
