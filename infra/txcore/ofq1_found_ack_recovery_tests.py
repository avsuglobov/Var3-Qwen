#!/usr/bin/env python3
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from ofq1_trust_contracts import (SequencedAuditAcknowledgement, TrustedEd25519Key,
 TrustUnavailable, audit_ack_event_digest, audit_ack_signing_bytes)
from ofq1_audit_provider_recovery import (AuditAppendRequest, SignedAuditLookupReceipt,
 audit_append_request_digest, audit_lookup_signing_bytes)
from ofq1_audit_cursor import SignedAuditCursor, cursor_signing_bytes
from ofq1_found_ack_recovery import verify_found_audit_ack, verify_found_ack_against_cursor

class Registry:
    def __init__(self, record): self.record=record
    def get_key(self,key_id): return self.record

class FoundAckRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,19,8,0,tzinfo=timezone.utc)
        self.lookup_private=Ed25519PrivateKey.generate()
        self.ack_private=Ed25519PrivateKey.generate()
        self.cursor_private=Ed25519PrivateKey.generate()
        def public(k): return k.public_key().public_bytes(Encoding.Raw,PublicFormat.Raw)
        self.lookup_registry=Registry(TrustedEd25519Key("lookup-key","external-audit-lookup",
          public(self.lookup_private),"audit-provider","2026-12-18T00:00:00Z","2026-12-20T00:00:00Z",False,"lr1",True,True))
        self.ack_registry=Registry(TrustedEd25519Key("ack-key","external-audit-ack",
          public(self.ack_private),"audit-provider","2026-12-18T00:00:00Z","2026-12-20T00:00:00Z",False,"ar1",True,True))
        self.cursor_registry=Registry(TrustedEd25519Key("cursor-key","external-audit-cursor",
          public(self.cursor_private),"cursor-service","2026-12-18T00:00:00Z","2026-12-20T00:00:00Z",False,"cr1",True,True))
        self.request=AuditAppendRequest("idem-5","EXECUTION_INTENT","attempt-5","db-stage-01",
          "sha256:"+"a"*64,"2026-12-19T07:59:30Z")
        ack0=SequencedAuditAcknowledgement("event-5","idem-5","EXECUTION_INTENT","attempt-5",
          "db-stage-01","sha256:"+"a"*64,5,"sha256:"+"1"*64,"sha256:"+"0"*64,
          "ack-key",b"placeholder",True,True)
        ack0=replace(ack0,event_digest=audit_ack_event_digest(ack0))
        self.ack=replace(ack0,signature=self.ack_private.sign(audit_ack_signing_bytes(ack0)))
        lookup0=SignedAuditLookupReceipt("lookup-5","idem-5",audit_append_request_digest(self.request),
          "db-stage-01","FOUND","2026-12-19T08:00:00Z","2026-12-19T07:59:55Z",
          "linearizable-position-5",True,True,True,self.ack.event_id,self.ack.event_digest,"lookup-key",b"placeholder")
        self.lookup=replace(lookup0,signature=self.lookup_private.sign(audit_lookup_signing_bytes(lookup0)))
        cursor0=SignedAuditCursor("ofq1-main","db-stage-01",4,"sha256:"+"1"*64,7,
          "2026-12-19T07:59:00Z","2026-12-19T08:01:00Z","cursor-key",b"placeholder",True,True)
        self.cursor=replace(cursor0,signature=self.cursor_private.sign(cursor_signing_bytes(cursor0)))
    def verify(self,lookup=None,ack=None,request=None):
        return verify_found_audit_ack(lookup or self.lookup,ack or self.ack,request or self.request,
          expected_lookup_id="lookup-5",lookup_max_age_seconds=120,expected_lookup_signer="audit-provider",lookup_key_registry=self.lookup_registry,
          expected_ack_signer="audit-provider",ack_key_registry=self.ack_registry,
          expected_sequence=5,expected_previous_event_digest="sha256:"+"1"*64,now=self.now)
    def test_exact_original_ack_is_verified(self):
        self.assertEqual(self.verify(),self.ack)
    def test_lookup_must_be_found_and_match_ack_identity_and_digest(self):
        bad_absent=replace(self.lookup,status="ABSENT",event_id=None,event_digest=None)
        bad_absent=replace(bad_absent,signature=self.lookup_private.sign(audit_lookup_signing_bytes(bad_absent)))
        for bad in (bad_absent,replace(self.lookup,event_id="other"),replace(self.lookup,event_digest="sha256:"+"b"*64)):
            with self.assertRaises(TrustUnavailable): self.verify(lookup=bad)
    def test_ack_signature_covers_durable_and_authenticated_assertions(self):
        for changed in (replace(self.ack, durable=False),
                        replace(self.ack, authenticated=False)):
            self.assertNotEqual(audit_ack_signing_bytes(changed), audit_ack_signing_bytes(self.ack))
            forged = replace(changed, signature=self.ack_private.sign(audit_ack_signing_bytes(self.ack)))
            with self.assertRaises(TrustUnavailable):
                self.verify(ack=forged)

    def test_ack_signature_and_request_binding_are_verified(self):
        with self.assertRaises(TrustUnavailable): self.verify(ack=replace(self.ack,signature=b"bad"))
        with self.assertRaises(TrustUnavailable): self.verify(request=replace(self.request,payload_digest="sha256:"+"c"*64))
        with self.assertRaises(TrustUnavailable): self.verify(ack=replace(self.ack,event_id="forged"))
    def test_ack_must_extend_expected_sequence_and_predecessor(self):
        with self.assertRaises(TrustUnavailable): self.verify(ack=replace(self.ack,sequence=6))
        with self.assertRaises(TrustUnavailable): self.verify(ack=replace(self.ack,previous_event_digest="sha256:"+"2"*64))
    def test_cursor_binding_requires_fresh_signed_predecessor(self):
        args=dict(expected_lookup_id="lookup-5",lookup_max_age_seconds=120,expected_lookup_signer="audit-provider",lookup_key_registry=self.lookup_registry,
          expected_cursor_signer="cursor-service",cursor_key_registry=self.cursor_registry,
          expected_ack_signer="audit-provider",ack_key_registry=self.ack_registry,stream_id="ofq1-main",now=self.now)
        self.assertEqual(verify_found_ack_against_cursor(self.lookup,self.ack,self.request,self.cursor,**args),
          (5,"sha256:"+"1"*64))
        with self.assertRaises(TrustUnavailable):
            verify_found_ack_against_cursor(self.lookup,self.ack,self.request,
              replace(self.cursor,signature=b"bad"),**args)

if __name__=="__main__": unittest.main(verbosity=2)
