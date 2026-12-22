#!/usr/bin/env python3
"""Offline structural validator for owner-reviewed TC-0201..TC-0205 CSV files."""
import csv, json, re, sys
from datetime import datetime
from pathlib import Path

SPECS = {
 "tc0201_tenant_map.csv": "legacy_workspace_id,tenant_group_key,tenant_slug,tenant_name,decision,evidence_ref,approved_by,approval_ref",
 "tc0202_user_map.csv": "legacy_user_id,target_user_id,login,email,decision,evidence_ref,approved_by,approval_ref",
 "tc0203_memberships.csv": "legacy_workspace_id,legacy_user_id,tenant_group_key,tenant_role,workspace_role,decision,evidence_ref,approved_by,approval_ref",
 "tc0204_plan_catalog.csv": "plan_code,plan_name,version,status,entitlements_json,owner_decision_ref",
 "tc0205_subscription_seed.csv": "tenant_group_key,plan_code,plan_version,period_start,period_end,owner_decision_ref",
}
APPROVAL = ("evidence_ref", "approved_by", "approval_ref")

def load(path, header):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != header.split(","):
            raise ValueError(f"{path.name}: header mismatch")
        rows = list(reader)
    if not rows:
        raise ValueError(f"{path.name}: empty dataset")
    return rows

def is_approved(row, file, line):
    decision = row["decision"].strip().lower()
    if decision == "quarantine":
        return False
    if decision != "approved":
        raise ValueError(f"{file}:{line}: decision must be approved or quarantine")
    if any(not row[field].strip() for field in APPROVAL):
        raise ValueError(f"{file}:{line}: missing approval evidence")
    return True

def unique(rows, field, file):
    values = [row[field].strip() for row in rows]
    if any(not value for value in values) or len(values) != len(set(values)):
        raise ValueError(f"{file}: empty or duplicate {field}")

def validate(folder):
    d = {name: load(folder / name, header) for name, header in SPECS.items()}
    tenants, users, memberships, plans, subs = (d[k] for k in SPECS)
    unique(tenants, "legacy_workspace_id", "tc0201_tenant_map.csv")
    unique(users, "legacy_user_id", "tc0202_user_map.csv")
    unique(users, "target_user_id", "tc0202_user_map.csv")
    unique(plans, "plan_code", "tc0204_plan_catalog.csv")
    groups = set()
    for line, row in enumerate(tenants, 2):
        if row["legacy_workspace_id"].strip().lower() == "default" and row["decision"].strip().lower() == "approved":
            raise ValueError(f"tc0201_tenant_map.csv:{line}: default Workspace cannot be approved")
        if is_approved(row, "tc0201_tenant_map.csv", line):
            groups.add(row["tenant_group_key"].strip())
    user_ids, logins = set(), {}
    for line, row in enumerate(users, 2):
        if is_approved(row, "tc0202_user_map.csv", line):
            user_ids.add(row["legacy_user_id"].strip())
            login = row["login"].strip().casefold()
            if not login or (login in logins and logins[login] != row["legacy_user_id"].strip()):
                raise ValueError(f"tc0202_user_map.csv:{line}: empty or colliding login")
            logins[login] = row["legacy_user_id"].strip()
    approved_memberships = 0
    for line, row in enumerate(memberships, 2):
        if not is_approved(row, "tc0203_memberships.csv", line):
            continue
        if row["tenant_group_key"].strip() not in groups or row["legacy_user_id"].strip() not in user_ids:
            raise ValueError(f"tc0203_memberships.csv:{line}: unknown or quarantined Tenant/User")
        if row["tenant_role"] not in {"tenant_admin", "manager", "viewer"} or row["workspace_role"] not in {"admin", "manager", "viewer"}:
            raise ValueError(f"tc0203_memberships.csv:{line}: invalid role")
        approved_memberships += 1
    versions = set()
    for line, row in enumerate(plans, 2):
        if row["status"] != "published" or not row["owner_decision_ref"].strip():
            raise ValueError(f"tc0204_plan_catalog.csv:{line}: plan version is not owner-approved and published")
        try:
            entitlements = json.loads(row["entitlements_json"])
        except json.JSONDecodeError as error:
            raise ValueError(f"tc0204_plan_catalog.csv:{line}: invalid JSON") from error
        if not isinstance(entitlements, dict) or not entitlements:
            raise ValueError(f"tc0204_plan_catalog.csv:{line}: entitlements must be a non-empty object")
        for key, value in entitlements.items():
            if not re.fullmatch(r"[a-z][a-z0-9_.-]{1,63}", key) or type(value) is not int or value < 0:
                raise ValueError(f"tc0204_plan_catalog.csv:{line}: invalid entitlement {key}")
        versions.add((row["plan_code"], row["version"]))
    seeded = set()
    for line, row in enumerate(subs, 2):
        group = row["tenant_group_key"].strip()
        if group not in groups or (row["plan_code"], row["plan_version"]) not in versions:
            raise ValueError(f"tc0205_subscription_seed.csv:{line}: unknown Tenant or plan version")
        if group in seeded or not row["owner_decision_ref"].strip():
            raise ValueError(f"tc0205_subscription_seed.csv:{line}: duplicate seed or missing owner decision")
        start = datetime.fromisoformat(row["period_start"].replace("Z", "+00:00"))
        end = datetime.fromisoformat(row["period_end"].replace("Z", "+00:00"))
        if end <= start:
            raise ValueError(f"tc0205_subscription_seed.csv:{line}: invalid subscription period")
        seeded.add(group)
    if seeded != groups:
        raise ValueError(f"TC-0205 coverage mismatch; missing={sorted(groups-seeded)}, extra={sorted(seeded-groups)}")
    return {"tenant_workspace_mappings": len(groups), "users": len(user_ids), "memberships": approved_memberships, "plan_versions": len(versions), "subscriptions": len(seeded)}

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: tc0201_0205_validate.py <reviewed-csv-directory>")
    try:
        print(json.dumps({"status": "PASS", **validate(Path(sys.argv[1]))}, sort_keys=True))
    except (OSError, ValueError) as error:
        print(f"BLOCKED: {error}", file=sys.stderr)
        raise SystemExit(2)
