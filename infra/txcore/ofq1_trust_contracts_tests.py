#!/usr/bin/env python3
"""Tests proving that absent OFQ-1 trust services fail closed."""
from __future__ import annotations

import unittest

from ofq1_trust_contracts import (
    AuditAcknowledgement,
    DenyApprovalVerifier,
    DenyExecutionHoldService,
    DenyExternalAuditChannel,
    DenyJournalContractVerifier,
    DenyTargetAttestationVerifier,
    TrustUnavailable,
    require_durable_ack,
    SequencedAuditAcknowledgement,
    audit_ack_event_digest,
    audit_ack_signing_bytes,
    verify_sequenced_audit_ack,
    audit_event_payload_digest,
    audit_event_idempotency_key,
    BackendSession,
    TargetAttestation,
    Approval,
    JournalEvidence,
    validate_backend_session,
    validate_target_attestation,
    validate_approval,
    validate_journal_evidence,
    backend_binding_digest,
    target_attestation_signing_bytes,
    approval_signing_bytes,
    TrustedEd25519Key,
    Ed25519TargetAttestationVerifier,
    Ed25519ApprovalVerifier,
    NonceReservationReceipt,
    require_nonce_reservation,
)


class DenyByDefaultTests(unittest.TestCase):
    def test_target_verification_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyTargetAttestationVerifier().verify(None, None)

    def test_approval_consumption_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyApprovalVerifier().consume_once(
                None, operation_id="op", operation_version="1",
                target_identity="target", checksum="sha256:abc",
                attempt_id="attempt-1", requester_identity="requester-1",
                executor_identity="executor-1", policy_version="policy-v1",
            )

    def test_external_audit_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyExternalAuditChannel().append_and_ack(
                idempotency_key="intent-001", event_type="EXECUTION_INTENT",
                correlation_id="corr", target_identity="target",
                payload_digest="sha256:abc",
            )

    def test_hold_service_fails_closed(self):
        service = DenyExecutionHoldService()
        with self.assertRaises(TrustUnavailable):
            service.acquire(target_identity="target", operation_id="op")
        with self.assertRaises(TrustUnavailable):
            service.retain(hold_id="hold", reason="unknown commit")

    def test_journal_contract_verification_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            DenyJournalContractVerifier().verify(
                target_identity="target", session=None
            )

    def audit_ack(self, **overrides):
        values = dict(
            event_id="evt-1", idempotency_key="intent-001",
            event_type="EXECUTION_INTENT", correlation_id="corr-001",
            target_identity="db-stage-01",
            payload_digest="sha256:" + "a" * 64,
            durable=True, authenticated=True,
        )
        values.update(overrides)
        return AuditAcknowledgement(**values)

    def audit_binding(self):
        return dict(
            idempotency_key="intent-001", correlation_id="corr-001",
            target_identity="db-stage-01",
            payload_digest="sha256:" + "a" * 64,
        )

    def test_audit_ack_must_be_authenticated_durable_and_request_bound(self):
        valid = self.audit_ack()
        self.assertEqual(
            require_durable_ack(valid, "EXECUTION_INTENT", **self.audit_binding()),
            "evt-1",
        )
        invalid = [
            self.audit_ack(durable=False),
            self.audit_ack(authenticated=False),
            self.audit_ack(event_id=""),
            self.audit_ack(event_type="EXECUTION_STARTED"),
            self.audit_ack(idempotency_key="different-key"),
            self.audit_ack(correlation_id="different-correlation"),
            self.audit_ack(target_identity="db-prod-01"),
            self.audit_ack(payload_digest="sha256:" + "b" * 64),
        ]
        for ack in invalid:
            with self.subTest(ack=ack), self.assertRaises(TrustUnavailable):
                require_durable_ack(
                    ack, "EXECUTION_INTENT", **self.audit_binding()
                )

    def test_malformed_ack_fields_fail_closed(self):
        malformed = self.audit_ack(event_id=None)
        with self.assertRaises(TrustUnavailable):
            require_durable_ack(
                malformed, "EXECUTION_INTENT", **self.audit_binding()
            )

    def test_ack_rejects_whitespace_and_non_boolean_flags(self):
        malformed = [
            self.audit_ack(event_id=" evt-1"),
            self.audit_ack(idempotency_key=" intent-001"),
            self.audit_ack(correlation_id=" corr-001"),
            self.audit_ack(target_identity=" db-stage-01"),
            self.audit_ack(payload_digest=" sha256:" + "a" * 64),
            self.audit_ack(durable=1),
            self.audit_ack(authenticated="yes"),
        ]
        for ack in malformed:
            with self.subTest(ack=ack), self.assertRaises(TrustUnavailable):
                require_durable_ack(
                    ack, "EXECUTION_INTENT", **self.audit_binding()
                )

    def test_expected_audit_binding_must_be_well_formed(self):
        with self.assertRaises(TrustUnavailable):
            require_durable_ack(
                self.audit_ack(), "EXECUTION_INTENT",
                **{**self.audit_binding(), "correlation_id": " corr-001"},
            )

    def test_audit_payload_digest_must_be_canonical_sha256(self):
        invalid_expected = [
            "sha256:abc",
            "SHA256:" + "a" * 64,
            "sha256:" + "A" * 64,
            "sha256:" + "a" * 63,
            "sha256:" + "a" * 65,
        ]
        for digest in invalid_expected:
            binding = {**self.audit_binding(), "payload_digest": digest}
            with self.subTest(digest=digest), self.assertRaises(TrustUnavailable):
                require_durable_ack(
                    self.audit_ack(payload_digest=digest),
                    "EXECUTION_INTENT", **binding,
                )

        for digest in invalid_expected:
            with self.subTest(ack_digest=digest), self.assertRaises(TrustUnavailable):
                require_durable_ack(
                    self.audit_ack(payload_digest=digest),
                    "EXECUTION_INTENT", **self.audit_binding(),
                )

    def test_audit_event_digest_is_canonical_and_binds_complete_envelope(self):
        payload_a = {"operation_id": "op-1", "result": {"index": "idx_a", "valid": True}}
        payload_reordered = {"result": {"valid": True, "index": "idx_a"}, "operation_id": "op-1"}
        digest = audit_event_payload_digest(
            event_type="EXECUTION_INTENT", correlation_id="corr-1",
            target_identity="db-stage-01", payload=payload_a,
        )
        self.assertEqual(digest, audit_event_payload_digest(
            event_type="EXECUTION_INTENT", correlation_id="corr-1",
            target_identity="db-stage-01", payload=payload_reordered,
        ))
        self.assertNotEqual(digest, audit_event_payload_digest(
            event_type="EXECUTION_STARTED", correlation_id="corr-1",
            target_identity="db-stage-01", payload=payload_a,
        ))
        self.assertNotEqual(digest, audit_event_payload_digest(
            event_type="EXECUTION_INTENT", correlation_id="corr-2",
            target_identity="db-stage-01", payload=payload_a,
        ))
        self.assertNotEqual(digest, audit_event_payload_digest(
            event_type="EXECUTION_INTENT", correlation_id="corr-1",
            target_identity="db-prod-01", payload=payload_a,
        ))
        self.assertNotEqual(digest, audit_event_payload_digest(
            event_type="EXECUTION_INTENT", correlation_id="corr-1",
            target_identity="db-stage-01",
            payload={"operation_id": "op-2", "result": {"index": "idx_a", "valid": True}},
        ))
        self.assertTrue(digest.startswith("sha256:"))
        self.assertEqual(len(digest), 71)

    def test_audit_digest_rejects_noncanonical_payload_values(self):
        for payload in (None, [], {"not_json": object()}, {"not_finite": float("nan")}):
            with self.subTest(payload=payload), self.assertRaises(TrustUnavailable):
                audit_event_payload_digest(
                    event_type="EXECUTION_INTENT", correlation_id="corr-1",
                    target_identity="db-stage-01", payload=payload,
                )

    def test_audit_payload_rejects_ambiguous_or_resource_exhausting_shapes(self):
        class DictSubclass(dict):
            pass

        too_deep = {}
        cursor = too_deep
        for _ in range(34):
            cursor["nested"] = {}
            cursor = cursor["nested"]

        too_many_items = {"items": list(range(10001))}
        invalid_payloads = [
            {1: "integer key"},
            {None: "null key"},
            {"tuple": (1, 2)},
            DictSubclass({"custom": "mapping"}),
            {"deep": too_deep},
            too_many_items,
            {"large": "x" * 65537},
        ]
        for payload in invalid_payloads:
            with self.subTest(payload_type=type(payload).__name__), self.assertRaises(TrustUnavailable):
                audit_event_payload_digest(
                    event_type="EXECUTION_INTENT", correlation_id="corr-1",
                    target_identity="db-stage-01", payload=payload,
                )

        # A structurally valid object can still exceed the final byte budget.
        with self.assertRaises(TrustUnavailable):
            audit_event_payload_digest(
                event_type="EXECUTION_INTENT", correlation_id="corr-1",
                target_identity="db-stage-01",
                payload={"chunks": ["x" * 60000 for _ in range(18)]},
            )

    def test_audit_idempotency_key_is_stable_and_event_specific(self):
        args = dict(
            operation_id="ofq1-corrective-index", operation_version="1",
            event_type="EXECUTION_INTENT", target_identity="db-stage-01",
            payload_digest="sha256:" + "a" * 64,
        )
        key = audit_event_idempotency_key(**args)
        self.assertEqual(key, audit_event_idempotency_key(**args))
        self.assertTrue(key.startswith("ofq1:audit:v1:"))
        self.assertEqual(len(key), len("ofq1:audit:v1:") + 64)
        self.assertNotEqual(key, audit_event_idempotency_key(
            **{**args, "event_type": "EXECUTION_STARTED"}
        ))
        self.assertNotEqual(key, audit_event_idempotency_key(
            **{**args, "target_identity": "db-prod-01"}
        ))
        self.assertNotEqual(key, audit_event_idempotency_key(
            **{**args, "payload_digest": "sha256:" + "b" * 64}
        ))

    def test_audit_idempotency_key_rejects_malformed_digest(self):
        with self.assertRaises(TrustUnavailable):
            audit_event_idempotency_key(
                operation_id="op", operation_version="1",
                event_type="EXECUTION_INTENT", target_identity="db-stage-01",
                payload_digest="sha256:invalid",
            )

    def test_unexpected_ack_object_fails_closed(self):
        with self.assertRaises(TrustUnavailable):
            require_durable_ack(
                None, "EXECUTION_INTENT", **self.audit_binding()
            )


