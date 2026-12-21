#!/usr/bin/env python3
"""Fail-closed TAC-09 secret hygiene scanner for explicit CI artifact manifests."""
from __future__ import annotations
import argparse, base64, hashlib, json, os, re, stat, sys, zlib
from pathlib import Path

MAX_KEYRING_BYTES = 65536
MAX_ARTIFACT_BYTES = 64 * 1024 * 1024
MAX_DECODE_DEPTH = 3
MAX_DECODE_VIEWS = 128
HEX64 = re.compile(rb"(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])")
ENCODED_TOKEN = re.compile(rb"(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{40,}={0,2}(?![A-Za-z0-9+/])")
REQUIRED_ARTIFACT_CATEGORIES = frozenset({
    "workflow_logs", "test_reports", "postgres_matrix_pg16",
    "postgres_matrix_pg17", "security_e2e", "build_outputs",
})
CONTAINER_SIGNATURES = (
    b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08", b"7z\xbc\xaf\x27\x1c",
    b"Rar!\x1a\x07", b"BZh", b"\xfd7zXZ\x00",
    b"\x28\xb5\x2f\xfd", b"ustar",
)
class AuditError(Exception): pass

def _open_regular(path: Path, label: str):
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_CLOEXEC", 0))
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode): raise AuditError(label + "-not-regular")
        if st.st_nlink != 1: raise AuditError(label + "-hardlink")
        if st.st_uid != os.getuid(): raise AuditError(label + "-owner")
        return fd, st
    except AuditError: raise
    except Exception as exc: raise AuditError(label + "-unreadable-" + type(exc).__name__) from None

def _read_bounded(path: Path, maximum: int, label: str) -> tuple[bytes, os.stat_result]:
    fd, st = _open_regular(path, label)
    try:
        if st.st_size > maximum: raise AuditError(label + "-size")
        with os.fdopen(fd, "rb") as stream:
            fd = -1
            data = stream.read(maximum + 1)
        if len(data) > maximum: raise AuditError(label + "-size")
        return data, st
    finally:
        if fd >= 0: os.close(fd)

def read_private_keyring(path: Path) -> list[bytes]:
    raw, st = _read_bounded(path, MAX_KEYRING_BYTES, "keyring")
    if stat.S_IMODE(st.st_mode) != 0o600: raise AuditError("keyring-owner-mode-link")
    try: records = json.loads(raw.decode("utf-8"))
    except Exception as exc: raise AuditError("keyring-unreadable-" + type(exc).__name__) from None
    if not isinstance(records, list) or not 1 <= len(records) <= 2: raise AuditError("keyring-record-count")
    secrets, ids = [], set()
    for record in records:
        if not isinstance(record, dict) or set(record) != {"key_id", "secret", "max_ttl_seconds"}: raise AuditError("keyring-record-shape")
        key_id, value, ttl = record["key_id"], record["secret"], record["max_ttl_seconds"]
        if not isinstance(key_id, str) or not key_id or key_id in ids: raise AuditError("keyring-key-id")
        ids.add(key_id)
        if not isinstance(value, str) or not re.fullmatch(r"(?:[0-9a-fA-F]{2}){32,256}", value): raise AuditError("keyring-secret-encoding")
        if type(ttl) is not int or not 5 <= ttl <= 300: raise AuditError("keyring-ttl")
        secrets.append(bytes.fromhex(value))
    return secrets

def _reject_container(content: bytes) -> None:
    if any(content.startswith(sig) for sig in CONTAINER_SIGNATURES):
        raise AuditError("artifact-unsupported-container")
    # Common archive/container signatures that may occur after a short log prefix.
    if b"PK\x03\x04" in content[:4096] or b"ustar" in content[:512]:
        raise AuditError("artifact-unsupported-container")

