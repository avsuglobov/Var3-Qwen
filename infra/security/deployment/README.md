# SECURITY self-hosted deployment preflight

**Status:** preparation only; no VPS exists and no deployment/provisioning has run.

This directory records the SECURITY deployment contract for a future owner-operated
VPS. It is intentionally not a production Compose stack and cannot start workers,
webhooks, database migrations, or external adapters.

## Decisions and boundaries

- Target: Ubuntu LTS + Docker Compose on an owner-operated VPS.
- PostgreSQL 16 and 17 are both supported by the SECURITY/TXCORE acceptance
  matrix. Reuse the existing isolated staging harnesses in `infra/staging/`;
  do not expose their database ports beyond loopback.
- The production DB endpoint must remain on a private interface/network. No
  PostgreSQL public ingress, default credentials, or public port mapping.
- W-3 → TC identity mappings are valid only when explicitly approved. Never
  infer mappings from UUIDs, names, slugs, or coincidental values. The source
  generation epoch is part of the authorization check.
- Worker and webhook principals remain separate identities and TAC key ranges.
  Their creation requires an approved mapping and auditable approval evidence.
- OX Tenant outbox actors are not interchangeable with Workspace worker or
  webhook principals.
- Production worker, webhook receiver, and external delivery adapters remain
  disabled. CI/disposable receivers are not production readiness evidence.

## Secret delivery

The repository already has a TAC keyring file-provider contract. Preserve it
for preflight and tests: a production keyring file must be owned by the runtime
identity, mode `0600`, mounted read-only, and never committed or printed.

The production secret-manager/provider is **not selected**. Do not silently
choose HashiCorp Vault or treat ordinary Docker Compose secrets as proof of
production isolation. The W-2 secret-provisioning decision register remains
authoritative; provider choice, per-environment isolation, RBAC, audit,
rotation/revocation, and recovery evidence must be resolved before activation.

Do not put secret values in `.env`, GitHub Actions logs, artifacts, deployment
manifests, reports, or chat. CI may create only ephemeral test keys and must
remove them even after failure.

## Activation gates

1. VPS ownership, OS patching, SSH access policy, firewall, time sync, disk
   encryption/storage policy, backup destination, and restore procedure are
   documented and reviewed.
2. PostgreSQL 16/17 target is private, backed up, monitored, and separately
   administered. Apply migrations only after verifying the exact target,
   baseline journal/checksums, lock/timeout policy, and change approval.
3. Confirm approved W-3→TC crosswalk rows and source generation epoch; no
   production mapping is guessed or bulk-created.
4. Provision worker and webhook principals separately through the approved
   database administration path. Verify least privilege, expiry, revocation,
   generation fencing, and audit evidence.
5. Select and validate the production secret provider and delivery mechanism.
   Demonstrate runtime UID/GID ownership, read-only delivery, atomic rotation,
   revoke/restart behavior, backup/recovery, and absence of secret leakage.
6. Run SECURITY/TXCORE integration acceptance on PostgreSQL 16 and 17 at the
   exact candidate SHA, then perform a separate owner-approved staging rehearsal.
7. Only a separate explicit release decision may enable production workers,
   webhook processing, or external adapters.

## Static preflight

From repository root:

```sh
python3 infra/security/deployment/check_security_deployment.py
python3 -m unittest infra/security/deployment/test_security_deployment.py -v
```

The checker verifies the declarative contract against the actual W4 SQL and
existing staging harnesses. It is a static consistency check, not a penetration
test, database acceptance, secret-manager validation, or production approval.