class TrustEvidenceShapeValidationTests(unittest.TestCase):
    def setUp(self):
        self.session = BackendSession(
            database_name="aiws",
            session_user="ofq1_runner",
            current_user="ofq1_runner",
            backend_pid=42,
            backend_started_at="2026-12-19T02:00:00+00:00",
            server_started_at="2026-12-19T01:00:00Z",
        )
        self.attestation = TargetAttestation(
            attestation_id="att-1",
            target_identity="db-stage-01",
            backend_binding_digest="sha256:backend-binding",
            issued_at="2026-12-19T02:00:00Z",
            expires_at="2026-12-19T02:05:00+00:00",
            nonce="0123456789abcdef",
            signature=b"signature",
            key_id="target-key-1",
        )
        self.approval = Approval(
            approval_id="approval-1",
            operation_id="ofq1-corrective-index",
            operation_version="1",
            target_identity="db-stage-01",
            checksum="sha256:" + "a" * 64,
            expires_at="2026-12-19T02:05:00Z",
            nonce="fedcba9876543210",
            approver_identity="security-approver-1",
            signature=b"approval-signature",
            key_id="approval-key-1",
            attempt_id="attempt-1", requester_identity="requester-1",
            executor_identity="executor-1", policy_version="policy-v1",
        )
        self.journal = JournalEvidence(
            target_identity="db-stage-01",
            schema_fingerprint="sha256:schema",
            owner_identity="ofq1_owner",
            grants_fingerprint="sha256:grants",
            constraints_fingerprint="sha256:constraints",
            indexes_fingerprint="sha256:indexes",
        )

    def test_valid_evidence_shapes_are_accepted(self):
        self.assertIs(validate_backend_session(self.session), self.session)
        self.assertIs(validate_target_attestation(self.attestation), self.attestation)
        self.assertIs(validate_approval(self.approval), self.approval)
        self.assertIs(validate_journal_evidence(self.journal), self.journal)

    def test_backend_session_rejects_role_switch_and_malformed_pid(self):
        cases = [
            BackendSession("aiws", "runner", "owner", 42, self.session.backend_started_at, self.session.server_started_at),
            BackendSession("aiws", "runner", "runner", True, self.session.backend_started_at, self.session.server_started_at),
            BackendSession("aiws", "runner", "runner", "42", self.session.backend_started_at, self.session.server_started_at),
            BackendSession("aiws", "runner", "runner", 0, self.session.backend_started_at, self.session.server_started_at),
        ]
        for value in cases:
            with self.subTest(value=value), self.assertRaises(TrustUnavailable):
                validate_backend_session(value)

    def test_backend_session_requires_timezone_aware_timestamps(self):
        malformed = BackendSession("aiws", "runner", "runner", 42, "2026-12-19T02:00:00", "2026-12-19T01:00:00Z")
        with self.assertRaises(TrustUnavailable):
            validate_backend_session(malformed)

    def test_attestation_rejects_missing_signature_and_bad_expiry_shape(self):
        cases = [
            TargetAttestation("att", "target", "binding", "2026-12-19T02:00:00Z", "2026-12-19T02:05:00Z", "nonce", b"", "key"),
            TargetAttestation("att", "target", "binding", "2026-12-19T02:00:00", "2026-12-19T02:05:00Z", "nonce", b"sig", "key"),
            TargetAttestation("att", "target", "binding", "2026-12-19T02:00:00Z", "not-a-time", "nonce", b"sig", "key"),
            TargetAttestation("att", "target", "binding", "2026-12-19T02:00:00Z", "2026-12-19T02:05:00Z", " nonce", b"sig", "key"),
        ]
        for value in cases:
            with self.subTest(value=value), self.assertRaises(TrustUnavailable):
                validate_target_attestation(value)

    def test_approval_rejects_noncanonical_checksum_and_missing_signature(self):
        bad_checksum = Approval(
            self.approval.approval_id, self.approval.operation_id,
            self.approval.operation_version, self.approval.target_identity,
            "sha256:abc", self.approval.expires_at, self.approval.nonce,
            self.approval.approver_identity, self.approval.signature,
            self.approval.key_id, self.approval.attempt_id,
            self.approval.requester_identity, self.approval.executor_identity,
            self.approval.policy_version,
        )
        bad_signature = Approval(
            self.approval.approval_id, self.approval.operation_id,
            self.approval.operation_version, self.approval.target_identity,
            self.approval.checksum, self.approval.expires_at, self.approval.nonce,
            self.approval.approver_identity, b"", self.approval.key_id,
            self.approval.attempt_id, self.approval.requester_identity,
            self.approval.executor_identity, self.approval.policy_version,
        )
        for value in (bad_checksum, bad_signature):
            with self.subTest(value=value), self.assertRaises(TrustUnavailable):
                validate_approval(value)

    def test_approval_requires_attempt_binding_and_separation_of_duties(self):
        invalid = [
            Approval(**{**self.approval.__dict__, "attempt_id": ""}),
            Approval(**{**self.approval.__dict__, "policy_version": ""}),
            Approval(**{**self.approval.__dict__, "requester_identity": "security-approver-1"}),
            Approval(**{**self.approval.__dict__, "executor_identity": "security-approver-1"}),
        ]
        for value in invalid:
            with self.subTest(value=value), self.assertRaises(TrustUnavailable):
                validate_approval(value)

    def test_approval_principals_must_be_canonical_opaque_idp_subjects(self):
        invalid = [
            {"approver_identity": "Alice"},
            {"approver_identity": "alice@corp"},
            {"approver_identity": "alice@corp."},
            {"requester_identity": "Аlice"},
            {"executor_identity": "alice" + chr(0x200b)},
            {"requester_identity": "alice" + chr(0x7f)},
        ]
        for changes in invalid:
            with self.subTest(changes=changes), self.assertRaises(TrustUnavailable):
                validate_approval(Approval(**{**self.approval.__dict__, **changes}))

    def test_journal_evidence_rejects_missing_or_padded_fingerprints(self):
        missing = JournalEvidence("target", "schema", "owner", "grants", "", "indexes")
        padded = JournalEvidence("target", "schema", "owner", " grants", "constraints", "indexes")
        for value in (missing, padded):
            with self.subTest(value=value), self.assertRaises(TrustUnavailable):
                validate_journal_evidence(value)

    def test_all_validators_reject_unexpected_runtime_types(self):
        for validator in (
            validate_backend_session, validate_target_attestation,
            validate_approval, validate_journal_evidence,
        ):
            with self.subTest(validator=validator.__name__), self.assertRaises(TrustUnavailable):
                validator(None)