def _bomless_utf16_view(content: bytes) -> bytes | None:
    """Decode recognizable BOM-less UTF-16 text without treating arbitrary binary as text."""
    if len(content) < 16 or len(content) % 2:
        return None
    even_nulls = sum(content[i] == 0 for i in range(0, len(content), 2))
    odd_nulls = sum(content[i] == 0 for i in range(1, len(content), 2))
    half = len(content) // 2
    threshold = max(4, half // 5)
    if odd_nulls >= threshold and even_nulls <= max(1, half // 32):
        encoding = "utf-16-le"
    elif even_nulls >= threshold and odd_nulls <= max(1, half // 32):
        encoding = "utf-16-be"
    else:
        return None
    try:
        decoded = content.decode(encoding, errors="strict")
    except UnicodeError:
        raise AuditError("artifact-utf16-invalid") from None
    if "\x00" in decoded:
        raise AuditError("artifact-utf16-invalid")
    return decoded.encode("utf-8")


def _decoded_views(content: bytes) -> list[bytes]:
    if not content: raise AuditError("artifact-empty")
    _reject_container(content)
    pending, seen, views = [(content, 0)], set(), []
    while pending:
        if len(views) >= MAX_DECODE_VIEWS: raise AuditError("artifact-decoding-view-limit")
        current, depth = pending.pop()
        digest = hashlib.sha256(current).digest()
        if digest in seen: continue
        seen.add(digest); views.append(current)
        candidates = []
        if not current.startswith((b"\xff\xfe", b"\xfe\xff")):
            bomless = _bomless_utf16_view(current)
            if bomless is not None: candidates.append(bomless)
        if current.startswith((b"\xff\xfe", b"\xfe\xff")):
            try: candidates.append(current.decode("utf-16").encode("utf-8"))
            except UnicodeError: raise AuditError("artifact-utf16-invalid") from None
        if current.startswith(b"\x1f\x8b"):
            try:
                decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
                decoded = decoder.decompress(current, MAX_ARTIFACT_BYTES + 1)
            except zlib.error: raise AuditError("artifact-gzip-invalid") from None
            if len(decoded) > MAX_ARTIFACT_BYTES or decoder.unconsumed_tail: raise AuditError("artifact-gzip-size")
            if not decoder.eof or decoder.unused_data: raise AuditError("artifact-gzip-incomplete-or-trailing")
            candidates.append(decoded)
        for token in ENCODED_TOKEN.findall(current):
            if len(token) % 4: continue
            try: decoded = base64.b64decode(token, validate=True)
            except (ValueError, base64.binascii.Error): continue
            if len(decoded) >= 32:
                if len(decoded) > MAX_ARTIFACT_BYTES: raise AuditError("artifact-base64-size")
                candidates.append(decoded)
        unique = []
        for candidate in candidates:
            _reject_container(candidate)
            if candidate not in unique and hashlib.sha256(candidate).digest() not in seen: unique.append(candidate)
        if unique and depth >= MAX_DECODE_DEPTH: raise AuditError("artifact-decoding-depth")
        pending.extend((candidate, depth + 1) for candidate in unique)
    return views

def inspect_artifact(path: Path, secrets: list[bytes], expected_sha256: str | None = None,
                     expected_size: int | None = None, expected_owner: int | None = None) -> tuple[bool, int, int]:
    content, st = _read_bounded(path, MAX_ARTIFACT_BYTES, "artifact")
    if expected_owner is not None and st.st_uid != expected_owner: raise AuditError("artifact-owner-mismatch")
    if expected_size is not None and len(content) != expected_size: raise AuditError("artifact-size-mismatch")
    digest = hashlib.sha256(content).hexdigest()
    if expected_sha256 is not None and digest != expected_sha256: raise AuditError("artifact-digest-mismatch")
    leaked = 0
    for view in _decoded_views(content):
        for secret in secrets:
            leaked += view.count(secret)
            leaked += view.lower().count(secret.hex().encode("ascii"))
    return leaked == 0, leaked, len(HEX64.findall(content))

def _load_manifest(path: Path) -> tuple[Path, list[dict]]:
    raw, st = _read_bounded(path, 1024 * 1024, "manifest")
    if stat.S_IMODE(st.st_mode) & 0o022: raise AuditError("manifest-writable-by-group-or-other")
    try: data = json.loads(raw.decode("utf-8"))
    except Exception: raise AuditError("manifest-invalid-json") from None
    if not isinstance(data, dict) or set(data) != {"schema_version","run_id","run_attempt","run_root","artifacts","source_status"}:
        raise AuditError("manifest-shape")
    if data["schema_version"] != 1: raise AuditError("manifest-version")
    run_id, attempt = data["run_id"], data["run_attempt"]
    if not isinstance(run_id, str) or not re.fullmatch(r"[0-9]{1,20}", run_id): raise AuditError("manifest-run-id")
    if not isinstance(attempt, int) or isinstance(attempt, bool) or attempt < 1: raise AuditError("manifest-run-attempt")
    env_run = os.environ.get("GITHUB_RUN_ID")
    if env_run and env_run != run_id: raise AuditError("manifest-run-id-mismatch")
    root = Path(data["run_root"])
    if not root.is_absolute(): raise AuditError("manifest-root-not-absolute")
    try: root_st = root.stat()
    except OSError: raise AuditError("manifest-root-unavailable") from None
    if not stat.S_ISDIR(root_st.st_mode) or root_st.st_uid != os.getuid() or stat.S_IMODE(root_st.st_mode) & 0o022:
        raise AuditError("manifest-root-trust")
    artifacts = data["artifacts"]
    if not isinstance(artifacts, list) or not artifacts: raise AuditError("manifest-artifacts-empty")
    categories = []
    for item in artifacts:
        if not isinstance(item, dict) or set(item) != {"category","path","sha256","size_bytes","owner_uid"}:
            raise AuditError("manifest-artifact-shape")
        cat = item["category"]
        if cat not in REQUIRED_ARTIFACT_CATEGORIES or cat in categories: raise AuditError("manifest-artifact-category")
        categories.append(cat)
        if not isinstance(item["sha256"], str) or not re.fullmatch(r"[0-9a-f]{64}", item["sha256"]): raise AuditError("manifest-artifact-digest")
        for field in ("size_bytes","owner_uid"):
            if not isinstance(item[field], int) or isinstance(item[field], bool) or item[field] < 0: raise AuditError("manifest-artifact-" + field)
        p = Path(item["path"])
        if not p.is_absolute(): raise AuditError("manifest-artifact-path")
        try: p.resolve(strict=True).relative_to(root.resolve(strict=True))
        except Exception: raise AuditError("manifest-artifact-outside-root") from None
        item["_path"] = p
    if set(categories) != REQUIRED_ARTIFACT_CATEGORIES: raise AuditError("manifest-required-category-missing")
    source_status = data["source_status"]
    if not isinstance(source_status, dict) or set(source_status) != {"argv","env","keyring"}:
        raise AuditError("manifest-source-status")
    if any(v != "NOT_VERIFIED" for v in source_status.values()):
        raise AuditError("manifest-unsubstantiated-source-claim")
    return root, artifacts

def run(keyrings: list[Path], artifacts: list[tuple[str, Path]], manifest: Path | None = None) -> int:
    if not keyrings: print("TAC09 status=NOT_PROVIDED category=keyring"); return 2
    secrets = []
    try:
        for path in keyrings: secrets.extend(read_private_keyring(path))
        if manifest is None: raise AuditError("manifest-required")
        root, entries = _load_manifest(manifest)
        manifest_raw, _ = _read_bounded(manifest, 1024 * 1024, "manifest")
        run_id = json.loads(manifest_raw.decode("utf-8"))["run_id"]
        supplied = {(cat, path.resolve()) for cat, path in artifacts}
        expected = {(item["category"], item["_path"].resolve()) for item in entries}
        if supplied != expected: raise AuditError("manifest-cli-artifact-mismatch")
        failures = 0
        for item in entries:
            ok, matches, heuristic = inspect_artifact(item["_path"], secrets, item["sha256"], item["size_bytes"], item["owner_uid"])
            print(f"TAC09 status={'PASS' if ok else 'FAIL'} category={item['category']} matches={matches} heuristic64={heuristic}")
            failures += not ok
        print(f"TAC09 status={'PASS' if not failures else 'FAIL'} run_id={run_id} coverage=COMPLETE sources=NOT_VERIFIED")
        return 1 if failures else 0
    except AuditError as exc: print(f"TAC09 status=FAIL reason={exc}"); return 1
    finally:
        for i in range(len(secrets)): secrets[i] = b""

def selftest() -> int:
    import tempfile
    with tempfile.TemporaryDirectory(prefix="tac09-") as raw:
        root=Path(raw); key=bytes(range(32)); kr=root/"keyring.json"
        kr.write_text(json.dumps([{"key_id":"tac-test","secret":key.hex(),"max_ttl_seconds":120}])); os.chmod(kr,0o600)
        clean=root/"clean.log"; clean.write_text("synthetic run completed")
        leaked=root/"leaked.log"; leaked.write_text("redacted="+key.hex())
        if not inspect_artifact(clean,[key])[0] or inspect_artifact(leaked,[key])[0]: print("TAC09 selftest=FAIL"); return 1
        print("TAC09 selftest=PASS cases=2"); return 0

def main(argv=None) -> int:
    parser=argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument("--keyring",action="append",default=[])
    parser.add_argument("--artifact",action="append",default=[],help="CATEGORY=PATH; path must be listed in --manifest")
    parser.add_argument("--manifest")
    parser.add_argument("--selftest",action="store_true")
    args=parser.parse_args(argv)
    if args.selftest: return selftest()
    artifacts=[]
    for value in args.artifact:
        if "=" not in value: print("TAC09 status=FAIL reason=artifact-argument"); return 2
        category,path=value.split("=",1)
        if not category or not path: print("TAC09 status=FAIL reason=artifact-argument"); return 2
        artifacts.append((category,Path(path)))
    return run([Path(x) for x in args.keyring],artifacts,Path(args.manifest) if args.manifest else None)
if __name__=="__main__": sys.exit(main())
