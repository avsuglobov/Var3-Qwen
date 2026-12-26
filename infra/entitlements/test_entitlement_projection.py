"""Disposable PostgreSQL 16/17 acceptance for commercial outbox -> TC projection."""
from __future__ import annotations

import hashlib
import hmac
import os
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from psycopg.conninfo import make_conninfo
from psycopg.types.json import Jsonb

from relay import process_batch

ROOT = Path(__file__).resolve().parent
ADMIN_URL = os.environ.get("ENTITLEMENT_TEST_ADMIN_URL")
SOURCE_KEY_ID = "synthetic-commercial-key-v1"
EMERGENCY_KEY_ID = "synthetic-emergency-key-v1"
SOURCE_KEY = bytes.fromhex("11" * 32)
EMERGENCY_KEY = bytes.fromhex("22" * 32)
DIGEST = hashlib.sha256(b"synthetic-plan-snapshot-v1").hexdigest()


def utc_text(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f+00")


def signature(key: bytes, material: str) -> str:
    return hmac.new(key, material.encode("utf-8"), hashlib.sha256).hexdigest()


class EntitlementProjectionAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not ADMIN_URL:
            raise RuntimeError("ENTITLEMENT_TEST_ADMIN_URL is required; disposable PG is mandatory")
        cls.admin = psycopg.connect(ADMIN_URL, autocommit=True)
        cls.source_db = f"w4_source_{uuid.uuid4().hex[:12]}"
        cls.tc_db = f"w4_tc_{uuid.uuid4().hex[:12]}"
        cls.admin.execute(f'CREATE DATABASE "{cls.source_db}"')
        cls.admin.execute(f'CREATE DATABASE "{cls.tc_db}"')
        cls.source_url = make_conninfo(ADMIN_URL, dbname=cls.source_db)
        cls.tc_url = make_conninfo(ADMIN_URL, dbname=cls.tc_db)
        with psycopg.connect(cls.source_url) as conn:
            conn.execute((ROOT / "001_commercial_outbox.sql").read_text())
            conn.execute(
                "INSERT INTO commercial.signing_keys(key_id,secret) VALUES (%s,%s)",
                (SOURCE_KEY_ID, SOURCE_KEY),
            )
        with psycopg.connect(cls.tc_url) as conn:
            conn.execute((ROOT / "002_tc_entitlement_projection.sql").read_text())
            conn.execute(
                "INSERT INTO app.entitlement_source_keys(key_id,secret) VALUES (%s,%s)",
                (SOURCE_KEY_ID, SOURCE_KEY),
            )
            conn.execute(
                "INSERT INTO app.entitlement_emergency_keys(key_id,secret) VALUES (%s,%s)",
                (EMERGENCY_KEY_ID, EMERGENCY_KEY),
            )

    @classmethod
    def tearDownClass(cls) -> None:
        if not ADMIN_URL:
            return
        cls.admin.execute(f'DROP DATABASE IF EXISTS "{cls.tc_db}" WITH (FORCE)')
        cls.admin.execute(f'DROP DATABASE IF EXISTS "{cls.source_db}" WITH (FORCE)')
        for role in (
            "aiws_entitlement_relay", "aiws_entitlement_owner",
            "saas_outbox_relay", "saas_commercial_runtime", "saas_commercial_owner",
        ):
            cls.admin.execute(f'DROP ROLE IF EXISTS "{role}"')
        cls.admin.close()

    def setUp(self) -> None:
        self.source = psycopg.connect(self.source_url)
        self.tc = psycopg.connect(self.tc_url)
        self.source_tenant = uuid.uuid4()
        self.tc_tenant = uuid.uuid4()
        self.subscription = uuid.uuid4()
        self.plan_version_id = uuid.uuid4()
        self.source.execute("INSERT INTO commercial.tenants(tenant_id) VALUES (%s)", (self.source_tenant,))
        self.tc.execute("INSERT INTO app.tenants(id) VALUES (%s)", (self.tc_tenant,))
        self.tc.execute(
            """INSERT INTO app.entitlement_tenant_mappings
               (source_tenant_id,tc_tenant_id,mapping_version,status,evidence_digest)
               VALUES (%s,%s,1,'active',%s)""",
            (self.source_tenant,self.tc_tenant,DIGEST),
        )
        self.source.execute(
            """INSERT INTO commercial.subscriptions
               (subscription_id,source_tenant_id,plan_version_id,plan_version_number,
                period_start,period_end,status,approval_evidence_digest)
               VALUES (%s,%s,%s,1,now()-interval '1 minute',now()+interval '30 days',
                'pending',%s)""",
            (self.subscription,self.source_tenant,self.plan_version_id,DIGEST),
        )
        self.source.commit()
        self.tc.commit()

    def tearDown(self) -> None:
        self.source.close()
        self.tc.close()

    def payload(self) -> dict:
        # Read through a separate connection: a SELECT on self.source would leave
        # an outer transaction open, turning activate()'s transaction into a savepoint.
        with psycopg.connect(self.source_url) as conn:
            row = conn.execute(
                """SELECT plan_version_id::text,plan_version_number,period_start::text,
                   period_end::text,approval_evidence_digest
                   FROM commercial.subscriptions WHERE subscription_id=%s""",
                (self.subscription,),
            ).fetchone()
        return {
            "planVersionId": row[0],
            "planVersionNumber": row[1],
            "periodStart": row[2],
            "periodEnd": row[3],
            "approvalEvidenceDigest": row[4],
            "operationAllowlist": ["ai.chat.complete.v1"],
            "modelAllowlist": ["synthetic-model-v1"],
            "limits": {"ai.period_tokens": 50000, "ai.operation_tokens": 10000},
            "planSnapshotDigest": DIGEST,
        }

    def activate(self) -> tuple:
        payload = Jsonb(self.payload())
        with self.source.transaction():
            self.source.execute("SET LOCAL ROLE saas_commercial_runtime")
            row = self.source.execute(
                """SELECT * FROM commercial.transition_subscription(
                  %s,'commercial.subscription.activated.v1',%s,%s
                )""",
                (self.subscription, payload, SOURCE_KEY_ID),
            ).fetchone()
        return row

    def event_row(self, event_id):
        with psycopg.connect(self.source_url) as conn:
            return conn.execute(
                """SELECT event_id,event_type,schema_version,source_tenant_id,aggregate_id,
                   aggregate_sequence,active_generation,source_transaction_id,occurred_at::text,
                   payload::text,payload_sha256,signing_key_id,encode(signature,'hex')
                   FROM commercial.outbox_events WHERE event_id=%s""",
                (event_id,),
            ).fetchone()

    def apply_event(self, row):
        with self.tc.transaction():
            return self.tc.execute(
                """SELECT * FROM app.fn_apply_entitlement_event(
                  %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
                )""",
                (row[3],row[0],row[1],row[2],row[4],row[5],row[6],row[7],
                 row[8],row[9],row[10],row[11],row[12]),
            ).fetchone()

    def test_source_transition_rollback_leaves_no_state_audit_or_event(self):
        payload = Jsonb(self.payload())
        with self.assertRaises(RuntimeError):
            with self.source.transaction():
                self.source.execute("SET LOCAL ROLE saas_commercial_runtime")
                self.source.execute(
                    """SELECT * FROM commercial.transition_subscription(
                      %s,'commercial.subscription.activated.v1',%s,%s
                    )""",
                    (self.subscription,payload,SOURCE_KEY_ID),
                )
                raise RuntimeError("synthetic rollback")
        with psycopg.connect(self.source_url) as admin:
            state = admin.execute(
                """SELECT s.status,s.aggregate_sequence,
                   (SELECT count(*) FROM commercial.audit_events a WHERE a.source_tenant_id=s.source_tenant_id),
                   (SELECT count(*) FROM commercial.outbox_events e WHERE e.source_tenant_id=s.source_tenant_id),
                   (SELECT count(*) FROM commercial.outbox_delivery d JOIN commercial.outbox_events e USING(event_id)
                     WHERE e.source_tenant_id=s.source_tenant_id)
                   FROM commercial.subscriptions s WHERE subscription_id=%s""",
                (self.subscription,),
            ).fetchone()
        self.assertEqual(state, ("pending",0,0,0,0))

    def test_tc_rejects_same_sequence_and_event_id_digest_conflicts(self):
        event_id, _, _ = self.activate()
        row = list(self.event_row(event_id))
        first = self.apply_event(tuple(row))
        self.assertEqual(first[0], "applied")

        conflict = row.copy()
        conflict[0] = uuid.uuid4()
        material = "|".join((str(conflict[0]),conflict[1],str(conflict[2]),str(conflict[3]),
            "tenant_subscription",str(conflict[4]),str(conflict[5]),str(conflict[6]),
            str(conflict[7]),conflict[8],conflict[10],conflict[9]))
        conflict[12] = signature(SOURCE_KEY,material)
        result = self.apply_event(tuple(conflict))
        self.assertEqual(result[0], "quarantined")

        changed = row.copy()
        changed_payload = changed[9].replace("synthetic-model-v1","synthetic-model-tampered")
        changed[9] = changed_payload
        changed[10] = hashlib.sha256(changed_payload.encode("utf-8")).hexdigest()
        material = "|".join((str(changed[0]),changed[1],str(changed[2]),str(changed[3]),
            "tenant_subscription",str(changed[4]),str(changed[5]),str(changed[6]),
            str(changed[7]),changed[8],changed[10],changed[9]))
        changed[12] = signature(SOURCE_KEY,material)
        result = self.apply_event(tuple(changed))
        self.assertEqual(result[0], "quarantined")

    def test_source_transition_is_atomic_signed_and_immutable(self):
        event_id, sequence, generation = self.activate()
        with psycopg.connect(self.source_url) as conn:
            state = conn.execute(
                """SELECT s.status,s.aggregate_sequence,h.active_generation,
                   (SELECT count(*) FROM commercial.audit_events a WHERE a.source_tenant_id=s.source_tenant_id),
                   (SELECT count(*) FROM commercial.outbox_events e WHERE e.source_tenant_id=s.source_tenant_id),
                   (SELECT count(*) FROM commercial.outbox_delivery d JOIN commercial.outbox_events e USING(event_id)
                     WHERE e.source_tenant_id=s.source_tenant_id)
                   FROM commercial.subscriptions s LEFT JOIN commercial.subscription_heads h
                   USING(source_tenant_id) WHERE s.subscription_id=%s""",
                (self.subscription,),
            ).fetchone()
            self.assertEqual(state, ("active", 1, 1, 1, 1, 1))
            with self.assertRaises(psycopg.Error):
                with conn.transaction():
                    conn.execute("UPDATE commercial.outbox_events SET event_type='tampered' WHERE event_id=%s", (event_id,))
        row = self.event_row(event_id)
        self.assertEqual(row[5:7], (sequence, generation))
        self.assertEqual(len(row[12]), 64)

    def test_tc_apply_replay_freshness_and_execute_only_role(self):
        event_id, sequence, generation = self.activate()
        row = self.event_row(event_id)
        self.tc.execute("SET ROLE aiws_entitlement_relay")
        self.tc.commit()
        first = self.apply_event(row)
        self.assertEqual(first[0], "applied")
        replay = self.apply_event(row)
        self.assertEqual(replay, ("replay", first[1]))

        with self.assertRaises(psycopg.Error):
            with self.tc.transaction():
                self.tc.execute("SELECT * FROM app.ai_entitlement_projection")
        with self.assertRaises(psycopg.Error):
            with self.tc.transaction():
                self.tc.execute("UPDATE app.ai_entitlement_projection SET subscription_status='active'")

        with self.source.transaction():
            self.source.execute("SET LOCAL ROLE saas_commercial_runtime")
            heartbeat = self.source.execute(
                "SELECT * FROM commercial.issue_freshness_confirmation(%s,%s)",
                (self.source_tenant,self.subscription),
            ).fetchone()
        ok = self.tc.execute(
            """SELECT app.fn_confirm_entitlement_freshness(%s,%s,%s,%s,%s,%s,%s,%s)""",
            heartbeat,
        ).fetchone()[0]
        self.assertTrue(ok)
        replayed_heartbeat = self.tc.execute(
            """SELECT app.fn_confirm_entitlement_freshness(%s,%s,%s,%s,%s,%s,%s,%s)""",
            heartbeat,
        ).fetchone()[0]
        self.assertFalse(replayed_heartbeat)
        # The heartbeat call runs in psycopg's implicit transaction. Commit it
        # before checking the projection through an independent admin connection.
        self.tc.commit()
        with psycopg.connect(self.tc_url) as admin:
            projection = admin.execute(
                """SELECT subscription_status,source_aggregate_sequence,
                   freshness_deadline <= freshness_confirmed_at+interval '60 seconds'
                   FROM app.ai_entitlement_projection WHERE tenant_id=%s""",
                (self.tc_tenant,),
            ).fetchone()
        self.assertEqual(projection, ("active", 1, True))
        with psycopg.connect(self.tc_url) as admin:
            evidence = admin.execute(
                """SELECT
                     (SELECT count(*) FROM app.ai_entitlement_audit_events WHERE tenant_id=%s),
                     (SELECT count(*) FROM app.ai_entitlement_outbox_events WHERE tenant_id=%s)""",
                (self.tc_tenant,self.tc_tenant),
            ).fetchone()
        self.assertEqual(evidence,(1,1))

    def test_gap_and_invalid_signature_fail_closed(self):
        event_id, sequence, generation = self.activate()
        row = list(self.event_row(event_id))
        bad = row.copy()
        bad[12] = "00" * 32
        with self.assertRaises(psycopg.Error):
            with self.tc.transaction():
                self.apply_event(tuple(bad))
        # A correctly signed event with a non-contiguous sequence is quarantined.
        gap = row.copy()
        gap[5] = 2
        # Signature covers sequence, so recompute with the original signed payload.
        material = "|".join((str(gap[0]),gap[1],str(gap[2]),str(gap[3]),
            "tenant_subscription",str(gap[4]),str(gap[5]),str(gap[6]),
            str(gap[7]),gap[8],gap[10],gap[9]))
        gap[12] = signature(SOURCE_KEY, material)
        # Recompute digest is unchanged because payload text is unchanged.
        result = self.apply_event(tuple(gap))
        self.assertEqual(result[0], "quarantined")
        count = self.tc.execute(
            "SELECT count(*) FROM app.ai_entitlement_quarantine WHERE tenant_id=%s",
            (self.tc_tenant,),
        ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_relay_at_least_once_ack_after_tc_commit(self):
        event_id, _, _ = self.activate()
        self.source.execute("SET ROLE saas_outbox_relay")
        self.source.commit()
        self.tc.execute("SET ROLE aiws_entitlement_relay")
        self.tc.commit()
        with self.assertRaises(psycopg.Error):
            with self.source.transaction():
                self.source.execute("SELECT secret FROM commercial.signing_keys")
        # Simulate crash after durable TC apply but before source acknowledgement.
        with self.source.transaction():
            claimed_rows = self.source.execute(
                "SELECT * FROM commercial.claim_entitlement_events('synthetic-worker',100,5)"
            ).fetchall()
        claimed = next((candidate for candidate in claimed_rows if candidate[0] == event_id), None)
        self.assertIsNotNone(claimed, "relay claim must include the newly committed target event")
        event_row = (
            claimed[0], claimed[1], claimed[2], claimed[3], claimed[4], claimed[5],
            claimed[6], claimed[7], claimed[8], claimed[9], claimed[10], claimed[11], claimed[12],
        )
        applied = self.apply_event(event_row)
        self.assertEqual(applied[0], "applied")
        time.sleep(5.2)
        results = process_batch(self.source, self.tc, "synthetic-worker-retry", 100)
        self.assertTrue(any(result.status == "replay" for result in results))
        with psycopg.connect(self.source_url) as conn:
            status = conn.execute(
                "SELECT status,tc_receipt_id IS NOT NULL FROM commercial.outbox_delivery WHERE event_id=%s",
                (event_id,),
            ).fetchone()
        self.assertEqual(status, ("delivered", True))

    def test_emergency_channel_is_signed_monotonic_and_deny_only(self):
        event_id, _, generation = self.activate()
        now_text = utc_text(datetime.now(timezone.utc))
        deny_id = uuid.uuid4()
        material = "|".join(("emergency-deny",str(self.source_tenant),str(self.subscription),
            str(generation),str(deny_id),"7",now_text,"owner_revoked"))
        applied = self.tc.execute(
            """SELECT app.fn_apply_emergency_deny(%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (self.source_tenant,self.subscription,generation,deny_id,7,now_text,
             "owner_revoked",EMERGENCY_KEY_ID,signature(EMERGENCY_KEY,material)),
        ).fetchone()[0]
        self.assertTrue(applied)
        evidence = self.tc.execute(
            """SELECT count(*) FROM app.ai_entitlement_audit_events
               WHERE action='emergency_deny'"""
        ).fetchone()[0]
        self.assertEqual(evidence,1)
        stale_id = uuid.uuid4()
        stale_material = "|".join(("emergency-deny",str(self.source_tenant),str(self.subscription),
            str(generation),str(stale_id),"6",now_text,"stale"))
        stale = self.tc.execute(
            """SELECT app.fn_apply_emergency_deny(%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (self.source_tenant,self.subscription,generation,stale_id,6,now_text,
             "stale",EMERGENCY_KEY_ID,signature(EMERGENCY_KEY,stale_material)),
        ).fetchone()[0]
        self.assertFalse(stale)
        self.tc.execute("SET ROLE aiws_entitlement_relay")
        self.tc.commit()
        clear_function_exists = self.tc.execute(
            """SELECT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
               WHERE n.nspname='app' AND p.proname IN('fn_clear_emergency_deny','fn_grant_entitlement'))"""
        ).fetchone()[0]
        self.assertFalse(clear_function_exists, "deny-only API must not expose clear/grant functions")


if __name__ == "__main__":
    unittest.main(verbosity=2)