class CanonicalSigningEnvelopeTests(unittest.TestCase):
    def setUp(self):
        self.session = BackendSession(
            "aiws", "ofq1_runner", "ofq1_runner", 42,
            "2026-12-19T02:00:00+00:00", "2026-12-19T01:00:00Z",
        )
        self.attestation = TargetAttestation(
            "att-1", "db-stage-01", "sha256:binding",
            "2026-12-19T02:00:00Z", "2026-12-19T02:05:00+00:00",
            "nonce-1", b"signature", "key-1",
        )
        self.approval = Approval(
            "approval-1", "ofq1-index", "1", "db-stage-01",
            "sha256:" + "a" * 64, "2026-12-19T02:05:00Z",
            "nonce-2", "security-approver", b"signature", "approval-key-1",
            "attempt-1", "requester-1", "executor-1", "policy-v1",
        )

    def test_backend_binding_is_stable_across_equivalent_timezone_notation(self):
        first = backend_binding_digest(self.session)
        equivalent = BackendSession(
            "aiws", "ofq1_runner", "ofq1_runner", 42,
            "2026-12-19T05:00:00+03:00", "2026-12-19T01:00:00+00:00",
        )
        self.assertEqual(first, backend_binding_digest(equivalent))
        changed = BackendSession(
            "aiws", "ofq1_runner", "ofq1_runner", 43,
            self.session.backend_started_at, self.session.server_started_at,
        )
        self.assertNotEqual(first, backend_binding_digest(changed))

    def test_target_attestation_signing_bytes_are_deterministic_and_domain_separated(self):
        first = target_attestation_signing_bytes(self.attestation)
        self.assertEqual(first, target_attestation_signing_bytes(self.attestation))
        self.assertIn(b"OFQ1_TARGET_ATTESTATION", first)
        changed = TargetAttestation(
            "att-1", "db-stage-02", "sha256:binding",
            self.attestation.issued_at, self.attestation.expires_at,
            self.attestation.nonce, b"different-signature", "key-1",
        )
        self.assertNotEqual(first, target_attestation_signing_bytes(changed))

    def test_approval_signing_bytes_bind_all_authorization_dimensions(self):
        first = approval_signing_bytes(self.approval)
        self.assertIn(b"OFQ1_CORRECTIVE_APPROVAL", first)
        changed = Approval(
            self.approval.approval_id, self.approval.operation_id,
            self.approval.operation_version, self.approval.target_identity,
            "sha256:" + "b" * 64, self.approval.expires_at,
            self.approval.nonce, self.approval.approver_identity, b"signature", self.approval.key_id,
            self.approval.attempt_id, self.approval.requester_identity,
            self.approval.executor_identity, self.approval.policy_version,
        )
        self.assertNotEqual(first, approval_signing_bytes(changed))

    def test_signing_envelopes_normalize_timezone_and_ignore_signature_bytes(self):
        changed_signature_only = TargetAttestation(
            self.attestation.attestation_id, self.attestation.target_identity,
            self.attestation.backend_binding_digest, "2026-12-19T05:00:00+03:00",
            "2026-12-19T02:05:00Z", self.attestation.nonce, b"other-signature",
            self.attestation.key_id,
        )
        self.assertEqual(
            target_attestation_signing_bytes(self.attestation),
            target_attestation_signing_bytes(changed_signature_only),
        )



