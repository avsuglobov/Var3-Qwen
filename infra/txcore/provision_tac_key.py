#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-2.1.1a TAC provisioning adapter (TC-0301).

Отдельная доверенная операция provision ключа подписи TAC в
app.actor_context_keys. Контракт: TC-0301 (POSTGRES_MIGRATION_PLAN v1.0.1,
фаза 03); OAD-04 §4/§16 (D-OAD-04-rev1); W-2.1.0 DESIGN §4.A/§4.1.

Разделение механизмов (OAD-04 §16, W-2.1.0 DESIGN §4.A — соблюдено дословно):
  * миграционный раннер infra/txcore/migrate.py НЕ используется и НЕ
    изменяется; файл TC-0301-*.sql в каталоге migrations/ не создаётся;
  * migration.schema_migrations остаётся исключительно фазовым журналом W-1
    (TC-0101…TC-0108) — adapter в него ничего не пишет и не читает его;
  * безопасные метаданные операции (key_id, дата, среда, исполнитель,
    результат) выводятся в stdout-протокол adapter'а БЕЗ значения секрета;
    закрытое хранение протокола — OD-02 (вне scope W-2.1.1a).

Источники секрета (защищённые, единственные):
  * stdin (pipe): hex-текст, например `openssl rand -hex 32 | adapter …`;
  * --secret-file PATH: файл с правами 0600 (проверяются, отказ при 0группе/0прочих).
  Секрет НЕ проходит через argv, env-переменные процесса или SQL-текст;
  значение не выводится в stdout/stderr/логи/traceback.

Передача в PostgreSQL: ТОЛЬКО bind-параметры psycopg (extended protocol,
Parse/Bind): SQL-текст содержит placeholder %s, значение секрета уходит
отдельным параметром cur.execute(sql, (…)). Конкатенация значений в SQL
отсутствует по построению.

