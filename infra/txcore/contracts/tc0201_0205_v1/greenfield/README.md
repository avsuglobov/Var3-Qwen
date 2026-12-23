# Greenfield SaaS Bootstrap v1

This package is an empty, explicit bootstrap baseline for a new SaaS installation.
It is **not** a legacy export and contains no customer, Tenant, Workspace, User,
Membership, or approval records.

## Contents

- package.v1.json — canonical TC package metadata with package_mode=GREENFIELD_BOOTSTRAP.
- tc0201_tenants.v1.csv — exact TC-0201 header, zero data rows.
- tc0202_workspaces.v1.csv — exact TC-0202 header, zero data rows.
- tc0203_users.v1.csv — exact TC-0203 header, zero data rows.
- tc0204_memberships.v1.csv — exact TC-0204 header, zero data rows.
- tc0205_relationship_reviews.v1.json — empty JSON array.

## Validation

Run:

```bash
python infra/txcore/contracts/tc0201_0205_v1/validate_greenfield.py infra/txcore/contracts/tc0201_0205_v1/greenfield
```

The greenfield validator is intentionally separate from the legacy-import validator:
the latter requires at least one source row per dataset and must retain that behavior.

A PASS confirms only that this empty bootstrap package is structurally valid. It
does not create a Tenant, User, membership, Workspace, plan, subscription, or
grant any access.

## First-use lifecycle

1. Platform owner approves and publishes the initial Free plan and entitlement set
   under OAD-03 before commercial activation.
2. A real user registers through the approved SaaS registration flow.
3. The server creates the Tenant and its first Tenant Admin membership through
   the authorized atomic provisioning path.
4. The Tenant Admin creates the first Workspace through the authorized atomic
   provisioning path.
5. Every record and membership is created from authenticated server context;
   no bootstrap fixture or client-supplied identity is trusted.

No default Workspace is auto-approved. No role is inherited across Platform,
Tenant, or Workspace scopes. Generation epochs are initialized by the control
plane at creation time, not guessed from this empty package.

## Explicitly not included

- No fake/demo customer records.
- No seeded Platform Admin or Tenant Admin account.
- No active subscription or published plan approval.
- No credentials, secrets, payment configuration, production migrations,
  deployment, tenant enrollment, or cutover.
