#!/usr/bin/env bash
# Explicit operator wrapper for the isolated PG16/PG17 staging databases.
set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STAGING_DIR="$SCRIPT_DIR"
cd "$STAGING_DIR"

usage() {
  cat <<'USAGE'
Usage:
  ./deploy-staging-db.sh validate [pg16|pg17|all]
  ./deploy-staging-db.sh up       [pg16|pg17|all]
  ./deploy-staging-db.sh status   [pg16|pg17|all]
  ./deploy-staging-db.sh down    [pg16|pg17|all]

Passwords must be exported by the operator as STAGE16_PG_PASSWORD and/or
STAGE17_PG_PASSWORD. Generate them locally; never commit or print them.
This wrapper only manages the isolated staging Compose projects in this folder.
It does not apply migrations, create principals/crosswalks, or enable workers.
USAGE
}

action="${1:-}"
target="${2:-all}"
case "$action" in validate|up|status|down) ;; *) usage >&2; exit 2 ;; esac
case "$target" in pg16|pg17|all) ;; *) usage >&2; exit 2 ;; esac

command -v docker >/dev/null 2>&1 || { echo "docker is required" >&2; exit 1; }
docker compose version >/dev/null

run_one() {
  local version="$1" file password_var project
  file="docker-compose.staging-${version}.yml"
  if [[ "$version" == "pg16" ]]; then
    password_var="STAGE16_PG_PASSWORD"
    project="aiws-w01-staging16"
  else
    password_var="STAGE17_PG_PASSWORD"
    project="aiws-w01-staging17"
  fi

  if [[ "$action" == "validate" || "$action" == "up" ]]; then
    local password="${!password_var:-}"
    if [[ "${#password}" -lt 32 ]]; then
      echo "$password_var must be exported and contain at least 32 characters" >&2
      return 1
    fi
    # --quiet prevents resolved environment values (including passwords) from
    # being printed to the terminal or CI logs.
    env "$password_var=$password" docker compose -p "$project" -f "$file" config --quiet
  fi

  case "$action" in
    validate) printf '%s Compose configuration: valid\n' "$version" ;;
    up) env "$password_var=${!password_var}" docker compose -p "$project" -f "$file" up -d ;;
    status) docker compose -p "$project" -f "$file" ps ;;
    down) docker compose -p "$project" -f "$file" down ;;
  esac
}

if [[ "$target" == "all" || "$target" == "pg16" ]]; then run_one pg16; fi
if [[ "$target" == "all" || "$target" == "pg17" ]]; then run_one pg17; fi
