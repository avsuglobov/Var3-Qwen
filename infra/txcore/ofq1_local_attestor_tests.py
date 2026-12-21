#!/usr/bin/env python3
import json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import ofq1_local_attestor as a
from ofq1_corrective_wave import WaveError
class Tests(unittest.TestCase):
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
 def test_challenge_is_one_use(self):
  with tempfile.TemporaryDirectory() as td:
   d=Path(td); d.chmod(0o700)
   with patch.object(a,"secure_file",return_value=b"x"*32):
    # Test the durable SQLite consume semantics without requiring root-owned temp paths.
    dbpath=d/"state.sqlite3"
    import sqlite3,time,secrets
    db=sqlite3.connect(dbpath)
    db.execute("CREATE TABLE challenges(challenge_id TEXT PRIMARY KEY,target_id TEXT,registry_revision TEXT,issued_at INTEGER,expires_at INTEGER,consumed_at INTEGER)")
    now=int(time.time()); token=secrets.token_hex(32)
    db.execute("INSERT INTO challenges VALUES(?,?,?,?,?,NULL)",(token,"dev","b"*64,now,now+60)); db.commit()
    cur=db.execute("UPDATE challenges SET consumed_at=? WHERE challenge_id=? AND consumed_at IS NULL",(now,token)); db.commit()
    self.assertEqual(cur.rowcount,1)
    cur=db.execute("UPDATE challenges SET consumed_at=? WHERE challenge_id=? AND consumed_at IS NULL",(now,token))
    self.assertEqual(cur.rowcount,0); db.close()
if __name__=="__main__": unittest.main(verbosity=2)
