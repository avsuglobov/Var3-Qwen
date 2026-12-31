import csv,importlib.util,os,tempfile,unittest,zipfile
from pathlib import Path
from PIL import Image
SCRIPT=Path(__file__).parents[1]/"scripts"/"visual-audit.py"
spec=importlib.util.spec_from_file_location("visual_audit",SCRIPT); va=importlib.util.module_from_spec(spec); spec.loader.exec_module(va)
class VisualAuditTests(unittest.TestCase):
 def artifact(self,root,dark=True,unsafe=False):
  root.mkdir(parents=True,exist_ok=True); rows=[]
  for theme,nn in (("light","001"),("dark","002")):
   if theme=="dark" and not dark: continue
   rows.append({"file":f"screens/{theme}/overview/{nn}-overview--d390--admin--A.png","section":"overview","name":"overview","theme":theme,"size":"d390","role":"admin","env":"A","axe":"[]","overflow":""})
  with (root/"manifest.csv").open("w",encoding="utf-8-sig",newline="") as f:
   w=csv.DictWriter(f,fieldnames=list(rows[0]),delimiter=";"); w.writeheader(); w.writerows(rows)
  img=root/"tmp"/"pairs"/"overview"/"001-overview--d390--admin--A.png"; img.parent.mkdir(parents=True); Image.new("RGB",(80,40),(255,255,255)).save(img)
  with zipfile.ZipFile(root/"aiws-audit-pairs.zip","w") as z:
   z.writestr("../escape.png",b"bad") if unsafe else z.write(img,"pairs/overview/"+img.name)
  return root
 def test_inventory_accepts_pair(self):
  with tempfile.TemporaryDirectory() as t:
   x=va.inventory("pg16",self.artifact(Path(t)/"a"),Path(t)/"work",1); self.assertEqual(len(x["pair_images"]),1)
 def test_missing_theme_fails_closed(self):
  with tempfile.TemporaryDirectory() as t:
   with self.assertRaisesRegex(ValueError,"complete Light/Dark"): va.inventory("pg16",self.artifact(Path(t)/"a",False),Path(t)/"work",1)
 def test_zip_path_traversal_rejected(self):
  with tempfile.TemporaryDirectory() as t:
   with self.assertRaisesRegex(ValueError,"unsafe archive path"): va.extract(self.artifact(Path(t)/"a",unsafe=True),Path(t)/"work")
 def test_identical_pg_images_have_zero_diff(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t); a=va.inventory("pg16",self.artifact(root/"a"),root/"work",1); b=va.inventory("pg17",self.artifact(root/"b"),root/"work",1); c=va.compare(a,b,root/"out")
   self.assertEqual(len(c),2); self.assertTrue(all(x["identical_pair_file"] and x["ssim_global_approx"]==1 for x in c))
 def test_unpaired_manifest_missing_file_is_explicit_null(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t)/"a"; self.artifact(root)
   manifest=root/"manifest.csv"
   with manifest.open(encoding="utf-8-sig",newline="") as f: rows=list(csv.DictReader(f,delimiter=";"))
   orphan=dict(rows[0]); orphan.update({"name":"orphan","theme":"light","file":""})
   rows.append(orphan)
   with manifest.open("w",encoding="utf-8-sig",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]),delimiter=";"); w.writeheader(); w.writerows(rows)
   inv=va.inventory("pg16",root,Path(t)/"work",1)
   self.assertEqual(inv["unpaired_manifest_groups"][0]["files"],[None])
 def test_title_normalization_merges_unicode_case_punctuation_and_whitespace(self):
  self.assertEqual(va.normalize_finding_title("  ＭENU—FOCUS!!  "), "menu focus")
  self.assertEqual(va.normalize_finding_title("Menu   Focus"), "menu focus")
 def test_ai_review_requires_secret(self):
  with tempfile.TemporaryDirectory() as t:
   old=os.environ.get("OPENAI_API_KEY"); os.environ["OPENAI_API_KEY"]=""
   try:
    with self.assertRaisesRegex(ValueError,"OPENAI_API_KEY"): va.ai_review([{"database":"pg16","pair_images":[]}],Path(t),60)
   finally:
    if old is None: os.environ.pop("OPENAI_API_KEY",None)
    else: os.environ["OPENAI_API_KEY"]=old
if __name__=="__main__": unittest.main()