Контракт записи (TC-0301):
  INSERT INTO app.actor_context_keys (key_id, secret, max_ttl_seconds, enabled)
  key_id «tac-<yyyymm>-<env>-<N>» (конвенция W-2.1.0 DESIGN §4.1; env-компонент
  согласуется с --env); secret ≥ 32 байт (CHECK таблицы TC-0103) и ≤ 512 байт
  (политика adapter'а против мусора — fail-closed); max_ttl_seconds 5…300
  (MR §2.2: ≤ 300; рекомендовано 60–120), значение по умолчанию 120 (TC-0301);
  enabled = true.
  Подтверждение INSERT — SELECT по key_id БЕЗ чтения колонки secret
  (DESIGN §4.1 «контрольные проверки»).

Fail-closed (DESIGN §4.A): любая ошибка (недоступность БД, дубликат key_id
23505, отказ валидации, ошибка источника) → транзакция откатывается, процесс
завершается с кодом 1 ДО delivery; частичное состояние исключено
атомарностью транзакции. Rollback-стратегия (retire `retired_at=now()`) —
W-2.1.1d, в scope W-2.1.1a НЕ входит.

Коды выхода: 0 — успех; 1 — fail-closed отказ (источник/валидация/БД);
2 — usage (аргументы).
"""
from __future__ import annotations

import argparse
import getpass
import os
import re
import stat
import sys

import psycopg

TABLE = "app.actor_context_keys"

MIN_SECRET_BYTES = 32        # v1.5.1: CHECK (octet_length(secret) >= 32), TC-0103
MAX_SECRET_BYTES = 512       # политика adapter'а: отсечение мусорного ввода
MIN_TTL_SECONDS = 5          # CHECK таблицы, TC-0103
MAX_TTL_SECONDS = 300        # MR §2.2: max_ttl_seconds <= 300
DEFAULT_TTL_SECONDS = 120    # TC-0301: стартовое значение max_ttl_seconds = 120

# Конвенция key_id (W-2.1.0 DESIGN §4.1, рекомендация принятая W-2.1.0):
# tac-<yyyymm>-<env>-<N>; env-компонент защищает от межсредовой путаницы (D-02).
KEY_ID_RE = re.compile(r"^tac-(20\d{4})-(dev|test|staging|production)-(\d{1,4})$")
MAX_KEY_ID_LENGTH = 64

# SQL-контракт adapter'а: значения передаются ТОЛЬКО bind-параметрами (%s).
# SQL_INSERT содержит placeholder, секрет — отдельный параметр (PS-19).
SQL_INSERT = (
    "INSERT INTO app.actor_context_keys "
    "(key_id, secret, max_ttl_seconds, enabled) "
    "VALUES (%s, %s, %s, %s)"
)
# Подтверждающий запрос НЕ читает колонку secret (DESIGN §4.1).
SQL_CONFIRM = (
    "SELECT key_id, max_ttl_seconds, enabled, created_at "
    "FROM app.actor_context_keys WHERE key_id = %s"
)
SQL_ENABLED_COUNT = (
    "SELECT count(*) FROM app.actor_context_keys "
    "WHERE enabled AND retired_at IS NULL"
)
SQL_SESSION_USER = "SELECT session_user, version()"


class ProvisionError(Exception):
    """Ожидаемый отказ provisioning (fail-closed, безопасный текст без секрета)."""

    def __init__(self, stage: str, message: str):
        super().__init__(message)
        self.stage = stage


def _connect(dsn: str):
    """Единая точка подключения; изолирована для тестового перехвата (PS-19)."""
    return psycopg.connect(dsn, autocommit=True)


def validate_key_id(key_id: str) -> str:
    """Fail-closed валидация формата key_id до любого доступа к БД/секрету."""
    if not key_id or len(key_id) > MAX_KEY_ID_LENGTH:
        raise ProvisionError(
            "key-id-validate",
            f"key_id length must be 1..{MAX_KEY_ID_LENGTH} characters")
    m = KEY_ID_RE.fullmatch(key_id)
    if not m:
        raise ProvisionError(
            "key-id-validate",
            "key_id must match 'tac-<yyyymm>-<env>-<N>' with "
            "env in dev|test|staging|production (runbook convention, "
            "W-2.1.0 DESIGN §4.1)")
    month = int(m.group(1)[4:])
    if not 1 <= month <= 12:
        raise ProvisionError(
            "key-id-validate", "key_id month component is out of range 01..12")
    return m.group(2)


def _check_secret_size(data: bytearray) -> None:
    n = len(data)
    if n < MIN_SECRET_BYTES:
        raise ProvisionError(
            "source-validate",
            f"secret is {n} bytes; contract requires >= {MIN_SECRET_BYTES} "
            "(TC-0103 CHECK octet_length(secret) >= 32)")
    if n > MAX_SECRET_BYTES:
        raise ProvisionError(
            "source-validate",
            f"secret is {n} bytes; adapter policy limit is "
            f"<= {MAX_SECRET_BYTES} bytes")


def _decode_hex_secret(text: str) -> bytearray:
    raw = "".join(text.split())          # допускаем переносы строк в hex-тексте
    if not re.fullmatch(r"[0-9a-fA-F]+", raw):
        raise ProvisionError(
            "source-validate",
            "secret source must be hex text "
            "(e.g. `openssl rand -hex 32`) unless --raw is given")
    if len(raw) % 2:
        raise ProvisionError("source-validate", "hex secret has odd length")
    data = bytearray(bytes.fromhex(raw))
    _check_secret_size(data)
    return data


def read_secret_from_stdin(raw: bool = False) -> bytearray:
    """Читает секрет из stdin (pipe). argv/env НЕ используются по построению."""
    if sys.stdin is None or sys.stdin.isatty():
        raise ProvisionError(
            "source-read",
            "stdin is a terminal — pipe the secret "
            "(e.g. `openssl rand -hex 32 | provision_tac_key.py …`) "
            "or use --secret-file")
    limit = (MAX_SECRET_BYTES + 32) if raw else (MAX_SECRET_BYTES * 2 + 32)
    data = sys.stdin.buffer.read(limit)
    if not data:
        raise ProvisionError("source-read", "stdin produced no bytes")
    if raw:
        out = bytearray(data)
        _check_secret_size(out)
        return out
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise ProvisionError(
            "source-validate", "stdin payload is not valid UTF-8 hex text "
            "(pass --raw for raw byte secrets)")
    return _decode_hex_secret(text)


def read_secret_from_file(path: str, raw: bool = False) -> bytearray:
    """Читает секрет из файла; права файла обязаны быть 0600 (fail-closed)."""
    try:
        st = os.stat(path)
    except OSError as e:
        raise ProvisionError("source-read", f"secret file unreadable ({type(e).__name__})")
    if not stat.S_ISREG(st.st_mode):
        raise ProvisionError("source-read", "secret file is not a regular file")
    if st.st_mode & 0o077:
        raise ProvisionError(
            "source-read",
            f"secret file permissions must be 0600 "
            f"(got {oct(st.st_mode & 0o777)}) — refusing")
    limit = (MAX_SECRET_BYTES + 32) if raw else (MAX_SECRET_BYTES * 2 + 32)
    with open(path, "rb") as f:
        data = f.read(limit)
    if not data:
        raise ProvisionError("source-read", "secret file is empty")
    if raw:
        out = bytearray(data)
        _check_secret_size(out)
        return out
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise ProvisionError(
            "source-validate", "secret file is not valid UTF-8 hex text "
            "(pass --raw for raw byte secrets)")
    return _decode_hex_secret(text)


def provision(dsn: str, key_id: str, secret: bytearray, max_ttl_seconds: int):
    """Атомарный provision: INSERT + подтверждение в ОДНОЙ транзакции.

    Значение секрета передаётся bind-параметром psycopg; SQL-текст содержит
    только placeholder. Подтверждение — SELECT по key_id без колонки secret.
    Любая ошибка откатывает транзакцию (fail-closed, DESIGN §4.A).
    """
    env_component = validate_key_id(key_id)
    if not (MIN_TTL_SECONDS <= max_ttl_seconds <= MAX_TTL_SECONDS):
        raise ProvisionError(
            "ttl-validate",
            f"max_ttl_seconds must be in {MIN_TTL_SECONDS}..{MAX_TTL_SECONDS} "
            "(MR §2.2; TC-0103 CHECK)")
    secret_bytes = bytes(secret)
    conn = _connect(dsn)
    try:
        with conn.cursor() as cur:
            session_user, pg_version = cur.execute(SQL_SESSION_USER).fetchone()
        with conn.transaction():
            with conn.cursor() as cur:
                cur.execute(SQL_INSERT, (key_id, secret_bytes,
                                         max_ttl_seconds, True))
            with conn.cursor() as cur:
                row = cur.execute(SQL_CONFIRM, (key_id,)).fetchone()
            if row is None:                      # теоретически недостижимо
                raise ProvisionError(
                    "db-confirm",
                    "confirm SELECT did not find the inserted row — refusing")
            with conn.cursor() as cur:
                enabled_count = cur.execute(SQL_ENABLED_COUNT).fetchone()[0]
        return {
            "key_id": key_id,
            "max_ttl_seconds": max_ttl_seconds,
            "enabled": bool(row[2]),
            "created_at": row[3],
            "enabled_keys": int(enabled_count),
            "env_component": env_component,
            "session_user": session_user,
            "pg_version": pg_version,
        }
    finally:
        conn.close()


def _safe_user() -> str:
    try:
        return getpass.getuser()
    except Exception:
        return "unknown"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(
        description="W-2.1.1a TAC provisioning adapter (TC-0301): "
                    "parameterized INSERT into app.actor_context_keys; "
                    "secret via stdin or 0600 file; fail-closed.",
        allow_abbrev=False)
    ap.add_argument("--dsn", default=os.environ.get("TX_PROVISION_DSN"),
                    help="target DB DSN for the provisioning principal "
                         "(admin channel; NOT a TAC secret; "
                         "default: TX_PROVISION_DSN)")
    ap.add_argument("--key-id", required=True,
                    help="key_id 'tac-<yyyymm>-<env>-<N>'")
    ap.add_argument("--max-ttl", type=int, default=DEFAULT_TTL_SECONDS,
                    help=f"max_ttl_seconds "
                         f"({MIN_TTL_SECONDS}..{MAX_TTL_SECONDS}, "
                         f"default {DEFAULT_TTL_SECONDS})")
    ap.add_argument("--secret-file", default=None,
                    help="protected source: file with 0600 permissions "
                         "(default source: stdin)")
    ap.add_argument("--raw", action="store_true",
                    help="secret source carries raw bytes instead of hex text")
    ap.add_argument("--env", dest="env_label", default=None,
                    choices=["dev", "test", "staging", "production"],
                    help="environment label for the protocol; must match the "
                         "key_id env component (D-02 mix-up guard)")
    ap.add_argument("--operator", default=None,
                    help="operator name for the runbook protocol")
    args = ap.parse_args(argv)

    if not args.dsn:
        print("usage: provision_tac_key.py --dsn <admin DSN> --key-id "
              "tac-<yyyymm>-<env>-<N>  (secret on stdin or --secret-file; "
              "or set TX_PROVISION_DSN)", file=sys.stderr)
        return 2

    operator = args.operator or _safe_user()
    secret = None
    try:
        # 1) валидация аргументов ДО чтения секрета и ДО доступа к БД
        env_component = validate_key_id(args.key_id)
        if args.env_label and args.env_label != env_component:
            raise ProvisionError(
                "key-id-validate",
                f"--env {args.env_label} does not match the key_id env "
                f"component '{env_component}' (D-02 inter-environment "
                "mix-up guard)")
        if not (MIN_TTL_SECONDS <= args.max_ttl <= MAX_TTL_SECONDS):
            raise ProvisionError(
                "ttl-validate",
                f"--max-ttl must be in {MIN_TTL_SECONDS}..{MAX_TTL_SECONDS} "
                "(MR §2.2; TC-0103 CHECK)")

        # 2) защищённый источник секрета (stdin или файл 0600)
        if args.secret_file:
            secret = read_secret_from_file(args.secret_file, args.raw)
            source = "file:0600"
        else:
            secret = read_secret_from_stdin(args.raw)
            source = "stdin"
        print(f"[provision-tac-key] step=source-read source={source} "
              f"secret_bytes={len(secret)}", flush=True)

        # 3) атомарный INSERT + подтверждение (bind-параметры, fail-closed)
        result = provision(args.dsn, args.key_id, secret, args.max_ttl)

        # 4) протокол операции — БЕЗ значения секрета (значение не печатается;
        #    закрытое хранение протокола — OD-02)
        print("[provision-tac-key] result=SUCCESS "
              f"key_id={result['key_id']} "
              f"max_ttl_seconds={result['max_ttl_seconds']} "
              f"enabled={str(result['enabled']).lower()} "
              f"enabled_keys={result['enabled_keys']} "
              f"env={result['env_component']} operator={operator} "
              f"session_user={result['session_user']} "
              f"created_at={result['created_at'].isoformat()} "
              f"pg_version=\"{result['pg_version']}\"", flush=True)
        return 0
    except ProvisionError as e:
        print(f"[provision-tac-key] result=FAILED stage={e.stage} "
              f"reason={e}", file=sys.stderr, flush=True)
        return 1
    except psycopg.OperationalError as e:
        print(f"[provision-tac-key] result=FAILED stage=db-connect "
              f"reason=database unavailable "
              f"({type(e).__name__}, sqlstate="
              f"{getattr(e, 'sqlstate', None)})", file=sys.stderr, flush=True)
        return 1
    except psycopg.Error as e:
        # Сообщение сервера не содержит значений bind-параметров; печатаем
        # только класс ошибки, SQLSTATE и diag-текст (без секрета).
        msg = (getattr(getattr(e, "diag", None), "message_primary", None)
               or str(e))
        print(f"[provision-tac-key] result=FAILED stage=db "
              f"reason=psycopg {type(e).__name__} "
              f"sqlstate={getattr(e, 'sqlstate', None)}: {msg}",
              file=sys.stderr, flush=True)
        return 1
    finally:
        # Best effort очистка значения секрета в памяти процесса.
        if secret is not None:
            for i in range(len(secret)):
                secret[i] = 0
            del secret


if __name__ == "__main__":
    sys.exit(main())
