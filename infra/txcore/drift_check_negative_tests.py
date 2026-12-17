#!/usr/bin/env python3
"""W-1 R1 — обязательные негативные тесты безопасности drift-check (7 сценариев).

Каждый сценарий проверяет ФАКТИЧЕСКОЕ поведение `drift_check.py`
(subprocess-запуски на РЕАЛЬНЫХ тестовых кластерах), а не строки SQL:

  NEG-DRIFT-01  target и reference DSN указывают на один кластер → FAIL
                CLOSED до создания эталона; никакая эталонная БД не создана;
  NEG-DRIFT-02  target DSN указывает на production-like окружение (нелокальный
                хост) → FAIL CLOSED до любых операций и сетевых обращений;
  NEG-DRIFT-03  эталонная БД уже существует, но НЕ принадлежит текущему запуску
                (нет/чужой ownership-маркер) → отказ; БД НЕ удаляется;
  NEG-DRIFT-04  эталонная БД принадлежит текущему запуску (маркер совпадает) →
                безопасная очистка ТОЛЬКО в изолированном reference-кластере;
                сторонние БД кластера не затронуты;
  NEG-DRIFT-05  недостаточно прав на target (CONNECT отозван) →
                диагностический FAIL; состояние кластера неизменно (никаких
                попыток повысить привилегии: роли/атрибуты/БД не изменены);
  NEG-DRIFT-06  ошибка подключения к target (закрытый порт) → никаких
                destructive-операций: reference-кластер не тронут;
  NEG-DRIFT-07  пароли и секреты отсутствуют во всех выводах (stdout/stderr/
                json/report) во всех сценариях, включая DSN с секретом.

Окружение (оба кластера — ТЕСТОВЫЕ, разные кластеры PostgreSQL):
  TX_NEG_TARGET_ADMIN  (обязательно) admin-DSN целевого кластера
                       (maintenance-БД, например postgres);
  TX_NEG_REF_ADMIN     (обязательно) admin-DSN ИЗОЛИРОВАННОГО
                       reference-кластера.

Production затронут быть не может: drift-check работает на target строго
read-only, а production-like DSN по умолчанию отвергается (NEG-DRIFT-02).
"""
from __future__ import annotations

import os
import subprocess
import sys
import time

import psycopg

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from drift_check import derive_ref_token, redact  # noqa: E402

DRIFT = os.path.join(HERE, "drift_check.py")
RUNNER = os.path.join(HERE, "migrate.py")

TARGET_ADMIN = os.environ.get("TX_NEG_TARGET_ADMIN")
REF_ADMIN = os.environ.get("TX_NEG_REF_ADMIN")

CLOSED_PORT = 59999
SECRET = "Neg7-Secret-PW-8f31"

CAPTURED: list[tuple[str, str, str]] = []      # (label, stdout, stderr)


class T:
    def __init__(self):
        self.rows, self.log = [], []

    def add(self, tid, desc, expected, actual):
        strict = str(expected) == str(actual)
        self.rows.append((tid, strict))
        self.log.append(f"[{'PASS' if strict else 'FAIL'}] {tid}: {desc} | "
                        f"expected={expected} | actual={actual}")
        return strict

    @property
    def passed(self):
        return sum(1 for _, ok in self.rows if ok)

    @property
    def failed(self):
        return sum(1 for _, ok in self.rows if not ok)


def dsn_for(admin_dsn, dbname=None, user=None, password=None, host=None,
            port=None):
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    p = dict(conninfo_to_dict(admin_dsn))
    if dbname is not None:
        p["dbname"] = dbname
    if user is not None:
        p["user"] = user
    if password is not None:
        p["password"] = password
    if host is not None:
        p["host"] = host
    if port is not None:
        p["port"] = int(port)
    return make_conninfo(**p)


def admin_execute(dsn, sql, params=None):
    c = psycopg.connect(dsn, autocommit=True)
    try:
        cur = c.execute(sql, params)
        try:
            return cur.fetchall()
        except psycopg.ProgrammingError:      # DDL without a result set
            return []
    finally:
        c.close()


