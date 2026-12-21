#!/usr/bin/env python3
import json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import ofq1_local_attestor as a
import ofq1_corrective_wave as wave
from ofq1_corrective_wave import WaveError
class Tests(unittest.TestCase):
 def test_tls_verification_uses_pg_stat_ssl(self):
  class Result:
   def __init__(self,row): self.row=row
   def fetchone(self): return self.row
  class Connection:
   def __init__(self,row): self.row=row; self.query=None
   def execute(self,query): self.query=query; return Result(self.row)
  conn=Connection((True,)); a._require_postgresql_tls(conn)
  self.assertIn("pg_stat_ssl",conn.query)
  with self.assertRaisesRegex(WaveError,"TLS is mandatory"):
   a._require_postgresql_tls(Connection((False,)))
  with self.assertRaisesRegex(WaveError,"TLS is mandatory"):
   a._require_postgresql_tls(Connection(None))
 def test_invalid_registry_schema_fails_closed(self):
  with patch.object(a,"secure_file",return_value=b'{"schema":"bad","targets":{}}'):
   with self.assertRaises(WaveError): a.load_registry(Path("/unused"))
 def test_registry_revision_is_content_hash(self):
  raw=json.dumps({"schema":"var3-ofq1-target-registry/v1","targets":{}},separators=(",",":")).encode()
  with patch.object(a,"secure_file",return_value=raw):
   _,rev=a.load_registry(Path("/unused"))
  self.assertEqual(len(rev),64)
 def test_unknown_target_fails_closed(self):
  with patch.object(a.os,"geteuid",return_value=0),patch.object(a,"load_registry",return_value=({"targets":{}}, "a"*64)):
   with self.assertRaisesRegex(WaveError,"not enrolled"): a.run_target("missing")
 def test_host_proof_cannot_bypass_missing_external_gates(self):
  class Info:
   dbname="ofq1-test"
  class Connection:
   info=Info()
  connection=Connection()
  with patch.object(wave.os,"geteuid",return_value=0):
   proof=wave._attestor_issue_proof(connection,"dev-target","a"*64)
   with self.assertRaisesRegex(WaveError,"external approval/audit/hold gate"):
    wave.apply_wave(connection,proof)
 def test_challenge_is_one_use(self):
  with tempfile.TemporaryDirectory() as td:
   d=Path(td); d.chmod(0o700)
   with patch.object(a,"secure_file",return_value=b"x"*32):
    # Test the durable SQLite consume semantics without requiring root-owned temp paths.
    dbpath=d/"state.sqlite3"
    import sqlite3,time,secrets
    db=sqlite3.connect(dbpath)
    db.execute("CREATE TABLE challenges(challenge_id TEXT PRIMARY KEY,target_id TEXT,registry_revision TEXT,issued_at INTEGER,expires_at INTEGER,consumed_at INTEGER)")
    token=a.consume_challenge(db,"dev","b"*64)
    row=db.execute("SELECT consumed_at FROM challenges WHERE challenge_id=?",(token,)).fetchone()
    self.assertIsNotNone(row[0])
    now=int(time.time())
    cur=db.execute("UPDATE challenges SET consumed_at=? WHERE challenge_id=? AND consumed_at IS NULL",(now,token))
    self.assertEqual(cur.rowcount,0); db.close()
if __name__=="__main__": unittest.main(verbosity=2)
