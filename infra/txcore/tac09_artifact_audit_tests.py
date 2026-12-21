#!/usr/bin/env python3
"""Unit tests for the W-2.1.1e TAC-09 artifact scanner."""
import base64
import gzip
import json
import os
from pathlib import Path
import tempfile
import unittest

import tac09_artifact_audit as audit


class Tac09Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="tac09-test-")
        self.root = Path(self.temp.name)
        self.secret = bytes(range(32))
        self.keyring = self.root / "keyring.json"
        self.keyring.write_text(json.dumps([{
            "key_id": "tac-202612-test-1",
            "secret": self.secret.hex(),
            "max_ttl_seconds": 120,
        }]))
        os.chmod(self.keyring, 0o600)

    def tearDown(self):
        self.temp.cleanup()

    def test_detects_raw_secret_without_disclosing(self):
        p = self.root / "raw.log"
        p.write_bytes(b"prefix" + self.secret + b"suffix")
        self.assertEqual(audit.inspect_artifact(p, [self.secret]), (False, 1, 0))

    def test_detects_hex_secret(self):
        p = self.root / "hex.log"
        p.write_text(self.secret.hex())
        self.assertEqual(audit.inspect_artifact(p, [self.secret]), (False, 1, 1))

    def test_unrelated_sha256_is_heuristic_only(self):
        p = self.root / "sha.log"
        p.write_text("sha256=" + "a" * 64)
        self.assertEqual(audit.inspect_artifact(p, [self.secret]), (True, 0, 1))

    def test_detects_base64_encoded_secret(self):
        p = self.root / "base64.log"
        p.write_text(base64.b64encode(self.secret).decode("ascii"))
        self.assertFalse(audit.inspect_artifact(p, [self.secret])[0])

    def test_detects_gzip_compressed_secret(self):
        p = self.root / "compressed.log.gz"
        p.write_bytes(gzip.compress(self.secret))
        self.assertFalse(audit.inspect_artifact(p, [self.secret])[0])

    def test_detects_utf16_hex_secret(self):
        p = self.root / "utf16.log"
        p.write_bytes(self.secret.hex().encode("utf-16"))
        self.assertFalse(audit.inspect_artifact(p, [self.secret])[0])

    def test_rejects_bad_keyring_mode(self):
        os.chmod(self.keyring, 0o644)
        with self.assertRaises(audit.AuditError):
            audit.read_private_keyring(self.keyring)

    def test_rejects_hardlinked_artifact(self):
        p = self.root / "artifact.log"
        p.write_text("clean")
        alias = self.root / "alias.log"
        os.link(p, alias)
        with self.assertRaises(audit.AuditError):
            audit.inspect_artifact(p, [self.secret])

    def test_missing_categories_are_not_pass(self):
        self.assertEqual(audit.run([], []), 2)
        self.assertEqual(audit.run([self.keyring], []), 2)


if __name__ == "__main__":
    unittest.main()