class _TestKeyRegistry:
    def __init__(self, record): self.record = record
    def get_key(self, key_id):
        if self.record is None: raise KeyError(key_id)
        return self.record


class _TestAtomicNonceStore:
    """Test-only in-memory replay model; not a production implementation."""
    def __init__(self): self.entries = set()
    def reserve_once(self, *, namespace, nonce, expires_at):
        import hashlib
        item = (namespace, nonce)
        if item in self.entries: raise ValueError("replay")
        self.entries.add(item)
        return NonceReservationReceipt(
            reservation_id="test-reservation-" + str(len(self.entries)),
            namespace=namespace,
            nonce_digest="sha256:" + hashlib.sha256(nonce.encode("utf-8")).hexdigest(),
            expires_at=expires_at,
            durable=True,
            atomic=True,
        )


class NonceReservationReceiptTests(unittest.TestCase):
    def setUp(self):
        self.namespace = "ofq1:test:key-1"
        self.nonce = "one-time-value"
        self.expires = "2026-12-19T02:05:00Z"
        self.valid = _TestAtomicNonceStore().reserve_once(
            namespace=self.namespace, nonce=self.nonce, expires_at=self.expires
        )

    def test_exact_durable_atomic_receipt_is_accepted(self):
        self.assertEqual(
            require_nonce_reservation(
                self.valid, namespace=self.namespace, nonce=self.nonce,
                expires_at=self.expires,
            ),
            "test-reservation-1",
        )

    def test_receipt_rejects_missing_or_malformed_durability_claims(self):
        cases = [
            NonceReservationReceipt("r", self.namespace, self.valid.nonce_digest,
                self.expires, False, True),
            NonceReservationReceipt("r", self.namespace, self.valid.nonce_digest,
                self.expires, True, False),
            NonceReservationReceipt("r", self.namespace, self.valid.nonce_digest,
                self.expires, 1, True),
            NonceReservationReceipt("r", self.namespace, self.valid.nonce_digest,
                self.expires, True, "yes"),
            None,
        ]
        for receipt in cases:
            with self.subTest(receipt=receipt), self.assertRaises(TrustUnavailable):
                require_nonce_reservation(
                    receipt, namespace=self.namespace, nonce=self.nonce,
                    expires_at=self.expires,
                )

    def test_receipt_rejects_namespace_nonce_or_expiry_substitution(self):
        cases = [
            (self.valid, "other-namespace", self.nonce, self.expires),
            (self.valid, self.namespace, "different-nonce", self.expires),
            (self.valid, self.namespace, self.nonce, "2026-12-19T02:06:00Z"),
            (NonceReservationReceipt(" padded", self.namespace,
                self.valid.nonce_digest, self.expires, True, True),
                self.namespace, self.nonce, self.expires),
        ]
        for receipt, namespace, nonce, expires in cases:
            with self.subTest(receipt=receipt), self.assertRaises(TrustUnavailable):
                require_nonce_reservation(
                    receipt, namespace=namespace, nonce=nonce, expires_at=expires,
                )