def db_list(dsn):
    return {r[0] for r in admin_execute(dsn, "SELECT datname FROM pg_database")}


def drift_leftovers(dsn):
    return sorted(d for d in db_list(dsn) if d.startswith("w1drift"))


def role_fingerprint(dsn):
    return admin_execute(
        dsn,
        "SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, "
        "rolreplication, rolbypassrls FROM pg_roles ORDER BY rolname")


def run_cli(label, target, ref_admin=None, extra_env=None, json_path=None,
            report_path=None, timeout=900):
    cmd = [sys.executable, DRIFT, "--target", target]
    if ref_admin:
        cmd += ["--build-reference", "--reference-admin-dsn", ref_admin]
    if json_path:
        cmd += ["--json", json_path]
    if report_path:
        cmd += ["--report", report_path]
    env = dict(os.environ)
    env.pop("TX_DRIFT_REF_DBNAME", None)
    if extra_env:
        env.update(extra_env)
    started = time.time()
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                       cwd=HERE, env=env)
    CAPTURED.append((label, p.stdout, p.stderr))
    print(f"---- {label}: rc={p.returncode} ({time.time() - started:.1f}s) ----")
    print(redact(p.stdout).rstrip())
    if p.stderr.strip():
        print("[stderr]", redact(p.stderr).rstrip())
    return p


def drop_create(dsn, dbname):
    admin_execute(dsn, f'DROP DATABASE IF EXISTS "{dbname}" WITH (FORCE)')
    admin_execute(dsn, f'CREATE DATABASE "{dbname}"')


