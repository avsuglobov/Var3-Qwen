#!/usr/bin/env python3
"""Static, fail-closed consistency checks for the future SECURITY VPS deployment."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
CONTRACT = ROOT / "infra/security/deployment/security-deployment-contract.json"


def validate_contract(
    contract: dict[str, Any],
    sql_003: str,
    sql_004: str,
    staging_16: str,
    staging_17: str,
) -> list[str]:
    errors: list[str] = []

    target = contract.get("target", {})
    if target.get("model") != "self_hosted_vps":
        errors.append("target.model must be self_hosted_vps")
    if target.get("production_activation") is not False:
        errors.append("production activation must remain disabled")

    database = contract.get("database", {})
    if database.get("engine") != "PostgreSQL":
        errors.append("database engine must be PostgreSQL")
    if database.get("supported_major_versions") != [16, 17]:
        errors.append("PostgreSQL acceptance matrix must be exactly [16, 17]")
    if database.get("public_ingress") is not False:
        errors.append("public PostgreSQL ingress must remain disabled")
    for version, text in ((16, staging_16), (17, staging_17)):
        if f"postgres:{version}-alpine" not in text:
            errors.append(f"staging PG{version} harness has wrong image")
        if "127.0.0.1:" not in text:
            errors.append(f"staging PG{version} port must bind to loopback only")
        if "POSTGRES_PASSWORD: ${" not in text or ":?" not in text:
            errors.append(f"staging PG{version} must require an explicit password")

    bridge = contract.get("identity_bridge", {})
    if bridge.get("crosswalk_must_be_explicitly_approved") is not True:
        errors.append("crosswalk approval gate must be mandatory")
    if bridge.get("infer_mapping_from_identifiers_or_names") is not False:
        errors.append("identity inference must remain forbidden")
    if bridge.get("require_source_generation_epoch") is not True:
        errors.append("source generation epoch must be mandatory")
    for token in ("CREATE TABLE app.worker_principals", "'worker'", "'webhook'"):
        if token not in sql_003:
            errors.append(f"TC-W4-003 missing required principal contract: {token}")
    for token in (
        "CREATE TABLE app.w3_tc_workspace_mappings",
        "mapping_state = 'approved'",
        "source_generation_epoch",
        "p_evidence_ref",
        "p_approved_by",
        "p_approval_ref",
    ):
        if token not in sql_004:
            errors.append(f"TC-W4-004 missing approved crosswalk/provisioning gate: {token}")

    principals = contract.get("principals", {})
    if principals.get("worker_and_webhook_are_distinct") is not True:
        errors.append("worker and webhook identities must be distinct")
    if principals.get("worker_enabled") is not False or principals.get("webhook_enabled") is not False:
        errors.append("worker and webhook must remain disabled")
    if principals.get("production_principals_created") is not False:
        errors.append("production principals must not be declared created")

    secrets = contract.get("secrets", {})
    if secrets.get("provider_decision_required") is not True:
        errors.append("production secret provider decision must remain an explicit gate")
    if secrets.get("vault_selected") is not False:
        errors.append("Vault must not be represented as selected")
    if secrets.get("file_mode") != "0600" or secrets.get("runtime_mount_read_only") is not True:
        errors.append("TAC keyring delivery must require mode 0600 and read-only mount")
    if secrets.get("secrets_in_repository") is not False or secrets.get("secrets_in_chat") is not False:
        errors.append("secrets must never be placed in repository or chat")

    delivery = contract.get("delivery", {})
    for key in ("production_worker_enabled", "production_adapters_enabled", "external_side_effects_enabled"):
        if delivery.get(key) is not False:
            errors.append(f"{key} must remain false")

    acceptance = contract.get("acceptance", {})
    if acceptance.get("postgres_matrix") != [16, 17]:
        errors.append("acceptance PostgreSQL matrix must be [16, 17]")
    for key in ("require_fail_closed_on_missing_keyring", "require_no_public_database_port",
                "require_mapping_revocation_fencing", "require_separate_worker_webhook_principals"):
        if acceptance.get(key) is not True:
            errors.append(f"acceptance gate {key} must be true")

    return errors


def validate_repository(root: Path = ROOT) -> list[str]:
    try:
        contract = json.loads((root / "infra/security/deployment/security-deployment-contract.json").read_text())
        paths = {
            "sql_003": "infra/txcore/w4/TC-W4-003-worker-principals.sql",
            "sql_004": "infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql",
            "staging_16": "infra/staging/docker-compose.staging-pg16.yml",
            "staging_17": "infra/staging/docker-compose.staging-pg17.yml",
        }
        contents = {key: (root / path).read_text() for key, path in paths.items()}
    except (OSError, json.JSONDecodeError) as exc:
        return [f"cannot load deployment preflight input: {exc}"]
    return validate_contract(contract, **contents)


def main() -> int:
    errors = validate_repository()
    if errors:
        print("SECURITY deployment preflight: FAIL")
        for error in errors:
            print(f"- {error}")
        return 1
    print("SECURITY deployment preflight: PASS (static consistency only; no deployment performed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
