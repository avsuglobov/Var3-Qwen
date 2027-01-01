# CORE CI workflow-start failure diagnosis — 2027-01-01

## Scope

Investigated the seven GitHub Actions runs created for CORE branch commit `da84c2dcb56b1d7880e44e242ac4d6568702b209`:

- CI #53127749559
- CORE hosted E2E #53127750581
- UI audit #53127748486
- W-0.1 migrations #53127751663
- W-2.1.1a provisioning matrix #53127747403
- W-3.1 Tenant PostgreSQL #53127752731
- W-4 TXCORE PostgreSQL #53127753638

All seven runs concluded `failure`. GitHub's jobs endpoint returned `total_count: 0` for every run. These were workflow-initialization/configuration failures, not test jobs failing assertions.

## Root cause

The PostgreSQL service `command` key was indented two spaces too far in the affected workflow YAML. Under:

```yaml
services:
  postgres:
    image: postgres:...
      command: >-
        -c fsync=off ...
```

`command` was nested under the scalar `image` value instead of being a sibling service property. This made the workflow configuration invalid before any job could be created.

The defect is directly evidenced by the corrective commits:

- `95569bd963c058d6815ebdfc23b26fd575948349` — `ci: fix PostgreSQL service command indentation`
- `26fa10e15a4d88b3aea444c244f0aa6b09b60e34` — same correction applied to the remaining workflow definitions.

The commit diffs move `command` from 10 spaces to 8 spaces and its folded scalar body from 12 to 10 spaces, making `image` and `command` siblings under `services.postgres`.

## Current branch verification

Current CORE HEAD remains `5cb81606b75a33ef69f2d4dc428109c75d4eedc7`.

Compared with the failed SHA, the seven commits to current HEAD modify exactly these seven workflow files plus `web/package-lock.json`. Read-back of all seven workflow files at current HEAD confirms each PostgreSQL service `command` is now aligned with `image`:

- `.github/workflows/ci.yml`
- `.github/workflows/core-hosted-e2e.yml`
- `.github/workflows/ui-audit.yml`
- `.github/workflows/w01-migrations.yml`
- `.github/workflows/w2-1-1a-provision-matrix.yml`
- `.github/workflows/w3-1-tenant-postgres.yml`
- `.github/workflows/w4-txcore-postgres.yml`

This resolves the identified workflow-YAML defect in the current branch. It does not prove that the workflows or tests pass.

## Exact-SHA acceptance status

At the time of this investigation, current HEAD `5cb8160...` has no Actions runs, no check-runs, and no combined status entries. The branch has no open pull request found for this source branch. Existing workflows are configured for pushes/PRs targeting `main` or manual dispatch; no current-HEAD run was available to inspect.

No tests were launched during this investigation. Therefore no PASS is claimed for current HEAD. The last fully green evidence remains CI #53126122904 (16/16 jobs) and CORE hosted E2E #53126122960 (11/11 jobs) on ancestor SHA `26d5d91e6c9e87dff9f249a5650e5d02ebc0e281`.

## Architecture work still open

The generic `withInboundDeliveryTransaction()` helper exists and accepts a transaction-scoped SQL client, but repository consumers are not wired through it. The current Store API is a synchronous snapshot interface backed by a PostgreSQL write-behind mirror; it cannot be made atomic with the inbox receipt merely by calling the existing Store methods inside the callback. A transaction-aware domain-write contract and explicit consumer migration are required before claiming atomic inbound processing.

Remaining work includes:
- design and implement a transaction-aware Store/domain-write API without breaking the existing snapshot contract;
- wire real IMAP, Telegram and webhook consumers to the inbox transaction;
- ensure message/lead/event writes use the same transaction client;
- implement durable SMTP/Telegram/CalDAV delivery adapters where required;
- add PostgreSQL 16/17 replay, crash-recovery, stale-cursor, concurrent-delivery and Tenant-revocation race tests.

Tenant production/customer-data readiness remains **NO-GO** until those gaps are closed and exact-SHA CI/E2E acceptance is green.