class Ed25519TargetAttestationVerifierTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
        cls.private = Ed25519PrivateKey.generate()
        cls.public = cls.private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)

    def setUp(self):
        from datetime import datetime, timezone
        self.now = datetime(2026, 12, 19, 2, 1, tzinfo=timezone.utc)
        self.session = BackendSession("aiws", "ofq1_runner", "ofq1_runner", 42,
            "2026-12-19T02:00:00Z", "2026-12-19T01:00:00Z")
        unsigned = TargetAttestation("att-1", "db-stage-01", backend_binding_digest(self.session),
            "2026-12-19T02:00:30Z", "2026-12-19T02:02:30Z", "nonce-1", b"placeholder", "key-1")
        self.attestation = TargetAttestation(unsigned.attestation_id, unsigned.target_identity,
            unsigned.backend_binding_digest, unsigned.issued_at, unsigned.expires_at, unsigned.nonce,
            self.private.sign(target_attestation_signing_bytes(unsigned)), unsigned.key_id)
        self.registry = _TestKeyRegistry(TrustedEd25519Key("key-1", "target-attestation",
            self.public, "control-plane", "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "test-revision-1", True, True))
        self.nonces = _TestAtomicNonceStore()
        self.verifier = Ed25519TargetAttestationVerifier(key_registry=self.registry,
            nonce_store=self.nonces, clock=lambda: self.now)

    def test_valid_signature_is_accepted_once_and_replay_is_rejected(self):
        self.assertEqual(self.verifier.verify(self.session, self.attestation), "test-reservation-1")
        with self.assertRaises(TrustUnavailable):
            self.verifier.verify(self.session, self.attestation)

    def test_tampered_claim_and_wrong_backend_are_rejected(self):
        changed = TargetAttestation(self.attestation.attestation_id, "db-prod-01",
            self.attestation.backend_binding_digest, self.attestation.issued_at,
            self.attestation.expires_at, self.attestation.nonce, self.attestation.signature,
            self.attestation.key_id)
        with self.assertRaises(TrustUnavailable): self.verifier.verify(self.session, changed)
        other = BackendSession("aiws", "ofq1_runner", "ofq1_runner", 43,
            self.session.backend_started_at, self.session.server_started_at)
        with self.assertRaises(TrustUnavailable): self.verifier.verify(other, self.attestation)
        self.assertEqual(self.nonces.entries, set())

    def test_revoked_wrong_purpose_and_unknown_keys_fail_closed(self):
        records = [
            TrustedEd25519Key("key-1", "target-attestation", self.public, "cp",
                "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
                True, "test-revision-1", True, True),
            TrustedEd25519Key("key-1", "approval", self.public, "cp",
                "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
                False, "test-revision-1", True, True),
            TrustedEd25519Key("key-1", "target-attestation", self.public, "cp",
                "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
                False, "test-revision-1", False, True),
            TrustedEd25519Key("key-1", "target-attestation", self.public, "cp",
                "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
                False, "test-revision-1", True, False),
            TrustedEd25519Key("key-1", "target-attestation", self.public, "cp",
                "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
                False, "", True, True),
        ]
        for record in records:
            verifier = Ed25519TargetAttestationVerifier(key_registry=_TestKeyRegistry(record),
                nonce_store=_TestAtomicNonceStore(), clock=lambda: self.now)
            with self.assertRaises(TrustUnavailable): verifier.verify(self.session, self.attestation)
        verifier = Ed25519TargetAttestationVerifier(key_registry=_TestKeyRegistry(None),
            nonce_store=_TestAtomicNonceStore(), clock=lambda: self.now)
        with self.assertRaises(TrustUnavailable): verifier.verify(self.session, self.attestation)

    def test_expired_attestation_fails_closed(self):
        expired = TargetAttestation(self.attestation.attestation_id, self.attestation.target_identity,
            self.attestation.backend_binding_digest, "2026-12-19T01:00:00Z",
            "2026-12-19T01:30:00Z", "nonce-expired", b"invalid", self.attestation.key_id)
        with self.assertRaises(TrustUnavailable): self.verifier.verify(self.session, expired)





class Ed25519ApprovalVerifierTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
        cls.private = Ed25519PrivateKey.generate()
        cls.public = cls.private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)

    def setUp(self):
        from datetime import datetime, timezone
        self.now = datetime(2026, 12, 19, 2, 1, tzinfo=timezone.utc)
        private = self.private
        public = self.public
        unsigned = Approval("approval-1", "ofq1-index", "1", "db-stage-01",
            "sha256:" + "a" * 64, "2026-12-19T02:03:00Z", "approval-nonce-1",
            "security-approver", b"placeholder", "approval-key-1",
            "attempt-1", "requester-1", "executor-1", "policy-v1")
        self.approval = Approval(unsigned.approval_id, unsigned.operation_id,
            unsigned.operation_version, unsigned.target_identity, unsigned.checksum,
            unsigned.expires_at, unsigned.nonce, unsigned.approver_identity,
            private.sign(approval_signing_bytes(unsigned)), unsigned.key_id,
            unsigned.attempt_id, unsigned.requester_identity,
            unsigned.executor_identity, unsigned.policy_version)
        self.registry = _TestKeyRegistry(TrustedEd25519Key("approval-key-1",
            "corrective-approval", public, "security-approver",
            "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "test-revision-1", True, True))
        self.nonces = _TestAtomicNonceStore()
        self.verifier = Ed25519ApprovalVerifier(key_registry=self.registry,
            nonce_store=self.nonces, clock=lambda: self.now)

    def consume(self, approval=None, **changes):
        args = dict(operation_id="ofq1-index", operation_version="1",
            target_identity="db-stage-01", checksum="sha256:" + "a" * 64,
            attempt_id="attempt-1", requester_identity="requester-1",
            executor_identity="executor-1", policy_version="policy-v1")
        args.update(changes)
        return self.verifier.consume_once(approval or self.approval, **args)

    def test_exact_approval_is_consumed_once(self):
        self.assertEqual(self.consume(), "test-reservation-1")
        with self.assertRaises(TrustUnavailable): self.consume()

    def test_operation_target_version_or_checksum_mismatch_is_rejected(self):
        cases = ({"operation_id":"other"}, {"operation_version":"2"},
            {"target_identity":"db-prod-01"}, {"checksum":"sha256:"+"b"*64},
            {"attempt_id":"attempt-2"}, {"requester_identity":"other-requester"},
            {"executor_identity":"other-executor"}, {"policy_version":"policy-v2"})
        for case in cases:
            with self.subTest(case=case), self.assertRaises(TrustUnavailable):
                self.consume(**case)
        self.assertEqual(self.nonces.entries, set())

    def test_wrong_signer_and_invalid_signature_are_rejected(self):
        wrong = TrustedEd25519Key("approval-key-1", "corrective-approval",
            self.public, "other-approver",
            "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "test-revision-1", True, True)
        verifier = Ed25519ApprovalVerifier(key_registry=_TestKeyRegistry(wrong),
            nonce_store=_TestAtomicNonceStore(), clock=lambda: self.now)
        with self.assertRaises(TrustUnavailable):
            verifier.consume_once(self.approval, operation_id="ofq1-index",
                operation_version="1", target_identity="db-stage-01",
                checksum="sha256:"+"a"*64, attempt_id="attempt-1",
                requester_identity="requester-1", executor_identity="executor-1",
                policy_version="policy-v1")
        bad = Approval(self.approval.approval_id, self.approval.operation_id,
            self.approval.operation_version, self.approval.target_identity,
            self.approval.checksum, self.approval.expires_at, self.approval.nonce,
            self.approval.approver_identity, b"bad-signature", self.approval.key_id,
            self.approval.attempt_id, self.approval.requester_identity,
            self.approval.executor_identity, self.approval.policy_version)
        with self.assertRaises(TrustUnavailable): self.consume(approval=bad)





class SequencedAuditAcknowledgementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
        cls.private = Ed25519PrivateKey.generate()
        cls.public = cls.private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)

    def setUp(self):
        from datetime import datetime, timezone
        self.now = datetime(2026, 12, 19, 2, 1, tzinfo=timezone.utc)
        self.previous = "sha256:" + "0" * 64
        self.payload_digest = "sha256:" + "a" * 64
        self.registry = _TestKeyRegistry(TrustedEd25519Key(
            "audit-key-1", "external-audit-ack", self.public, "audit-service",
            "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            False, "audit-registry-rev-1", True, True,
        ))
        unsigned = SequencedAuditAcknowledgement(
            event_id="audit-event-0001", idempotency_key="ofq1:audit:v1:request-1",
            event_type="EXECUTION_INTENT", correlation_id="attempt-1",
            target_identity="db-stage-01", payload_digest=self.payload_digest,
            sequence=1, previous_event_digest=self.previous,
            event_digest="sha256:" + "0" * 64, key_id="audit-key-1",
            signature=b"placeholder", durable=True, authenticated=True,
        )
        digest = audit_ack_event_digest(unsigned)
        with_digest = SequencedAuditAcknowledgement(
            **{**unsigned.__dict__, "event_digest": digest}
        )
        self.ack = SequencedAuditAcknowledgement(
            **{**with_digest.__dict__,
               "signature": self.private.sign(audit_ack_signing_bytes(with_digest))}
        )
        self.expected = dict(
            expected_event_type="EXECUTION_INTENT",
            idempotency_key="ofq1:audit:v1:request-1",
            correlation_id="attempt-1", target_identity="db-stage-01",
            payload_digest=self.payload_digest, expected_sequence=1,
            expected_previous_event_digest=self.previous,
            expected_signer_identity="audit-service",
            key_registry=self.registry, now=self.now,
        )

    def verify(self, ack=None, **changes):
        value = ack or self.ack
        args = dict(self.expected)
        args.update(changes)
        return verify_sequenced_audit_ack(value, **args)

    def test_signed_ack_is_accepted_and_returns_event_id(self):
        self.assertEqual(self.verify(), "audit-event-0001")

    def test_sequence_and_predecessor_must_match_trusted_cursor(self):
        with self.assertRaises(TrustUnavailable):
            self.verify(expected_sequence=2)
        with self.assertRaises(TrustUnavailable):
            self.verify(expected_previous_event_digest="sha256:" + "1" * 64)

    def test_event_fields_and_signature_are_cryptographically_bound(self):
        from dataclasses import replace
        altered = [
            replace(self.ack, event_id="audit-event-evil"),
            replace(self.ack, sequence=2),
            replace(self.ack, previous_event_digest="sha256:" + "1" * 64),
            replace(self.ack, payload_digest="sha256:" + "b" * 64),
            replace(self.ack, signature=b"invalid-signature"),
        ]
        for ack in altered:
            with self.subTest(ack=ack), self.assertRaises(TrustUnavailable):
                self.verify(ack=ack)

    def test_ack_requires_durable_authenticated_flags_and_trusted_signer(self):
        from dataclasses import replace
        for ack in (replace(self.ack, durable=False),
                    replace(self.ack, authenticated=False)):
            with self.subTest(ack=ack), self.assertRaises(TrustUnavailable):
                self.verify(ack=ack)
        with self.assertRaises(TrustUnavailable):
            self.verify(expected_signer_identity="different-service")
        revoked = TrustedEd25519Key(
            "audit-key-1", "external-audit-ack", self.public, "audit-service",
            "2026-12-18T00:00:00Z", "2026-12-20T00:00:00Z",
            True, "audit-registry-rev-1", True, True,
        )
        with self.assertRaises(TrustUnavailable):
            self.verify(key_registry=_TestKeyRegistry(revoked))

    def test_malformed_sequence_and_digest_fail_closed(self):
        from dataclasses import replace
        for ack in (replace(self.ack, sequence=True),
                    replace(self.ack, event_digest="sha256:bad"),
                    replace(self.ack, previous_event_digest="bad")):
            with self.subTest(ack=ack), self.assertRaises(TrustUnavailable):
                self.verify(ack=ack)




if __name__ == "__main__":
    unittest.main(verbosity=2)
