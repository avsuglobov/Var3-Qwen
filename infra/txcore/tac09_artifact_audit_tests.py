#!/usr/bin/env python3
"""Unit tests for the fail-closed W-2.1.1e TAC-09 scanner."""
import base64, gzip, json, os, tempfile, unittest
from unittest.mock import patch
from pathlib import Path
import tac09_artifact_audit as audit

class Tac09Tests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix="tac09-test-"); self.root=Path(self.temp.name)
        self.secret=bytes(range(32)); self.keyring=self.root/"keyring.json"
        self.keyring.write_text(json.dumps([{"key_id":"tac-test","secret":self.secret.hex(),"max_ttl_seconds":120}]))
        os.chmod(self.keyring,0o600)
    def tearDown(self): self.temp.cleanup()
    def artifact(self,name,data):
        p=self.root/name; p.write_bytes(data); return p
    def test_detects_raw_secret(self): self.assertEqual(audit.inspect_artifact(self.artifact("raw",b"x"+self.secret),[self.secret]),(False,1,0))
    def test_detects_hex_secret(self): self.assertFalse(audit.inspect_artifact(self.artifact("hex",self.secret.hex().encode()),[self.secret])[0])
    def test_sha256_is_heuristic_only(self): self.assertEqual(audit.inspect_artifact(self.artifact("sha",b"a"*64),[self.secret]),(True,0,1))
    def test_base64_and_nested_gzip(self):
        p=self.artifact("b64",base64.b64encode(gzip.compress(self.secret)))
        self.assertFalse(audit.inspect_artifact(p,[self.secret])[0])
    def test_utf16_bom(self):
        p=self.artifact("utf16",self.secret.hex().encode("utf-16"))
        self.assertFalse(audit.inspect_artifact(p,[self.secret])[0])
    def test_utf16_without_bom_le_and_be(self):
        for encoding in ("utf-16-le", "utf-16-be"):
            with self.subTest(encoding=encoding):
                raw = self.secret.hex().encode("ascii").decode("ascii").encode(encoding)
                self.assertFalse(audit.inspect_artifact(self.artifact(encoding, raw), [self.secret])[0])

    def test_bomless_utf16_invalid_text_fails_closed(self):
        raw = b"A\x00" * 7 + b"\x00\xd8"
        with self.assertRaisesRegex(audit.AuditError, "artifact-utf16-invalid"):
            audit.inspect_artifact(self.artifact("utf16-invalid", raw), [self.secret])

    def test_rejects_empty_artifact(self):
        with self.assertRaisesRegex(audit.AuditError,"artifact-empty"): audit.inspect_artifact(self.artifact("empty",b""),[self.secret])
    def test_rejects_zip_archive(self):
        with self.assertRaisesRegex(audit.AuditError,"unsupported-container"): audit.inspect_artifact(self.artifact("zip",b"PK\x03\x04payload"),[self.secret])
    def test_rejects_tar_archive(self):
        with self.assertRaisesRegex(audit.AuditError,"unsupported-container"): audit.inspect_artifact(self.artifact("tar",b"ustar"),[self.secret])
    def test_rejects_truncated_gzip(self):
        with self.assertRaisesRegex(audit.AuditError,"gzip-incomplete"): audit.inspect_artifact(self.artifact("gz",gzip.compress(self.secret)[:-5]),[self.secret])
    def test_rejects_concatenated_gzip(self):
        with self.assertRaisesRegex(audit.AuditError,"gzip-incomplete-or-trailing"): audit.inspect_artifact(self.artifact("gz2",gzip.compress(b"clean")+gzip.compress(self.secret)),[self.secret])
    def test_rejects_depth_exhaustion(self):
        value=self.secret
        for _ in range(audit.MAX_DECODE_DEPTH+1): value=base64.b64encode(value)
        with self.assertRaisesRegex(audit.AuditError,"decoding-depth"): audit.inspect_artifact(self.artifact("deep",value),[self.secret])
    def test_rejects_view_exhaustion(self):
        value=b" ".join(base64.b64encode(bytes([i])*32) for i in range(audit.MAX_DECODE_VIEWS+1))
        with self.assertRaisesRegex(audit.AuditError,"decoding-view-limit"): audit.inspect_artifact(self.artifact("many",value),[self.secret])
    def test_rejects_hardlink(self):
        p=self.artifact("file",b"clean"); os.link(p,self.root/"alias")
        with self.assertRaisesRegex(audit.AuditError,"hardlink"): audit.inspect_artifact(p,[self.secret])
    def test_rejects_symlink_artifact_and_keyring(self):
        target=self.artifact("target",b"clean"); link=self.root/"link"; link.symlink_to(target)
        with self.assertRaises(audit.AuditError): audit.inspect_artifact(link,[self.secret])
        kr=self.root/"kr-link"; kr.symlink_to(self.keyring)
        with self.assertRaises(audit.AuditError): audit.read_private_keyring(kr)
    def test_manifest_requires_complete_categories_and_verified_cli_binding(self):
        paths=[]
        entries=[]
        for cat in audit.REQUIRED_ARTIFACT_CATEGORIES:
            p=self.artifact(cat,b"synthetic test artifact")
            paths.append((cat,p))
            entries.append({"category":cat,"path":str(p),"sha256":__import__("hashlib").sha256(p.read_bytes()).hexdigest(),"size_bytes":p.stat().st_size,"owner_uid":os.getuid()})
        manifest=self.root/"manifest.json"
        payload={"schema_version":1,"run_id":"123456","run_attempt":1,"run_root":str(self.root),"artifacts":entries,
                 "source_status":{"argv":"NOT_VERIFIED","env":"NOT_VERIFIED","keyring":"NOT_VERIFIED"}}
        manifest.write_text(json.dumps(payload)); os.chmod(manifest,0o600)
        with patch.dict(os.environ, {"GITHUB_RUN_ID": "123456"}):
            self.assertEqual(audit.run([self.keyring],paths,manifest),0)
        payload["artifacts"].pop(); manifest.write_text(json.dumps(payload))
        # GitHub Actions sets GITHUB_RUN_ID to the workflow run, while this
        # fixture intentionally uses a synthetic run id. Keep the fixture
        # self-contained so category validation is the first failing guard.
        with patch.dict(os.environ, {"GITHUB_RUN_ID": "123456"}):
            with self.assertRaisesRegex(audit.AuditError,"required-category-missing"):
                audit._load_manifest(manifest)
    def test_manifest_rejects_path_escape(self):
        p=self.artifact("outside",b"clean")
        payload={"schema_version":1,"run_id":os.environ.get("GITHUB_RUN_ID", "123"),"run_attempt":1,"run_root":str(self.root/"sub"),
                 "artifacts":[{"category":"workflow_logs","path":str(p),"sha256":"0"*64,"size_bytes":5,"owner_uid":os.getuid()}],
                 "source_status":{"argv":"NOT_VERIFIED","env":"NOT_VERIFIED","keyring":"NOT_VERIFIED"}}
        sub=self.root/"sub"; sub.mkdir()
        manifest=self.root/"manifest.json"; manifest.write_text(json.dumps(payload)); os.chmod(manifest,0o600)
        with self.assertRaisesRegex(audit.AuditError,"artifact-outside-root"): audit._load_manifest(manifest)

if __name__=="__main__": unittest.main()
