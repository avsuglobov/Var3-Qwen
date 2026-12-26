#!/usr/bin/env python3
"""Validate the explicit empty Greenfield SaaS bootstrap package (stdlib only)."""
from __future__ import annotations

import csv
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EXPECTED = {
    "tc0201_tenants.v1.csv": ["source_tenant_ref", "tenant_id", "tenant_slug", "tenant_name", "tenant_status", "generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0202_workspaces.v1.csv": ["source_workspace_ref", "workspace_id", "tenant_id", "workspace_slug", "workspace_name", "workspace_status", "generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0203_users.v1.csv": ["source_user_ref", "user_id", "identity_provider_ref", "login", "email", "user_status", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0204_memberships.v1.csv": ["source_membership_ref", "membership_id", "user_id", "scope_type", "scope_id", "role_code", "membership_status", "scope_generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
}
FILES = {**{k: k for k in EXPECTED}, "tc0205_relationship_reviews.v1.json": "tc0205_relationship_reviews.v1.json"}


def validate(folder: Path) -> dict[str, int]:
    manifest = json.loads((folder / "package.v1.json").read_text(encoding="utf-8"))
    if manifest.get("contract_id") != "aiws.tc-data-package" or manifest.get("contract_version") != "1.0.0":
        raise ValueError("unsupported contract id/version")
    if manifest.get("package_mode") != "GREENFIELD_BOOTSTRAP":
        raise ValueError("package_mode must be GREENFIELD_BOOTSTRAP")
    if manifest.get("hierarchy") != ["PLATFORM", "TENANT", "WORKSPACE"]:
        raise ValueError("hierarchy mismatch")
    expected_map = {
        "TC-0201": "tc0201_tenants.v1.csv", "TC-0202": "tc0202_workspaces.v1.csv",
        "TC-0203": "tc0203_users.v1.csv", "TC-0204": "tc0204_memberships.v1.csv",
        "TC-0205": "tc0205_relationship_reviews.v1.json",
    }
    if manifest.get("files") != expected_map:
        raise ValueError("canonical file map mismatch")
    meta = manifest.get("export_metadata", {})
    if meta.get("sanitized") is not True or meta.get("contains_credentials") is not False:
        raise ValueError("bootstrap metadata must be sanitized and credential-free")
    if not isinstance(meta.get("platform_generation_epoch"), int) or meta["platform_generation_epoch"] < 0:
        raise ValueError("invalid platform_generation_epoch")
    for field in ("export_id", "source_system", "created_at"):
        if not isinstance(meta.get(field), str) or not meta[field].strip():
            raise ValueError(f"missing export_metadata.{field}")
    created = datetime.fromisoformat(meta["created_at"].replace("Z", "+00:00"))
    if created.tzinfo is None:
        raise ValueError("created_at must include timezone")

    counts = {}
    for filename, header in EXPECTED.items():
        path = folder / filename
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.reader(stream)
            actual = next(reader, None)
            if actual != header:
                raise ValueError(f"{filename}: header mismatch")
            rows = list(reader)
        if rows:
            raise ValueError(f"{filename}: Greenfield bootstrap must contain zero data rows")
        counts[filename] = 0

    reviews = json.loads((folder / "tc0205_relationship_reviews.v1.json").read_text(encoding="utf-8"))
    if reviews != []:
        raise ValueError("TC-0205 must be an empty array in an empty bootstrap package")
    counts["tc0205_relationship_reviews.v1.json"] = 0

    policy_path = folder / "bootstrap-policy.v1.json"
    if policy_path.exists():
        policy = json.loads(policy_path.read_text(encoding="utf-8"))
        if policy.get("status") != "PROPOSED_REQUIRES_OWNER_APPROVAL":
            raise ValueError("bootstrap policy must remain proposed pending owner approval")
        if policy.get("commercial", {}).get("oad_03_approval_required") is not True:
            raise ValueError("OAD-03 approval gate must remain enabled")
        if policy.get("commercial", {}).get("plan_status") != "NOT_PUBLISHED":
            raise ValueError("Free plan must not be represented as published by bootstrap")
        if policy.get("safety_gates", {}).get("staging_production_migrations") != "NOT_AUTHORIZED":
            raise ValueError("staging/production migration must remain unauthorized")
    return counts


if __name__ == "__main__":
    try:
        result = validate(Path(sys.argv[1]).resolve())
    except (OSError, ValueError, json.JSONDecodeError, IndexError) as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise SystemExit(1)
    print("PASS: Greenfield bootstrap package is structurally valid; no records were created.")
    print(json.dumps(result, sort_keys=True))
