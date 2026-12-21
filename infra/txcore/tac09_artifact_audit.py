#!/usr/bin/env python3
"""W-2.1.1e TAC-09 secret hygiene scanner.

Reads explicitly supplied keyrings and artifact files. Secret bytes are kept
in memory and are never emitted; this tool does not recurse through host paths.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import zlib
from pathlib import Path
import re
import stat
import sys

MAX_KEYRING_BYTES = 65536
MAX_ARTIFACT_BYTES = 64 * 1024 * 1024
MAX_DECODE_DEPTH = 3
MAX_DECODE_VIEWS = 128
HEX64 = re.compile(rb"(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])")


class AuditError(Exception):
    pass


def read_private_keyring(path: Path) -> list[bytes]:
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_CLOEXEC", 0))
        with os.fdopen(fd, "rb") as stream:
            st = os.fstat(stream.fileno())
            if not stat.S_ISREG(st.st_mode):
                raise AuditError("keyring-not-regular")
            if st.st_nlink != 1 or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600:
                raise AuditError("keyring-owner-mode-link")
            if st.st_size > MAX_KEYRING_BYTES:
                raise AuditError("keyring-size")
            raw = stream.read(MAX_KEYRING_BYTES + 1)
        if len(raw) > MAX_KEYRING_BYTES:
            raise AuditError("keyring-size")
        records = json.loads(raw.decode("utf-8"))
    except AuditError:
        raise
    except Exception as exc:
        raise AuditError("keyring-unreadable-" + type(exc).__name__) from None
    if not isinstance(records, list) or not 1 <= len(records) <= 2:
        raise AuditError("keyring-record-count")
    secrets: list[bytes] = []
    ids: set[str] = set()
    for record in records:
        if not isinstance(record, dict) or set(record) != {"key_id", "secret", "max_ttl_seconds"}:
            raise AuditError("keyring-record-shape")
        key_id, value, ttl = record["key_id"], record["secret"], record["max_ttl_seconds"]
        if not isinstance(key_id, str) or key_id in ids:
            raise AuditError("keyring-key-id")
        ids.add(key_id)
        if not isinstance(value, str) or not re.fullmatch(r"(?:[0-9a-fA-F]{2}){32,256}", value):
            raise AuditError("keyring-secret-encoding")
        if type(ttl) is not int or not 5 <= ttl <= 300:
            raise AuditError("keyring-ttl")
        secrets.append(bytes.fromhex(value))
    return secrets


def _decoded_views(content: bytes) -> list[bytes]:
    """Return bounded raw/decoded views for common log encodings and wrappers."""
    pending = [(content, 0)]
    seen: set[bytes] = set()
    views: list[bytes] = []
    encoded_token = re.compile(rb"(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{40,}={0,2}(?![A-Za-z0-9+/])")

    while pending and len(views) < MAX_DECODE_VIEWS:
        current, depth = pending.pop()
        digest = hashlib.sha256(current).digest()
        if digest in seen:
            continue
        seen.add(digest)
        views.append(current)
        if depth >= MAX_DECODE_DEPTH:
            # Never return a clean result merely because a supported wrapper is
            # nested beyond the scanner's bounded decoding policy.
            has_more_layers = current.startswith((b"\\xff\\xfe", b"\\xfe\\xff", b"\\x1f\\x8b"))
            if not has_more_layers:
                for token in encoded_token.findall(current):
                    if len(token) % 4:
                        continue
                    try:
                        decoded = base64.b64decode(token, validate=True)
                    except (ValueError, base64.binascii.Error):
                        continue
                    if 32 <= len(decoded) <= MAX_ARTIFACT_BYTES:
                        has_more_layers = True
                        break
            if has_more_layers:
                raise AuditError("artifact-decoding-depth")
            continue

        # UTF-16 text (with BOM) is decoded to UTF-8 so normal secret matching applies.
        if current.startswith((b"\xff\xfe", b"\xfe\xff")):
            try:
                decoded = current.decode("utf-16").encode("utf-8")
            except UnicodeError:
                raise AuditError("artifact-utf16-invalid") from None
            if len(decoded) > MAX_ARTIFACT_BYTES:
                raise AuditError("artifact-utf16-size")
            pending.append((decoded, depth + 1))

        # Gzip is streamed with a hard output bound to avoid decompression bombs.
        if current.startswith(b"\x1f\x8b"):
            try:
                decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
                decoded = decoder.decompress(current, MAX_ARTIFACT_BYTES + 1)
            except zlib.error:
                raise AuditError("artifact-gzip-invalid") from None
            if len(decoded) > MAX_ARTIFACT_BYTES or decoder.unconsumed_tail:
                raise AuditError("artifact-gzip-size")
            # Do not silently skip truncated streams or concatenated members.
            # Until multi-member parsing is implemented, unknown trailing data
            # is a hard scan failure rather than a clean result.
            if not decoder.eof or decoder.unused_data:
                raise AuditError("artifact-gzip-incomplete-or-trailing")
            pending.append((decoded, depth + 1))

        # Decode complete base64 tokens only; malformed and partial tokens are ignored.
        for token in encoded_token.findall(current):
            if len(token) % 4:
                continue
            try:
                decoded = base64.b64decode(token, validate=True)
            except (ValueError, base64.binascii.Error):
                continue
            if 32 <= len(decoded) <= MAX_ARTIFACT_BYTES:
                pending.append((decoded, depth + 1))

    if pending:
        raise AuditError("artifact-decoding-view-limit")
    return views


def inspect_artifact(path: Path, secrets: list[bytes]) -> tuple[bool, int, int]:
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_CLOEXEC", 0))
        with os.fdopen(fd, "rb") as stream:
            st = os.fstat(stream.fileno())
            if not stat.S_ISREG(st.st_mode):
                raise AuditError("artifact-not-regular")
            if st.st_nlink != 1:
                raise AuditError("artifact-hardlink")
            if st.st_size > MAX_ARTIFACT_BYTES:
                raise AuditError("artifact-size")
            content = stream.read(MAX_ARTIFACT_BYTES + 1)
        if len(content) > MAX_ARTIFACT_BYTES:
            raise AuditError("artifact-size")
    except AuditError:
        raise
    except Exception as exc:
        raise AuditError("artifact-unreadable-" + type(exc).__name__) from None
    leaked = 0
    views = _decoded_views(content)
    for view in views:
        for secret in secrets:
            leaked += view.count(secret)
            # Secret hex can be exposed by JSON keyrings or diagnostics.
            leaked += view.lower().count(secret.hex().encode("ascii"))
    heuristic = len(HEX64.findall(content))
    return leaked == 0, leaked, heuristic


def run(keyrings: list[Path], artifacts: list[tuple[str, Path]]) -> int:
    if not keyrings:
        print("TAC09 status=NOT_PROVIDED category=keyring")
        return 2
    secrets: list[bytes] = []
    try:
        for path in keyrings:
            secrets.extend(read_private_keyring(path))
        if not artifacts:
            print("TAC09 status=NOT_PROVIDED category=artifacts")
            return 2
        failures = 0
        for category, path in artifacts:
            ok, matches, heuristic = inspect_artifact(path, secrets)
            status = "PASS" if ok else "FAIL"
            print(f"TAC09 status={status} category={category} matches={matches} heuristic64={heuristic}")
            failures += not ok
        return 1 if failures else 0
    except AuditError as exc:
        print(f"TAC09 status=FAIL reason={exc}")
        return 1
    finally:
        for index, value in enumerate(secrets):
            # Python bytes are immutable; discard all references after scanning.
            secrets[index] = b""


def selftest() -> int:
    import tempfile
    with tempfile.TemporaryDirectory(prefix="tac09-") as raw:
        root = Path(raw)
        key = bytes(range(32))
        keyring = root / "keyring.json"
        keyring.write_text(json.dumps([{
            "key_id": "tac-202612-test-1",
            "secret": key.hex(),
            "max_ttl_seconds": 120,
        }]))
        os.chmod(keyring, 0o600)
        clean = root / "clean.log"
        clean.write_text("synthetic run completed")
        leaked = root / "leaked.log"
        leaked.write_text("redacted=" + key.hex())
        unrelated = root / "unrelated.log"
        unrelated.write_text("sha256=" + ("a" * 64))
        secrets = read_private_keyring(keyring)
        a = inspect_artifact(clean, secrets)
        b = inspect_artifact(leaked, secrets)
        c = inspect_artifact(unrelated, secrets)
        if not a[0] or b[0] or c[1] != 0 or c[2] != 1:
            print("TAC09 selftest=FAIL")
            return 1
        print("TAC09 selftest=PASS cases=3")
        return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument("--keyring", action="append", default=[])
    parser.add_argument("--artifact", action="append", default=[],
                        help="CATEGORY=PATH; provide explicit files only")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args(argv)
    if args.selftest:
        return selftest()
    artifacts = []
    for value in args.artifact:
        if "=" not in value:
            print("TAC09 status=FAIL reason=artifact-argument")
            return 2
        category, raw_path = value.split("=", 1)
        if not category or not raw_path:
            print("TAC09 status=FAIL reason=artifact-argument")
            return 2
        artifacts.append((category, Path(raw_path)))
    return run([Path(item) for item in args.keyring], artifacts)


if __name__ == "__main__":
    sys.exit(main())