def main():
    t = T()
    if not TARGET_ADMIN or not REF_ADMIN:
        print("usage: TX_NEG_TARGET_ADMIN=<target admin DSN> "
              "TX_NEG_REF_ADMIN=<reference admin DSN> python3 "
              "infra/txcore/drift_check_negative_tests.py", file=sys.stderr)
        return 2

    tgt_sysid = admin_execute(TARGET_ADMIN,
                              "SELECT system_identifier FROM pg_control_system()")[0][0]
    ref_sysid = admin_execute(REF_ADMIN,
                              "SELECT system_identifier FROM pg_control_system()")[0][0]
    if tgt_sysid == ref_sysid:
        print("environment error: TX_NEG_TARGET_ADMIN and TX_NEG_REF_ADMIN "
              "must point to DIFFERENT clusters (isolated reference is the "
              "point of the R1 security model)", file=sys.stderr)
        return 2
    print(f"negative drift-check tests: target cluster sysid "
          f"{tgt_sysid}, reference cluster sysid {ref_sysid} (isolated)")

    # ---- NEG-DRIFT-02: production-like target => FAIL CLOSED (pre-connect)
    ref_before = db_list(REF_ADMIN)
    started = time.time()
    p = run_cli("neg-02-prodlike",
                f"postgresql://neguser:negpass@drift-prod-example.invalid:5432/aiws",
                ref_admin=REF_ADMIN)
    elapsed = time.time() - started
    t.add("NEG-DRIFT-02", "production-like target DSN => FAIL CLOSED до "
          "подключения (быстро, без сети); reference-кластер не тронут",
          (1, True, True, True),
          (p.returncode, "FAIL CLOSED" in p.stdout,
           "production-like" in p.stdout, elapsed < 30.0))
    t.add("NEG-DRIFT-02b", "reference-кластер не изменился (нет сетевых "
          "обращений и операций)",
          (sorted(ref_before), []), (sorted(db_list(REF_ADMIN)),
                                      drift_leftovers(REF_ADMIN)))

    # ---- NEG-DRIFT-01: target and reference on the SAME cluster
    tgt_before = db_list(TARGET_ADMIN)
    p = run_cli("neg-01-same-cluster",
                dsn_for(TARGET_ADMIN, dbname="postgres"),
                ref_admin=TARGET_ADMIN)
    t.add("NEG-DRIFT-01", "target и reference DSN на одном кластере => FAIL "
          "CLOSED (system_identifier), эталонная БД не создана",
          (1, True, True, True),
          (p.returncode, "FAIL CLOSED" in p.stdout,
           "system_identifier" in p.stdout, tgt_before == db_list(TARGET_ADMIN)))

    # ---- NEG-DRIFT-06: target connection error => no destructive ops
    ref_before = db_list(REF_ADMIN)
    p = run_cli("neg-06-conn-error",
                f"postgresql://postgres@127.0.0.1:{CLOSED_PORT}/w1neg_target",
                ref_admin=REF_ADMIN)
    t.add("NEG-DRIFT-06", "недоступный target (закрытый порт) => "
          "диагностический FAIL CLOSED; reference-кластер не тронут "
          "(эталон не строился)",
          (1, True, True, sorted(ref_before)),
          (p.returncode, "FAIL CLOSED" in p.stdout,
           "cannot connect to the target" in p.stdout,
           sorted(db_list(REF_ADMIN))))

    # ---- clean migration-built target for the reference scenarios
    drop_create(TARGET_ADMIN, "w1neg_target")
    subprocess.run([sys.executable, RUNNER,
                    "--dsn", dsn_for(TARGET_ADMIN, dbname="w1neg_target")],
                   check=True, capture_output=True, text=True, cwd=HERE,
                   timeout=900)
    target_dsn = dsn_for(TARGET_ADMIN, dbname="w1neg_target")

    # ---- NEG-DRIFT-03: existing reference DB NOT owned by this run
    drop_create(REF_ADMIN, "w1neg_foreign")            # no ownership marker
    p = run_cli("neg-03-foreign-ref", target_dsn, ref_admin=REF_ADMIN,
                extra_env={"TX_DRIFT_REF_DBNAME": "w1neg_foreign"})
    t.add("NEG-DRIFT-03", "существующая эталонная БД без ownership-маркера "
          "=> отказ (not owned); БД НЕ удалена",
          (1, True, True, True),
          (p.returncode, "FAIL CLOSED" in p.stdout,
           "NOT owned by this run" in p.stdout,
           "w1neg_foreign" in db_list(REF_ADMIN)))

    # ---- NEG-DRIFT-04: owned reference DB => safe cleanup, bystanders intact
    drop_create(REF_ADMIN, "w1neg_owned")
    admin_execute(REF_ADMIN, f'ALTER DATABASE w1neg_owned SET '
                  f'app.w1_drift_ref_token = \'{derive_ref_token(ref_sysid, "w1neg_owned")}\'')
    drop_create(REF_ADMIN, "w1neg_bystander")          # must never be touched
    p = run_cli("neg-04-owned-ref", target_dsn, ref_admin=REF_ADMIN,
                extra_env={"TX_DRIFT_REF_DBNAME": "w1neg_owned"})
    t.add("NEG-DRIFT-04", "эталонная БД с корректным маркером => безопасное "
          "пересоздание и очистка ТОЛЬКО в изолированном reference-кластере; "
          "чужая БД (bystander) не тронута; прогон завершился PASS (чистая цель)",
          (0, True, False, True, True),
          (p.returncode, "PASS" in p.stdout,
           "w1neg_owned" in db_list(REF_ADMIN),
           "w1neg_bystander" in db_list(REF_ADMIN),
           drift_leftovers(REF_ADMIN) == []))

    # ---- NEG-DRIFT-05: insufficient rights on target => diagnostic FAIL
    admin_execute(TARGET_ADMIN, "DROP ROLE IF EXISTS w1neg_ro")
    admin_execute(TARGET_ADMIN, "CREATE ROLE w1neg_ro LOGIN")
    drop_create(TARGET_ADMIN, "w1neg_denied")
    admin_execute(TARGET_ADMIN,
                  "REVOKE CONNECT ON DATABASE w1neg_denied FROM PUBLIC")
    roles_before = role_fingerprint(TARGET_ADMIN)
    ref_before = db_list(REF_ADMIN)
    p = run_cli("neg-05-no-rights",
                dsn_for(TARGET_ADMIN, dbname="w1neg_denied", user="w1neg_ro"),
                ref_admin=REF_ADMIN)
    t.add("NEG-DRIFT-05", "недостаточно прав на target (CONNECT отозван) => "
          "диагностический FAIL CLOSED; состояние кластера неизменно "
          "(роли/атрибуты не тронуты — никаких попыток повышения привилегий); "
          "reference-кластер не тронут",
          (1, True, True, roles_before, sorted(ref_before)),
          (p.returncode, "FAIL CLOSED" in p.stdout,
           "cannot connect to the target" in p.stdout,
           role_fingerprint(TARGET_ADMIN), sorted(db_list(REF_ADMIN))))

    # ---- NEG-DRIFT-07: no secrets in any log/report
    secret_target = dsn_for(TARGET_ADMIN, dbname="w1neg_target",
                            user="postgres", password=SECRET)
    json_pass = os.path.join(HERE, "w1neg-drift-pass.json")
    report_pass = os.path.join(HERE, "w1neg-drift-pass.txt")
    p_pass = run_cli("neg-07-secret-pass", secret_target, ref_admin=REF_ADMIN,
                     json_path=json_pass, report_path=report_pass)
    p_prod = run_cli("neg-07-secret-prodlike",
                     f"postgresql://neguser:{SECRET}@drift-prod-example.invalid:5432/aiws",
                     ref_admin=REF_ADMIN)
    p_same = run_cli("neg-07-secret-same-cluster", secret_target,
                     ref_admin=TARGET_ADMIN)
    file_texts = []
    for path in (json_pass, report_pass):
        if os.path.exists(path):
            file_texts.append(open(path, encoding="utf-8").read())
            os.remove(path)
    leaked_outputs = [
        label for label, out, err in CAPTURED
        if SECRET in out or SECRET in err or "password" in out.lower()]
    leaked_files = [text for text in file_texts if SECRET in text]
    dsn_echoed = any(secret_target in out for _, out, _ in CAPTURED)
    t.add("NEG-DRIFT-07", "пароль из DSN отсутствует во всех stdout/stderr/"
          "json/report всех сценариев; DSN не выводится; PASS-прогон по "
          "секретному DSN валиден",
          (0, True, [], [], False),
          (p_pass.returncode, "PASS" in p_pass.stdout, leaked_outputs,
           leaked_files, dsn_echoed))

    # ---- hygiene: nothing left behind on either cluster
    for db in ("w1neg_target", "w1neg_foreign", "w1neg_owned",
               "w1neg_bystander", "w1neg_denied"):
        admin_execute(TARGET_ADMIN, f'DROP DATABASE IF EXISTS "{db}" '
                      "WITH (FORCE)") if db in db_list(TARGET_ADMIN) else None
        admin_execute(REF_ADMIN, f'DROP DATABASE IF EXISTS "{db}" '
                      "WITH (FORCE)") if db in db_list(REF_ADMIN) else None
    admin_execute(TARGET_ADMIN, "DROP ROLE IF EXISTS w1neg_ro")
    t.add("NEG-DRIFT-HYGIENE", "после прогона на обоих кластерах не осталось "
          "w1drift-эталонов и w1neg-объектов",
          ([], []),
          (drift_leftovers(REF_ADMIN),
           sorted(d for d in db_list(TARGET_ADMIN) | db_list(REF_ADMIN)
                  if d.startswith("w1neg"))))

    print(f"\ndrift-check negative tests: {t.passed} PASS / {t.failed} FAIL "
          f"of {len(t.rows)}")
    for line in t.log:
        print(line)
    if t.failed:
        return 1
    print("\nALL NEGATIVE DRIFT TESTS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
