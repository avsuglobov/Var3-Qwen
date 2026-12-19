#!/usr/bin/env python3
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from ofq1_trust_contracts import TrustedEd25519Key, TrustUnavailable
from ofq1_audit_provider_recovery import (AuditAppendRequest, SignedAuditLookupReceipt,
 audit_append_request_digest, audit_lookup_signing_bytes, verify_audit_lookup_receipt,
 classify_audit_append_recovery)

class Registry:
    def __init__(self, record): self.record = record
    def get_key(self, key_id): return self.record

class AuditProviderRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026,12,19,8,0,tzinfo=timezone.utc)
        self.private = Ed25519PrivateKey.generate()
        public = self.private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        self.registry = Registry(TrustedEd25519Key("lookup-key","external-audit-lookup",
          public,"audit-provider","2026-12-18T00:00:00Z","2026-12-20T00:00:00Z",
          False,"registry-rev-1",True,True))
        self.request = AuditAppendRequest("idem-123","EXECUTION_INTENT","attempt-123",
          "db-stage-01","sha256:"+"a"*64,"2026-12-19T07:59:30Z")
        unsigned = SignedAuditLookupReceipt("lookup-1","idem-123",
          audit_append_request_digest(self.request),"db-stage-01","ABSENT",
          "2026-12-19T07:59:50Z","2026-12-19T08:00:00Z","linearizable-index-91",
          True,True,True,None,None,"lookup-key",b"placeholder")
        self.receipt = replace(unsigned, signature=self.private.sign(audit_lookup_signing_bytes(unsigned)))
    def verify(self, receipt=None, request=None, expected_lookup_id="lookup-1"):
        return verify_audit_lookup_receipt(receipt or self.receipt, request or self.request,
          expected_lookup_id=expected_lookup_id,max_age_seconds=120,expected_signer_identity="audit-provider",key_registry=self.registry,now=self.now,expected_lookup_id="lookup-1",max_age_seconds=120)
    def test_signed_authoritative_absence_allows_only_same_key_retry(self):
        self.assertEqual(self.verify(),"ABSENT")
        self.assertEqual(classify_audit_append_recovery(self.receipt,self.request,
          expected_signer_identity="audit-provider",key_registry=self.registry,now=self.now,expected_lookup_id="lookup-1",max_age_seconds=120),
          "RETRY_SAME_KEY_AND_IMMUTABLE_REQUEST")
    def test_unknown_and_found_fail_closed(self):
        for status, extra in (("UNKNOWN",{}),("FOUND",{"event_id":"event-1","event_digest":"sha256:"+"b"*64})):
            unsigned=replace(self.receipt,status=status,**extra)
            signed=replace(unsigned,signature=self.private.sign(audit_lookup_signing_bytes(unsigned)))
            with self.assertRaises(TrustUnavailable):
                classify_audit_append_recovery(signed,self.request,expected_signer_identity="audit-provider",
                  key_registry=self.registry,now=self.now,expected_lookup_id="lookup-1",max_age_seconds=120)
    def test_signature_and_signed_fields_cannot_be_tampered(self):
        for bad in (replace(self.receipt,signature=b"bad"),
          replace(self.receipt,consistency_position="forged"),
          replace(self.receipt,target_identity="db-prod-01")):
            with self.assertRaises(TrustUnavailable): self.verify(bad)
    def test_authority_linearizability_and_pending_write_are_required(self):
        for field in ("authoritative","linearizable","no_pending_write"):
            with self.subTest(field=field), self.assertRaises(TrustUnavailable):
                self.verify(replace(self.receipt,**{field:False}))
    def test_exact_request_and_coverage_are_required(self):
        with self.assertRaises(TrustUnavailable):
            self.verify(request=replace(self.request,payload_digest="sha256:"+"c"*64))
        for bad in (replace(self.receipt,idempotency_key="other"),
          replace(self.receipt,covers_through="2026-12-19T07:59:00Z"),
          replace(self.receipt,request_digest="sha256:"+"f"*64)):
            with self.assertRaises(TrustUnavailable): self.verify(bad)
    def test_lookup_challenge_freshness_and_coverage_are_enforced(self):
        with self.assertRaises(TrustUnavailable):
            self.verify(self.receipt, expected_lookup_id="foreign-lookup")
        stale = replace(self.receipt, observed_at="2026-12-19T07:00:00Z",
                        covers_through="2026-12-19T07:00:00Z")
        stale = replace(stale, signature=self.private.sign(audit_lookup_signing_bytes(stale)))
        with self.assertRaises(TrustUnavailable):
            verify_audit_lookup_receipt(stale, self.request, expected_lookup_id="lookup-1",
                max_age_seconds=120, expected_signer_identity="audit-provider",
                key_registry=self.registry, now=self.now)
        reversed_window = replace(self.receipt, covers_through="2026-12-19T08:00:01Z")
        reversed_window = replace(reversed_window, signature=self.private.sign(audit_lookup_signing_bytes(reversed_window)))
        with self.assertRaises(TrustUnavailable):
            self.verify(reversed_window)

    def test_future_observation_and_wrong_signer_are_rejected(self):
        future=replace(self.receipt,observed_at="2026-12-19T08:01:00Z")
        future=replace(future,signature=self.private.sign(audit_lookup_signing_bytes(future)))
        with self.assertRaises(TrustUnavailable): self.verify(future)
        with self.assertRaises(TrustUnavailable):
            verify_audit_lookup_receipt(self.receipt,self.request,expected_signer_identity="attacker",
              key_registry=self.registry,now=self.now)

if __name__ == "__main__": unittest.main(verbosity=2)
