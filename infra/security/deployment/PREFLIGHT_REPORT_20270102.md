# SECURITY deployment and staging acceptance — 2027-01-02

## Current state

**DEPLOYMENT PREPARED / STAGING BUNDLE + DEPLOYMENT PREFLIGHT PASS ON EXACT HEAD / PG16+PG17 APPLICATION ACCEPTANCE BASELINE PASS.**

No VPS exists. No production database was contacted. No production migration,
crosswalk row, principal, TAC key, or external adapter was provisioned/enabled.

Working branch: `security/ASYNC-TENANT-ISOLATION-20270101`.
PR: https://github.com/avsuglobov/Var3-Qwen/pull/180 (remains open; do not merge).
Exact branch HEAD checked for deployment preflight and staging bundle:
`b4ebe40bc40c6a668470625166424c478be42442`.

## PostgreSQL acceptance evidence

The following completed Actions jobs checked out the same merge candidate
`c534ec7` (merge of SECURITY head `a4b755bdd3f7126f92cdd9e5c07e3a0951b393fa`
into base `d731f1cff1c597350751ece6891f969d2112bab6`):

| Acceptance | Result | Evidence |
|---|---|---|
| TXCORE cluster isolation PG16 | PASS, 18/18 | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703570 |
| TXCORE cluster isolation PG17 | PASS, 18/18 | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703570 |
| W-4 TC/TX integration PG17 | PASS, 11/11 | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703562 |
| W-3.1 Tenant integration PG17 | PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703520 |
| Security drift-check PG17 | PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703621 |
| UI W-4 static acceptance | PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703551 |
| SECURITY deployment preflight | PASS, 7 tests | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703553 |
| General CI | PASS; 136 test files, 1,520 tests passed; 11 files / 78 tests skipped | https://github.com/avsuglobov/Var3-Qwen/actions/runs/53263703570 |

The full UI audit run #53263703535 was cancelled; it is not counted as PASS.
These results are baseline acceptance at `c534ec7`, not a claim that every
workflow has rerun at the later staging-bundle HEAD.

## Staging deployment bundle

Added to `infra/staging/`:

- `deploy-staging-db.sh`: explicit `validate`, `up`, `status`, `down`
  operations for PG16, PG17, or both. It requires separately exported
  passwords (minimum 32 characters), uses quiet Compose validation, and never
  removes volumes with `down -v`.
- `STAGING-DEPLOYMENT-BUNDLE.md`: operator runbook, endpoints, prerequisites,
  safety boundary and validation commands.
- `test_staging_deployment_bundle.py`: static tests for loopback-only ports,
  separate credentials/projects, wrapper operations, and no production
  provisioning.
- `.github/workflows/security-staging-bundle.yml`: Bash syntax, Python safety
  tests and Compose model validation using ephemeral CI-only passwords.

Existing isolated Compose harnesses are reused:
- PG16: `127.0.0.1:54326`, project `aiws-w01-staging16`.
- PG17: `127.0.0.1:54327`, project `aiws-w01-staging17`.

The first two bundle attempts exposed brittle runbook-wording assertions, not
runtime or isolation defects. The test now normalizes whitespace. The corrected
bundle passed on the exact branch HEAD: run #9, including Bash syntax, all four
static safety tests, and quiet Compose validation for both PG16 and PG17. No
staging database was started by these workflows.

The SECURITY deployment preflight also passed on the same exact HEAD: run #23,
including Python compilation, contract consistency, and all 7 negative and
positive tests. No deployment was performed.

## Exact-head gates

- The exact deployment/staging check-out SHA was `b4ebe40bc40c6a668470625166424c478be42442`; both custom workflows logged this exact SHA.
- The PG16/PG17 application acceptance above remains evidence for candidate `c534ec7` (SECURITY head `a4b755bdd3f7126f92cdd9e5c07e3a0951b393fa`). It is not relabelled as a database acceptance rerun on `b4ebe40`.
- The exact-HEAD deployment and staging bundle checks passed; the application-level PostgreSQL matrix still needs a fresh full PR acceptance run if required as a release gate.
- Do not merge PR #180 or activate production worker/webhook/adapters as part
  of this preparation.

## Security invariants

- Production activation, worker, webhook and external adapters remain disabled.
- PostgreSQL public ingress is prohibited; staging ports bind only to loopback.
- W-3→TC mapping requires explicit approval and source generation epoch;
  identifier/name/slug inference is prohibited.
- Worker and webhook principals remain separate and uncreated.
- TAC keyring file contract requires runtime ownership, mode 0600 and read-only
  mount. Production secret-provider selection remains unresolved under W-2.
- OX Tenant outbox actors remain distinct from Workspace worker/webhook principals.
- No secret values are stored in the repository, CI artifacts, logs, or chat.

## Remaining gates

1. If treating the later deployment-only HEAD as a release candidate, rerun the
   full SECURITY application integration matrix (including PG16 and PG17) on it.
2. After the VPS exists, verify OS/network/backup/restore/runtime identity and
   the approved secret-provider delivery before any staging provisioning.
3. Production provisioning and activation require a separate explicit approval.
