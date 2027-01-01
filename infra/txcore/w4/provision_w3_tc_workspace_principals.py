#!/usr/bin/env python3
"""Provision owner-approved W-3→TC Workspace maps and scoped inbound principals.

The input manifest contains identifiers and approval references only. It must
never contain TAC signing secrets, DSNs, customer payloads, or credentials.
TXCORE_WORKER_ADMIN_DSN is read only from the approved environment.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path


UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
KEY_RE = {
    "worker": re.compile(r"^tac-20[0-9]{4}-(dev|test|staging|production)-2[0-9]{3}$"),
    "webhook": re.compile(r"^tac-20[0-9]{4}-(dev|test|staging|production)-3[0-9]{3}$"),
}


def require_uuid(value: object, label: str) -> str:
    if not isinstance(value, str) or not UUID_RE.fullmatch(value):
        raise ValueError(f"{label} must be a canonical UUID")
    return str(uuid.UUID(value))


def require_text(value: object, label: str, limit: int = 500) -> str:
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError(f"{label} is required and must be at most {limit} characters")
    return value.strip()


def require_time(value: object, label: str) -> datetime:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be an ISO-8601 timestamp")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError(f"{label} must include a timezone")
    return parsed.astimezone(timezone.utc)


def load_manifest(path: Path) -> tuple[list[dict], list[dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("contract_id") != "aiws.w3-tc-worker-provisioning" or data.get("contract_version") != "1.0.0":
        raise ValueError("unsupported W-3/TC provisioning manifest contract")
    mappings = data.get("mappings")
    principals = data.get("principals")
    users = data.get("users", [])
    if not isinstance(mappings, list) or not mappings or not isinstance(principals, list) or not principals or not isinstance(users, list):
        raise ValueError("manifest must contain non-empty mappings/principals arrays and an optional users array")

    mapping_keys: set[tuple[str, str]] = set()
    target_workspaces: set[str] = set()
    source_tenants: dict[str, str] = {}
    target_tenants: dict[str, str] = {}
    for i, row in enumerate(mappings, 1):
        if not isinstance(row, dict):
            raise ValueError(f"mappings[{i}] must be an object")
        row["source_tenant_id"] = require_uuid(row.get("source_tenant_id"), f"mappings[{i}].source_tenant_id")
        row["target_tenant_id"] = require_uuid(row.get("target_tenant_id"), f"mappings[{i}].target_tenant_id")
        row["target_workspace_id"] = require_uuid(row.get("target_workspace_id"), f"mappings[{i}].target_workspace_id")
        row["source_workspace_id"] = require_text(row.get("source_workspace_id"), f"mappings[{i}].source_workspace_id", 64)
        if not re.fullmatch(r"[A-Za-z0-9-]{1,64}", row["source_workspace_id"]):
            raise ValueError(f"mappings[{i}].source_workspace_id is outside the W-3 worker Workspace ID format")
        if row["source_workspace_id"].casefold() in {"default", "default-workspace"}:
            raise ValueError("default/system Workspace cannot be approved or provisioned")
        epoch = row.get("source_generation_epoch")
        if type(epoch) is not int or epoch < 1:
            raise ValueError(f"mappings[{i}].source_generation_epoch must be a positive integer")
        for field in ("evidence_ref", "approved_by", "approval_ref"):
            row[field] = require_text(row.get(field), f"mappings[{i}].{field}")
        key = (row["source_tenant_id"], row["source_workspace_id"])
        if key in mapping_keys or row["target_workspace_id"] in target_workspaces:
            raise ValueError("duplicate source mapping or target Workspace in manifest")
        mapping_keys.add(key)
        target_workspaces.add(row["target_workspace_id"])
        prior_target = source_tenants.setdefault(row["source_tenant_id"], row["target_tenant_id"])
        prior_source = target_tenants.setdefault(row["target_tenant_id"], row["source_tenant_id"])
        if prior_target != row["target_tenant_id"] or prior_source != row["source_tenant_id"]:
            raise ValueError("W-3 Tenant ↔ TC Tenant mapping must be one-to-one and consistent across Workspaces")

    user_sources: set[str] = set()
    user_targets: set[str] = set()
    for i, row in enumerate(users, 1):
        if not isinstance(row, dict):
            raise ValueError(f"users[{i}] must be an object")
        row["source_user_id"] = require_text(row.get("source_user_id"), f"users[{i}].source_user_id", 128)
        row["target_user_id"] = require_uuid(row.get("target_user_id"), f"users[{i}].target_user_id")
        for field in ("evidence_ref", "approved_by", "approval_ref"):
            row[field] = require_text(row.get(field), f"users[{i}].{field}")
        if row["source_user_id"] in user_sources or row["target_user_id"] in user_targets:
            raise ValueError("duplicate source or target User identity mapping")
        user_sources.add(row["source_user_id"])
        user_targets.add(row["target_user_id"])

    principal_ids: set[str] = set()
    key_ids: set[str] = set()
    for i, row in enumerate(principals, 1):
        if not isinstance(row, dict):
            raise ValueError(f"principals[{i}] must be an object")
        row["principal_id"] = require_uuid(row.get("principal_id"), f"principals[{i}].principal_id")
        row["source_tenant_id"] = require_uuid(row.get("source_tenant_id"), f"principals[{i}].source_tenant_id")
        row["source_workspace_id"] = require_text(row.get("source_workspace_id"), f"principals[{i}].source_workspace_id", 64)
        if not re.fullmatch(r"[A-Za-z0-9-]{1,64}", row["source_workspace_id"]):
            raise ValueError(f"principals[{i}].source_workspace_id is outside the W-3 worker Workspace ID format")
        row["target_tenant_id"] = require_uuid(row.get("target_tenant_id"), f"principals[{i}].target_tenant_id")
        row["target_workspace_id"] = require_uuid(row.get("target_workspace_id"), f"principals[{i}].target_workspace_id")
        if (row["source_tenant_id"], row["source_workspace_id"]) not in mapping_keys:
            raise ValueError(f"principals[{i}] has no approved Workspace mapping in this manifest")
        matching = next(m for m in mappings if m["source_tenant_id"] == row["source_tenant_id"] and m["source_workspace_id"] == row["source_workspace_id"])
        if (matching["target_tenant_id"], matching["target_workspace_id"]) != (row["target_tenant_id"], row["target_workspace_id"]):
            raise ValueError(f"principals[{i}] target scope does not match its approved source mapping")
        kind = row.get("principal_type")
        if kind not in KEY_RE:
            raise ValueError(f"principals[{i}].principal_type must be worker or webhook")
        row["tac_key_id"] = require_text(row.get("tac_key_id"), f"principals[{i}].tac_key_id", 128)
        if not KEY_RE[kind].fullmatch(row["tac_key_id"]):
            raise ValueError(f"principals[{i}].tac_key_id is outside the dedicated {kind} namespace")
        row["expires_at"] = require_time(row.get("expires_at"), f"principals[{i}].expires_at")
        for field in ("evidence_ref", "approved_by", "approval_ref"):
            row[field] = require_text(row.get(field), f"principals[{i}].{field}")
        if row["principal_id"] in principal_ids or row["tac_key_id"] in key_ids:
            raise ValueError("duplicate principal UUID or TAC key ID")
        principal_ids.add(row["principal_id"])
        key_ids.add(row["tac_key_id"])
    return mappings, principals


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--check-only", action="store_true", help="validate against the target database without writing")
    args = parser.parse_args()
    dsn = os.environ.get("TXCORE_WORKER_ADMIN_DSN")
    w3_dsn = os.environ.get("W3_CONTROL_PLANE_DSN")
    if not dsn:
        parser.error("TXCORE_WORKER_ADMIN_DSN must be supplied by the approved deployment environment")
    if not w3_dsn:
        parser.error("W3_CONTROL_PLANE_DSN must be supplied by the approved read-only control-plane environment")

    mappings, principals = load_manifest(args.manifest)
    try:
        import psycopg
    except ImportError as error:
        raise RuntimeError("psycopg is required to contact the approved W-3 and TC databases") from error
    with psycopg.connect(w3_dsn) as w3, psycopg.connect(dsn) as conn:
        w3.execute("SET TRANSACTION READ ONLY")
        session_user = conn.execute("SELECT session_user").fetchone()[0]
        if session_user != "postgres":
            raise RuntimeError("database session_user must be postgres; refusing to provision")
        for row in mappings:
            source = w3.execute(
                """SELECT tw.scope_generation_epoch
                     FROM saas_tenant_workspaces tw
                     JOIN saas_tenants t ON t.id=tw.tenant_id
                    WHERE tw.tenant_id=%s AND tw.workspace_id=%s
                      AND tw.mapping_state='approved'
                      AND tw.scope_generation_epoch=t.generation_epoch
                      AND t.status='active' AND t.lifecycle_state='active'""",
                (row["source_tenant_id"], row["source_workspace_id"]),
            ).fetchone()
            if not source or int(source[0]) != row["source_generation_epoch"]:
                raise RuntimeError("source W-3 Tenant/Workspace mapping is missing, inactive, unapproved, or at a different generation")
            target = conn.execute(
                """SELECT 1 FROM app.tenants t
                   JOIN app.tenant_control tc ON tc.tenant_id=t.id AND tc.status='active'
                   JOIN app.workspaces w ON w.tenant_id=t.id AND w.id=%s
                   JOIN app.workspace_control wc ON wc.workspace_id=w.id AND wc.tenant_id=t.id AND wc.status='active'
                   WHERE t.id=%s""",
                (row["target_workspace_id"], row["target_tenant_id"]),
            ).fetchone()
            if not target:
                raise RuntimeError("target TC Tenant/Workspace is missing or inactive")
            existing = conn.execute(
                """SELECT target_tenant_id, target_workspace_id, mapping_state
                     FROM app.w3_tc_workspace_mappings
                    WHERE source_tenant_id=%s AND source_workspace_id=%s""",
                (row["source_tenant_id"], row["source_workspace_id"]),
            ).fetchone()
            if existing and (str(existing[0]), str(existing[1]), existing[2]) != (
                row["target_tenant_id"], row["target_workspace_id"], "approved"
            ):
                raise RuntimeError("source Workspace already has a conflicting or non-approved mapping")
        for row in users:
            source = w3.execute(
                "SELECT 1 FROM saas_tenant_memberships WHERE user_id=%s AND status='active' LIMIT 1",
                (row["source_user_id"],),
            ).fetchone()
            if not source:
                raise RuntimeError("source W-3 User has no active Tenant membership")
            target = conn.execute(
                "SELECT 1 FROM app.users WHERE id=%s AND status='active'",
                (row["target_user_id"],),
            ).fetchone()
            if not target:
                raise RuntimeError("target TC user is missing or inactive")
            existing = conn.execute(
                "SELECT target_user_id, mapping_state FROM app.w3_tc_user_mappings WHERE source_user_id=%s",
                (row["source_user_id"],),
            ).fetchone()
            if existing and (str(existing[0]), existing[1]) != (row["target_user_id"], "approved"):
                raise RuntimeError("source User already has a conflicting or non-approved mapping")
        for row in principals:
            key = conn.execute(
                "SELECT 1 FROM app.actor_context_keys WHERE key_id=%s AND enabled AND retired_at IS NULL",
                (row["tac_key_id"],),
            ).fetchone()
            if not key:
                raise RuntimeError("dedicated TAC key metadata is not provisioned/enabled; secret provisioning is a separate step")
            if row["expires_at"] <= datetime.now(timezone.utc) or row["expires_at"] > datetime.now(timezone.utc) + timedelta(days=90):
                raise RuntimeError("principal expiry must be in the next 90 days")

        if args.check_only:
            conn.rollback()
            print(f"CHECK PASS: {len(mappings)} Workspace mappings; {len(users)} User mappings; {len(principals)} principal grants; no writes")
            return 0

        for row in mappings:
            existing = conn.execute(
                """SELECT mapping_id, target_tenant_id, target_workspace_id, mapping_state,
                          source_generation_epoch, evidence_ref, approved_by, approval_ref
                     FROM app.w3_tc_workspace_mappings
                    WHERE source_tenant_id=%s AND source_workspace_id=%s
                    FOR UPDATE""",
                (row["source_tenant_id"], row["source_workspace_id"]),
            ).fetchone()
            expected = (row["target_tenant_id"], row["target_workspace_id"], "approved",
                        row["source_generation_epoch"], row["evidence_ref"], row["approved_by"], row["approval_ref"])
            if existing:
                actual = (str(existing[1]), str(existing[2]), existing[3], existing[4], existing[5], existing[6], existing[7])
                if actual != expected:
                    raise RuntimeError("existing Workspace mapping differs from the approved manifest")
                continue
            mapping_id = conn.execute(
                """INSERT INTO app.w3_tc_workspace_mappings
                     (source_tenant_id, source_workspace_id, source_generation_epoch,
                      target_tenant_id, target_workspace_id, mapping_state, mapping_generation,
                      evidence_ref, approved_by, approval_ref, approved_at)
                   VALUES (%s,%s,%s,%s,%s,'approved',1,%s,%s,%s,now())
                   RETURNING mapping_id""",
                (row["source_tenant_id"], row["source_workspace_id"], row["source_generation_epoch"],
                 row["target_tenant_id"], row["target_workspace_id"], row["evidence_ref"],
                 row["approved_by"], row["approval_ref"]),
            ).fetchone()[0]
            conn.execute(
                """INSERT INTO app.audit_events
                     (tenant_id, workspace_id, actor_type, actor_id, action, entity_type, entity_id, payload)
                   VALUES (%s,%s,'system',NULL,'w3_tc_workspace_mapping.approved',
                           'w3_tc_workspace_mapping',%s,%s::jsonb)""",
                (row["target_tenant_id"], row["target_workspace_id"], mapping_id,
                 json.dumps({"source_tenant_id": row["source_tenant_id"],
                             "source_workspace_id": row["source_workspace_id"],
                             "source_generation_epoch": row["source_generation_epoch"],
                             "evidence_ref": row["evidence_ref"], "approved_by": row["approved_by"],
                             "approval_ref": row["approval_ref"]})),
            )
        for row in users:
            existing = conn.execute(
                """SELECT target_user_id, mapping_state, evidence_ref, approved_by, approval_ref
                     FROM app.w3_tc_user_mappings WHERE source_user_id=%s FOR UPDATE""",
                (row["source_user_id"],),
            ).fetchone()
            expected = (row["target_user_id"], "approved", row["evidence_ref"], row["approved_by"], row["approval_ref"])
            if existing:
                actual = (str(existing[0]), existing[1], existing[2], existing[3], existing[4])
                if actual != expected:
                    raise RuntimeError("existing User mapping differs from the approved manifest")
                continue
            mapping_id = conn.execute(
                """INSERT INTO app.w3_tc_user_mappings
                     (source_user_id, target_user_id, mapping_state, mapping_generation,
                      evidence_ref, approved_by, approval_ref, approved_at)
                   VALUES (%s,%s,'approved',1,%s,%s,%s,now()) RETURNING mapping_id""",
                (row["source_user_id"], row["target_user_id"], row["evidence_ref"],
                 row["approved_by"], row["approval_ref"]),
            ).fetchone()[0]
            conn.execute(
                """INSERT INTO app.w3_tc_identity_audit
                     (actor_type, actor_id, action, entity_type, entity_id, payload)
                   VALUES ('system',NULL,'w3_tc_user_mapping.approved',
                           'w3_tc_user_mapping',%s,%s::jsonb)""",
                (mapping_id, json.dumps({"source_user_id": row["source_user_id"],
                                          "target_user_id": row["target_user_id"],
                                          "evidence_ref": row["evidence_ref"],
                                          "approved_by": row["approved_by"],
                                          "approval_ref": row["approval_ref"]})),
            )
        for row in principals:
            conn.execute(
                """SELECT app.fn_worker_principal_create(
                     %s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (row["principal_id"], row["target_tenant_id"], row["target_workspace_id"],
                 row["principal_type"], row["tac_key_id"], row["expires_at"],
                 row["evidence_ref"], row["approved_by"], row["approval_ref"]),
            )
    print(f"PROVISIONED: {len(mappings)} Workspace mappings, {len(users)} User mappings and {len(principals)} scoped principals")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(2)
