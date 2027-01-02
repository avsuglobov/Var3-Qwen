# SECURITY staging deployment bundle (PG16 + PG17)

**Scope:** isolated, operator-invoked staging databases only. This is not a VPS
production deployment and does not apply migrations or provision identity data.

## Included resources

- `docker-compose.staging-pg16.yml` — isolated PostgreSQL 16, loopback
  `127.0.0.1:54326`, project/volume/credential namespace dedicated to PG16.
- `docker-compose.staging-pg17.yml` — isolated PostgreSQL 17, loopback
  `127.0.0.1:54327`, project/volume/credential namespace dedicated to PG17.
- `deploy-staging-db.sh` — explicit validate/up/status/down wrapper.
- `test_staging_deployment_bundle.py` — static safety tests.

## Requirements

- Docker Engine with Docker Compose v2.
- Bash.
- Generate separate passwords locally; each must contain at least 32 characters.
  Do not paste passwords into chat, commit them, or put them in shell history.

Example in a local terminal (not in CI/chat):

```sh
export STAGE16_PG_PASSWORD="$(openssl rand -hex 32)"
export STAGE17_PG_PASSWORD="$(openssl rand -hex 32)"
```

## Operator commands

Run from the repository root:

```sh
bash infra/staging/deploy-staging-db.sh validate all
bash infra/staging/deploy-staging-db.sh up all
bash infra/staging/deploy-staging-db.sh status all
bash infra/staging/deploy-staging-db.sh down all
```

Use `pg16` or `pg17` instead of `all` to operate on one isolated cluster.
The wrapper validates the Compose model with quiet output before starting.
It never uses `down -v`; persistent staging volumes are retained.

## Connection endpoints

- PG16: `127.0.0.1:54326/aiws_stage16`, role `aiws_stage16`.
- PG17: `127.0.0.1:54327/aiws_stage17`, role `aiws_stage17`.

Passwords are the locally exported values; connection strings are intentionally
not assembled or printed by the wrapper.

## Safety boundary

- Both published ports bind to loopback only; do not change to `0.0.0.0`.
- Each major version has a distinct Compose project, container, volume, database,
  role, and password variable.
- No production DATABASE_URL, production volume, worker, webhook, or adapter is
  referenced.
- The wrapper does not run SQL migrations, insert crosswalk rows, create
  principals, create TAC keys, or call external services.
- Do not use these disposable harnesses as a production secret-management
  solution. Production secret provider remains an unresolved W-2 decision.

## Validation

```sh
python3 infra/staging/test_staging_deployment_bundle.py
bash -n infra/staging/deploy-staging-db.sh
```

A successful static bundle test does not replace the live PostgreSQL 16/17
acceptance workflows or a separately approved staging rehearsal.
