#!/usr/bin/env python3
"""Root-owned provider-neutral Ubuntu Server attestor for OFQ-1."""
from __future__ import annotations
import argparse, hashlib, hmac, json, os, secrets, sqlite3, stat, sys, time
from pathlib import Path
import psycopg
from psycopg.conninfo import conninfo_to_dict
from ofq1_corrective_wave import WaveError, _attestor_issue_proof, apply_wave

CONFIG=Path("/etc/var3-qwen/ofq1-targets.json")
STATE=Path("/var/lib/var3-qwen/ofq1-attestor.sqlite3")
KEY=Path("/etc/var3-qwen/ofq1-attestor.key")
INCARNATION=Path("/etc/var3-qwen/host-incarnation")

def secure_file(path):
    st=path.lstat()
    if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or stat.S_IMODE(st.st_mode)&0o077:
        raise WaveError(f"file must be root-owned regular file mode 0600 or stricter: {path}")
    return path.read_bytes()

def secure_trust_file(path):
    st=path.lstat()
    if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or stat.S_IMODE(st.st_mode)&0o022:
        raise WaveError(f"TLS trust file must be root-owned and not group/world writable: {path}")
    return path.read_bytes()

def load_registry(path):
    raw=secure_file(path)
    try: data=json.loads(raw)
    except (UnicodeDecodeError,json.JSONDecodeError): raise WaveError("invalid target registry JSON") from None
    if data.get("schema")!="var3-ofq1-target-registry/v1" or not isinstance(data.get("targets"),dict):
        raise WaveError("unsupported target registry schema")
    return data,hashlib.sha256(raw).hexdigest()

def challenge_store(path):
    st=path.parent.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid!=0 or stat.S_IMODE(st.st_mode)&0o022:
        raise WaveError("challenge state directory must be root-owned and not group/world writable")
    if path.exists():
        st=path.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or stat.S_IMODE(st.st_mode)&0o077:
            raise WaveError("challenge database must be root-owned mode 0600")
    db=sqlite3.connect(path)
    os.chmod(path,0o600)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=FULL")
    db.execute("""CREATE TABLE IF NOT EXISTS challenges(
      challenge_id TEXT PRIMARY KEY,target_id TEXT NOT NULL,registry_revision TEXT NOT NULL,
      issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER)""")
    db.commit()
    return db

def consume_challenge(db,target,revision):
    now=int(time.time()); challenge=secrets.token_hex(32)
    db.execute("INSERT INTO challenges VALUES(?,?,?,?,?,NULL)",(challenge,target,revision,now,now+60))
    db.commit()
    cur=db.execute("UPDATE challenges SET consumed_at=? WHERE challenge_id=? AND consumed_at IS NULL AND expires_at>=?",
                   (now,challenge,now)); db.commit()
    if cur.rowcount!=1: raise WaveError("one-use challenge consumption failed")
    return challenge

def _require_postgresql_tls(conn):
    """Verify TLS from PostgreSQL's backend view, not a version-specific ConnInfo field."""
    row = conn.execute(
        "SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid = pg_catalog.pg_backend_pid()"
    ).fetchone()
    if row is None or row[0] is not True:
        raise WaveError("PostgreSQL TLS is mandatory or could not be verified")


def run_target(target_id,config=CONFIG,state=STATE,key_path=KEY,incarnation_path=INCARNATION):
    if os.geteuid()!=0: raise WaveError("root privileges required")
    registry,revision=load_registry(config); target=registry["targets"].get(target_id)
    if not isinstance(target,dict): raise WaveError("target is not enrolled")
    if target.get("environment") not in {"dev","test"}: raise WaveError("stage/prod targets are fail-closed")
    dsn=secure_file(Path(target["dsn_file"])).decode().strip()
    conninfo=conninfo_to_dict(dsn)
    if conninfo.get("sslmode")!="verify-full" or conninfo.get("host")!=target.get("tls_server_name"):
        raise WaveError("registered DSN host must match TLS server name and enforce sslmode=verify-full")
    if not conninfo.get("host") or not conninfo.get("sslrootcert"):
        raise WaveError("direct TCP TLS and an explicit owner-controlled sslrootcert are mandatory")
    secure_trust_file(Path(conninfo["sslrootcert"]))
    machine_id=Path("/etc/machine-id").read_text().strip()
    incarnation=secure_file(incarnation_path).decode().strip()
    if len(machine_id)!=32 or any(ch not in "0123456789abcdef" for ch in machine_id.lower()): raise WaveError("host machine-id is invalid")
    if len(incarnation)<32 or any(ch not in "0123456789abcdef-" for ch in incarnation): raise WaveError("host enrollment incarnation is invalid")
    os.umask(0o077)
    key=secure_file(key_path)
    if len(key)!=32: raise WaveError("attestor HMAC key must be exactly 32 random bytes")
    db=challenge_store(state)
    try: challenge=consume_challenge(db,target_id,revision)
    finally: db.close()
    # Agent owns the connection continuously through observation, DDL and verification.
    with psycopg.connect(dsn,autocommit=True,connect_timeout=5) as conn:
        _require_postgresql_tls(conn)
        echoed=conn.execute("SELECT %s::text,pg_backend_pid()",(challenge,)).fetchone()
        facts=conn.execute("""SELECT current_database(),session_user,current_user,
          current_setting('server_version_num')::int,pg_backend_pid(),
          inet_server_addr()::text,pg_postmaster_start_time()""").fetchone()
        if echoed[0]!=challenge or echoed[1]!=facts[4]: raise WaveError("challenge/backend binding failed")
        if facts[0]!=target.get("database") or facts[1]!=target.get("login_role") or facts[1]!=facts[2]:
            raise WaveError("database/login principal differs from enrolled target")
        if facts[3]//10000 not in (16,17) or facts[5]!=target.get("server_address"):
            raise WaveError("PostgreSQL major/server address differs from registry")
        if target.get("tls_server_name") not in dsn: raise WaveError("TLS server name differs from registry")
        proof=_attestor_issue_proof(conn,target_id,revision)
        result=apply_wave(conn,proof)
        evidence={"schema":"var3-ofq1-attestation/v1","target_id":target_id,
          "registry_revision":revision,"host_machine_id_sha256":hashlib.sha256(machine_id.encode()).hexdigest(),
          "host_incarnation":incarnation,"challenge_id":challenge,"database":facts[0],
          "login_role":facts[1],"backend_pid":facts[4],"server_address":facts[5],
          "postmaster_start":facts[6].isoformat(),"postgres_major":facts[3]//10000,"operation":result}
        payload=json.dumps(evidence,sort_keys=True,separators=(",",":")).encode()
        evidence["hmac_sha256"]=hmac.new(key,payload,hashlib.sha256).hexdigest()
        return evidence

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--target",required=True)
    p.add_argument("--config",type=Path,default=CONFIG); p.add_argument("--state",type=Path,default=STATE)
    p.add_argument("--key",type=Path,default=KEY); p.add_argument("--incarnation",type=Path,default=INCARNATION)
    a=p.parse_args()
    try: result=run_target(a.target,a.config,a.state,a.key,a.incarnation)
    except (WaveError,OSError,psycopg.Error,sqlite3.Error,KeyError) as e:
        print(f"STOP: {type(e).__name__}: {e}",file=sys.stderr); return 2
    print(json.dumps(result,sort_keys=True,indent=2)); return 0
if __name__=="__main__": raise SystemExit(main())
