#!/usr/bin/env python3
"""Offline validator for canonical TC-0201..TC-0205 data package v1.

Uses only the Python standard library. Performs no network or database access.
PENDING_REVIEW and REJECTED rows are retained as input evidence but excluded
from effective counts. APPROVED rows require explicit human evidence.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SCHEMA_DIR = ROOT / "schemas"
FILES = {
    "tc0201_tenants.v1.csv": ["source_tenant_ref", "tenant_id", "tenant_slug", "tenant_name", "tenant_status", "generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0202_workspaces.v1.csv": ["source_workspace_ref", "workspace_id", "tenant_id", "workspace_slug", "workspace_name", "workspace_status", "generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0203_users.v1.csv": ["source_user_ref", "user_id", "identity_provider_ref", "login", "email", "user_status", "review_status", "evidence_ref", "approved_by", "approval_ref"],
    "tc0204_memberships.v1.csv": ["source_membership_ref", "membership_id", "user_id", "scope_type", "scope_id", "role_code", "membership_status", "scope_generation_epoch", "review_status", "evidence_ref", "approved_by", "approval_ref"],
}
STATUSES = {"active", "suspended", "inactive", "pending"}
REVIEW = {"PENDING_REVIEW", "APPROVED", "REJECTED"}
ROLES = {
    "PLATFORM": {"platform_admin", "platform_auditor", "platform_support"},
    "TENANT": {"tenant_owner", "tenant_admin", "tenant_member", "tenant_billing"},
    "WORKSPACE": {"workspace_admin", "workspace_manager", "workspace_member", "workspace_viewer"},
}
DEFAULT_IDS = {"default", "default-workspace"}
APPROVAL_FIELDS = ("evidence_ref", "approved_by", "approval_ref")


def _is_default_reference(value: str) -> bool:
    normalized = re.sub(r"[\s_]+", "-", value.strip().casefold())
    return normalized in DEFAULT_IDS


UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")


def _fail(message: str) -> None:
    raise ValueError(message)


def _uuid(value: str, label: str, file: str, line: int) -> None:
    if not UUID_RE.fullmatch(value.strip()):
        _fail(f"{file}:{line}: {label} must be a canonical UUID")


def _epoch(value: str, label: str, file: str, line: int) -> int:
    try:
        result = int(value)
    except (TypeError, ValueError):
        _fail(f"{file}:{line}: {label} must be a non-negative integer")
    if result < 0 or str(result) != value.strip():
        _fail(f"{file}:{line}: {label} must be a canonical non-negative integer")
    return result


def _csv(folder: Path, name: str) -> list[dict[str, str]]:
    path = folder / name
    if not path.is_file():
        _fail(f"missing required file: {name}")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != FILES[name]:
            _fail(f"{name}: header mismatch; expected {','.join(FILES[name])}")
        rows = list(reader)
    for line, row in enumerate(rows, 2):
        if None in row or any(value is None for value in row.values()):
            _fail(f"{name}:{line}: malformed CSV row")
    return rows

def _optional_csv(folder: Path, name: str, expected_header: list[str]) -> list[dict[str, str]] | None:
    path = folder / name
    if not path.exists():
        return None
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != expected_header:
            _fail(f"{name}: header mismatch; expected {','.join(expected_header)}")
        rows = list(reader)
    for line, row in enumerate(rows, 2):
        if None in row or any(value is None for value in row.values()):
            _fail(f"{name}:{line}: malformed CSV row")
    if not rows:
        _fail(f"{name}: supplemental dataset must not be empty when supplied")
    return rows



def _review(row: dict[str, str], file: str, line: int) -> bool:
    status = row["review_status"].strip()
    if status not in REVIEW:
        _fail(f"{file}:{line}: review_status must be one of {sorted(REVIEW)}")
    if status == "APPROVED":
        missing = [field for field in APPROVAL_FIELDS if not row[field].strip()]
        if missing:
            _fail(f"{file}:{line}: APPROVED row missing {','.join(missing)}")
        return True
    if row["approved_by"].strip() or row["approval_ref"].strip():
        _fail(f"{file}:{line}: non-approved row must not carry approver/approval reference")
    return False


def _unique(rows: list[dict[str, str]], field: str, file: str, line_start: int = 2) -> None:
    seen: set[str] = set()
    for line, row in enumerate(rows, line_start):
        value = row[field].strip()
        if not value or value in seen:
            _fail(f"{file}:{line}: empty or duplicate {field}")
        seen.add(value)


def _json_reviews(folder: Path) -> list[dict]:
    name = "tc0205_relationship_reviews.v1.json"
    path = folder / name
    if not path.is_file():
        _fail(f"missing required file: {name}")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        _fail(f"{name}: invalid JSON: {error}")
    if not isinstance(data, list):
        _fail(f"{name}: top-level value must be an array")
    required = {"review_id", "relationship_type", "source_refs", "candidate_target_refs", "reason_codes", "review_status", "evidence_refs"}
    allowed = required | {"reviewer", "approval_ref", "reviewed_at", "notes"}
    seen: set[str] = set()
    relationships = {"TENANT_IDENTITY", "WORKSPACE_TO_TENANT", "USER_IDENTITY", "TENANT_MEMBERSHIP", "WORKSPACE_MEMBERSHIP", "PLATFORM_MEMBERSHIP"}
    reasons = {"MULTIPLE_CANDIDATES", "MISSING_SOURCE_EVIDENCE", "IDENTITY_COLLISION", "DEFAULT_WORKSPACE", "CROSS_TENANT_CONFLICT", "ROLE_AMBIGUITY", "GENERATION_MISMATCH", "MISSING_TARGET", "OTHER"}
    for index, row in enumerate(data, 1):
        label = f"{name}:item {index}"
        if not isinstance(row, dict) or set(row) - allowed or required - set(row):
            _fail(f"{label}: invalid object fields")
        rid = row["review_id"]
        if not isinstance(rid, str) or not rid.strip() or rid in seen:
            _fail(f"{label}: empty or duplicate review_id")
        seen.add(rid)
        if not isinstance(row["relationship_type"], str) or row["relationship_type"] not in relationships:
            _fail(f"{label}: invalid relationship_type")
        for field in ("source_refs", "candidate_target_refs", "reason_codes", "evidence_refs"):
            if not isinstance(row[field], list) or any(not isinstance(x, str) or not x.strip() for x in row[field]):
                _fail(f"{label}: {field} must be an array of non-empty strings")
        if not row["source_refs"] or not row["reason_codes"] or any(not isinstance(x, str) or x not in reasons for x in row["reason_codes"]):
            _fail(f"{label}: source_refs and valid reason_codes are required")
        if not isinstance(row["review_status"], str) or row["review_status"] not in REVIEW:
            _fail(f"{label}: invalid review_status")
        is_default = "DEFAULT_WORKSPACE" in row["reason_codes"] or any(_is_default_reference(x) for x in row["candidate_target_refs"])
        if is_default and row["review_status"] == "APPROVED":
            _fail(f"{label}: default-workspace relationship cannot be approved")
        if row["review_status"] == "APPROVED":
            if not row["evidence_refs"]:
                _fail(f"{label}: APPROVED item requires at least one evidence reference")
            if not all(isinstance(row.get(k), str) and row[k].strip() for k in ("reviewer", "approval_ref", "reviewed_at")):
                _fail(f"{label}: APPROVED item requires reviewer, approval_ref and reviewed_at")
            try:
                dt = datetime.fromisoformat(row["reviewed_at"].replace("Z", "+00:00"))
            except ValueError:
                _fail(f"{label}: reviewed_at must be ISO-8601")
            if dt.tzinfo is None:
                _fail(f"{label}: reviewed_at must include timezone")
        elif any(row.get(k) not in (None, "") for k in ("reviewer", "approval_ref", "reviewed_at")):
            _fail(f"{label}: non-approved item must not carry approval fields")
    return data


def validate(folder: Path) -> dict[str, int]:
    manifest_path = folder / "package.v1.json"
    if not manifest_path.is_file():
        _fail("missing required file: package.v1.json")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        _fail(f"package.v1.json: invalid JSON: {error}")
    expected_files = {
        "TC-0201": "tc0201_tenants.v1.csv",
        "TC-0202": "tc0202_workspaces.v1.csv",
        "TC-0203": "tc0203_users.v1.csv",
        "TC-0204": "tc0204_memberships.v1.csv",
        "TC-0205": "tc0205_relationship_reviews.v1.json",
    }
    required_manifest_fields = {"contract_id", "contract_version", "hierarchy", "files", "export_metadata"}
    allowed_manifest_fields = required_manifest_fields | {"supplemental_files"}
    if not isinstance(manifest, dict) or not required_manifest_fields.issubset(manifest) or set(manifest) - allowed_manifest_fields:
        _fail("package.v1.json: manifest must contain the canonical required fields and optional supplemental_files only")
    expected_supplemental = {"plan_catalog": "saas_plan_catalog.v1.csv", "subscription_seed": "saas_subscription_seed.v1.csv"}
    if "supplemental_files" in manifest and manifest["supplemental_files"] != expected_supplemental:
        _fail("package.v1.json: invalid supplemental_files declaration")
    if manifest.get("contract_id") != "aiws.tc-data-package" or manifest.get("contract_version") != "1.0.0":
        _fail("package.v1.json: unsupported contract id/version")
    if manifest.get("hierarchy") != ["PLATFORM", "TENANT", "WORKSPACE"] or manifest.get("files") != expected_files:
        _fail("package.v1.json: hierarchy or file map mismatch")
    meta = manifest.get("export_metadata", {})
    if not isinstance(meta, dict):
        _fail("package.v1.json: export_metadata must be an object")
    if set(meta) != {"export_id", "created_at", "source_system", "platform_generation_epoch", "sanitized", "contains_credentials"}:
        _fail("package.v1.json: export_metadata fields do not match v1 contract")
    if not all(isinstance(meta.get(k), str) and meta[k].strip() for k in ("export_id", "created_at", "source_system")):
        _fail("package.v1.json: export_metadata string fields are required")
    try:
        created = datetime.fromisoformat(meta["created_at"].replace("Z", "+00:00"))
    except ValueError:
        _fail("package.v1.json: created_at must be ISO-8601")
    if created.tzinfo is None or meta.get("sanitized") is not True or meta.get("contains_credentials") is not False:
        _fail("package.v1.json: export must be timezone-aware, sanitized and credential-free")
    platform_epoch = meta.get("platform_generation_epoch")
    if type(platform_epoch) is not int or platform_epoch < 0:
        _fail("package.v1.json: platform_generation_epoch must be a non-negative integer")

    # Cross-check executable CSV header expectations against the published schema.
    header_schema = json.loads((SCHEMA_DIR / "csv_headers.v1.json").read_text(encoding="utf-8"))
    schema_headers = header_schema.get("properties", {})
    for filename, expected_header in FILES.items():
        declared = schema_headers.get(filename, {}).get("const")
        if declared != expected_header:
            _fail(f"csv_headers.v1.json: schema/header drift for {filename}")

    tenants = _csv(folder, "tc0201_tenants.v1.csv")
    workspaces = _csv(folder, "tc0202_workspaces.v1.csv")
    users = _csv(folder, "tc0203_users.v1.csv")
    memberships = _csv(folder, "tc0204_memberships.v1.csv")
    reviews = _json_reviews(folder)
    blocked_source_refs = {
        source_ref
        for review in reviews
        if review["review_status"] in {"PENDING_REVIEW", "REJECTED"}
        for source_ref in review["source_refs"]
    }
    for filename, rows in (("TC-0201", tenants), ("TC-0202", workspaces), ("TC-0203", users), ("TC-0204", memberships)):
        if not rows:
            _fail(f"{filename}: dataset must contain at least one source row (use PENDING_REVIEW for unresolved records)")

    _unique(tenants, "source_tenant_ref", "tc0201_tenants.v1.csv")
    _unique(tenants, "tenant_id", "tc0201_tenants.v1.csv")
    _unique(workspaces, "source_workspace_ref", "tc0202_workspaces.v1.csv")
    _unique(workspaces, "workspace_id", "tc0202_workspaces.v1.csv")
    _unique(users, "source_user_ref", "tc0203_users.v1.csv")
    _unique(users, "user_id", "tc0203_users.v1.csv")
    _unique(memberships, "source_membership_ref", "tc0204_memberships.v1.csv")
    _unique(memberships, "membership_id", "tc0204_memberships.v1.csv")

    tenant_ids: set[str] = set()
    tenant_epochs: dict[str, int] = {}
    tenant_effective = 0
    for line, row in enumerate(tenants, 2):
        _uuid(row["tenant_id"], "tenant_id", "tc0201_tenants.v1.csv", line)
        epoch = _epoch(row["generation_epoch"], "generation_epoch", "tc0201_tenants.v1.csv", line)
        if row["tenant_status"] not in STATUSES:
            _fail(f"tc0201_tenants.v1.csv:{line}: invalid tenant_status")
        if not row["tenant_slug"].strip() or not row["tenant_name"].strip():
            _fail(f"tc0201_tenants.v1.csv:{line}: tenant_slug and tenant_name are required")
        approved = _review(row, "tc0201_tenants.v1.csv", line)
        if approved and row["source_tenant_ref"] in blocked_source_refs:
            _fail(f"tc0201_tenants.v1.csv:{line}: relationship review blocks approval")
        if approved and row["tenant_status"] != "active":
            _fail(f"tc0201_tenants.v1.csv:{line}: only active Tenant can be APPROVED")
        if approved:
            tenant_effective += 1
            tenant_ids.add(row["tenant_id"])
            tenant_epochs[row["tenant_id"]] = epoch

    workspace_ids: set[str] = set()
    workspace_epochs: dict[str, int] = {}
    workspace_effective = 0
    for line, row in enumerate(workspaces, 2):
        _uuid(row["workspace_id"], "workspace_id", "tc0202_workspaces.v1.csv", line)
        _uuid(row["tenant_id"], "tenant_id", "tc0202_workspaces.v1.csv", line)
        _epoch(row["generation_epoch"], "generation_epoch", "tc0202_workspaces.v1.csv", line)
        if row["workspace_status"] not in STATUSES:
            _fail(f"tc0202_workspaces.v1.csv:{line}: invalid workspace_status")
        if not row["workspace_slug"].strip() or not row["workspace_name"].strip():
            _fail(f"tc0202_workspaces.v1.csv:{line}: workspace_slug and workspace_name are required")
        is_default = any(_is_default_reference(value) for value in (row["workspace_id"], row["workspace_slug"], row["workspace_name"], row["source_workspace_ref"]))
        approved = _review(row, "tc0202_workspaces.v1.csv", line)
        if approved and row["source_workspace_ref"] in blocked_source_refs:
            _fail(f"tc0202_workspaces.v1.csv:{line}: relationship review blocks approval")
        if is_default and approved:
            _fail(f"tc0202_workspaces.v1.csv:{line}: default-workspace cannot be approved")
        if approved:
            if row["tenant_id"] not in tenant_ids:
                _fail(f"tc0202_workspaces.v1.csv:{line}: Workspace references missing/unapproved Tenant")
            if row["workspace_status"] != "active":
                _fail(f"tc0202_workspaces.v1.csv:{line}: only active Workspace can be APPROVED")
            workspace_effective += 1
            workspace_ids.add(row["workspace_id"])
            workspace_epochs[row["workspace_id"]] = int(row["generation_epoch"])

    user_ids: set[str] = set()
    logins: set[str] = set()
    user_effective = 0
    for line, row in enumerate(users, 2):
        _uuid(row["user_id"], "user_id", "tc0203_users.v1.csv", line)
        if row["user_status"] not in STATUSES:
            _fail(f"tc0203_users.v1.csv:{line}: invalid user_status")
        if not row["login"].strip():
            _fail(f"tc0203_users.v1.csv:{line}: login is required")
        approved = _review(row, "tc0203_users.v1.csv", line)
        if approved and row["source_user_ref"] in blocked_source_refs:
            _fail(f"tc0203_users.v1.csv:{line}: relationship review blocks approval")
        if approved:
            if row["user_status"] != "active":
                _fail(f"tc0203_users.v1.csv:{line}: only active User can be APPROVED")
            login = row["login"].strip().casefold()
            if login in logins:
                _fail(f"tc0203_users.v1.csv:{line}: case-insensitive login collision")
            logins.add(login)
            user_ids.add(row["user_id"])
            user_effective += 1

    membership_keys: set[tuple[str, str, str]] = set()
    membership_effective = 0
    for line, row in enumerate(memberships, 2):
        _uuid(row["membership_id"], "membership_id", "tc0204_memberships.v1.csv", line)
        _uuid(row["user_id"], "user_id", "tc0204_memberships.v1.csv", line)
        scope_type = row["scope_type"]
        if scope_type not in ROLES:
            _fail(f"tc0204_memberships.v1.csv:{line}: invalid scope_type")
        if row["role_code"] not in ROLES[scope_type]:
            _fail(f"tc0204_memberships.v1.csv:{line}: role_code is invalid for {scope_type} scope")
        if row["membership_status"] not in STATUSES:
            _fail(f"tc0204_memberships.v1.csv:{line}: invalid membership_status")
        epoch = _epoch(row["scope_generation_epoch"], "scope_generation_epoch", "tc0204_memberships.v1.csv", line)
        approved = _review(row, "tc0204_memberships.v1.csv", line)
        if approved and row["source_membership_ref"] in blocked_source_refs:
            _fail(f"tc0204_memberships.v1.csv:{line}: relationship review blocks approval")
        if not approved:
            continue
        if row["membership_status"] != "active":
            _fail(f"tc0204_memberships.v1.csv:{line}: only active memberships can be APPROVED")
        if row["user_id"] not in user_ids:
            _fail(f"tc0204_memberships.v1.csv:{line}: missing/unapproved User")
        scope_id = row["scope_id"].strip()
        if scope_type == "PLATFORM":
            if scope_id != "platform" or epoch != platform_epoch:
                _fail(f"tc0204_memberships.v1.csv:{line}: PLATFORM scope_id or generation epoch mismatch")
        elif scope_type == "TENANT":
            if scope_id not in tenant_ids or tenant_epochs[scope_id] != epoch:
                _fail(f"tc0204_memberships.v1.csv:{line}: missing/unapproved Tenant or stale generation epoch")
        elif scope_type == "WORKSPACE":
            if scope_id not in workspace_ids or workspace_epochs[scope_id] != epoch:
                _fail(f"tc0204_memberships.v1.csv:{line}: missing/unapproved Workspace or stale generation epoch")
        key = (row["user_id"], scope_type, scope_id)
        if key in membership_keys:
            _fail(f"tc0204_memberships.v1.csv:{line}: duplicate user/scope membership")
        membership_keys.add(key)
        membership_effective += 1

    # Optional commercial extension preserves the former A-format plan/subscription
    # datasets without overloading TC-0201..TC-0205 or bypassing OAD-03.
    header_properties = schema_headers
    plan_header = header_properties["saas_plan_catalog.v1.csv"]["const"]
    subscription_header = header_properties["saas_subscription_seed.v1.csv"]["const"]
    plan_rows = _optional_csv(folder, "saas_plan_catalog.v1.csv", plan_header)
    subscription_rows = _optional_csv(folder, "saas_subscription_seed.v1.csv", subscription_header)
    commercial_declared = "supplemental_files" in manifest
    commercial_present = plan_rows is not None and subscription_rows is not None
    if (plan_rows is None) != (subscription_rows is None) or commercial_declared != commercial_present:
        _fail("commercial extension must declare and supply both plan catalog and subscription seed files")
    if plan_rows is not None and subscription_rows is not None:
        plan_versions: set[tuple[str, str]] = set()
        for line, row in enumerate(plan_rows, 2):
            key = (row["plan_code"].strip(), row["version"].strip())
            if not all(key) or key in plan_versions:
                _fail(f"saas_plan_catalog.v1.csv:{line}: empty or duplicate plan_code/version")
            if row["status"] != "published" or not row["owner_decision_ref"].strip():
                _fail(f"saas_plan_catalog.v1.csv:{line}: plan version must be published with owner decision")
            try:
                entitlements = json.loads(row["entitlements_json"])
            except json.JSONDecodeError as error:
                _fail(f"saas_plan_catalog.v1.csv:{line}: invalid entitlements JSON: {error}")
            if not isinstance(entitlements, dict) or not entitlements:
                _fail(f"saas_plan_catalog.v1.csv:{line}: entitlements must be a non-empty object")
            for entitlement, value in entitlements.items():
                if not isinstance(entitlement, str) or not re.fullmatch(r"[a-z][a-z0-9_.-]{1,63}", entitlement) or type(value) is not int or value < 0:
                    _fail(f"saas_plan_catalog.v1.csv:{line}: invalid entitlement {entitlement}")
            plan_versions.add(key)
        seeded_tenants: set[str] = set()
        for line, row in enumerate(subscription_rows, 2):
            tenant_id = row["tenant_id"].strip()
            if tenant_id not in tenant_ids or row["plan_code"] != "free" or (row["plan_code"], row["plan_version"]) not in plan_versions:
                _fail(f"saas_subscription_seed.v1.csv:{line}: unknown approved Tenant or published free plan version")
            if tenant_id in seeded_tenants or not row["owner_decision_ref"].strip():
                _fail(f"saas_subscription_seed.v1.csv:{line}: duplicate Tenant seed or missing owner decision")
            try:
                start = datetime.fromisoformat(row["period_start"].replace("Z", "+00:00"))
                end = datetime.fromisoformat(row["period_end"].replace("Z", "+00:00"))
            except ValueError as error:
                _fail(f"saas_subscription_seed.v1.csv:{line}: invalid ISO-8601 period: {error}")
            if start.tzinfo is None or end.tzinfo is None or end <= start:
                _fail(f"saas_subscription_seed.v1.csv:{line}: invalid timezone-aware subscription period")
            seeded_tenants.add(tenant_id)
        if seeded_tenants != tenant_ids:
            _fail(f"commercial extension coverage mismatch; missing={sorted(tenant_ids-seeded_tenants)}, extra={sorted(seeded_tenants-tenant_ids)}")

    return {
        "tenant_rows": len(tenants), "approved_tenants": tenant_effective,
        "workspace_rows": len(workspaces), "approved_workspaces": workspace_effective,
        "user_rows": len(users), "approved_users": user_effective,
        "membership_rows": len(memberships), "approved_memberships": membership_effective,
        "relationship_reviews": len(reviews),
        "pending_reviews": sum(1 for row in reviews if row["review_status"] == "PENDING_REVIEW"),
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python validate.py <sanitized-export-directory>")
    try:
        print(json.dumps({"status": "PASS", **validate(Path(sys.argv[1]))}, sort_keys=True))
    except (OSError, ValueError) as error:
        print(f"BLOCKED: {error}", file=sys.stderr)
        raise SystemExit(2)
