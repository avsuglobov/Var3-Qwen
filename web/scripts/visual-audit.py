#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Evidence-first AI Visual Audit for PG16/PG17 Light/Dark screenshot-pair artifacts."""
import argparse, base64, csv, hashlib, html, json, os, sys, urllib.request, zipfile, math
from collections import Counter, defaultdict
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat
import numpy as np
import unicodedata
VERSION="1.0.0"
CATEGORIES={"layout","typography","spacing","color","component","responsive","dark-mode","visual-hierarchy","consistency","polish"}
SEVERITIES={"critical","major","minor","informational"}

def digest(path):
 h=hashlib.sha256()
 with Path(path).open("rb") as f:
  for c in iter(lambda:f.read(1024*1024),b""): h.update(c)
 return h.hexdigest()

def manifest(root):
 p=Path(root)/"manifest.csv"
 if not p.is_file(): raise ValueError(f"manifest.csv missing: {root}")
 with p.open(encoding="utf-8-sig",newline="") as f: rows=list(csv.DictReader(f,delimiter=";"))
 need={"file","section","name","theme","size","role","env"}
 if not rows or not need.issubset(rows[0]): raise ValueError("manifest.csv missing required columns")
 return rows

def extract(root,dest):
 archives=list(Path(root).rglob("aiws-audit-pairs.zip"))
 if archives:
  target=Path(dest)/"pairs-extracted"; target.mkdir(parents=True,exist_ok=True)
  with zipfile.ZipFile(archives[0]) as z:
   bad=z.testzip()
   if bad: raise ValueError(f"corrupt archive member: {bad}")
   for info in z.infolist():
    p=Path(info.filename)
    if p.is_absolute() or ".." in p.parts or "\\" in info.filename: raise ValueError(f"unsafe archive path: {info.filename}")
    if ((info.external_attr>>16)&0o170000)==0o120000: raise ValueError("archive symlink rejected")
   z.extractall(target)
  return target
 if list(Path(root).rglob("*.png")): return Path(root)
 raise ValueError(f"no pair archive or PNGs under {root}")

def normalize_finding_title(value):
 """Canonical comparison key: Unicode compatibility form, casefold, punctuation and whitespace."""
 normalized=unicodedata.normalize("NFKC",str(value or "")).casefold()
 normalized="".join(" " if unicodedata.category(ch).startswith("P") else ch for ch in normalized)
 return " ".join(normalized.split())

def inventory(db,root,work,expected):
 rows=manifest(root); groups=defaultdict(dict)
 for r in rows:
  key=tuple(r[k] for k in ("section","name","size","role","env")); theme=r["theme"].lower()
  if theme in ("light","dark"):
   if theme in groups[key]: raise ValueError(f"duplicate {theme} row: {key}")
   groups[key][theme]=r
 complete={k:v for k,v in groups.items() if set(v)=={"light","dark"}}
 unpaired=[{"key":list(k),"themes":sorted(v),"files":[r.get("file") or None for r in v.values()]} for k,v in groups.items() if set(v)!={"light","dark"}]
 if len(complete)!=expected: raise ValueError(f"{db}: expected {expected} complete Light/Dark groups, found {len(complete)}")
 root_pairs=extract(root,Path(work)/db); files={}
 for p in root_pairs.rglob("*.png"):
  if p.name in files: raise ValueError(f"duplicate pair filename: {p.name}")
  files[p.name]=p
 if len(files)!=expected: raise ValueError(f"{db}: expected {expected} pair PNGs, found {len(files)}")
 records=[]
 for key,themes in sorted(complete.items()):
  name=Path(themes["light"]["file"].split(";")[0].strip()).name; p=files.get(name)
  if p is None: raise ValueError(f"{db}: paired image missing: {name}")
  with Image.open(p) as im: im.verify()
  with Image.open(p) as im: w,h,fmt=im.width,im.height,im.format
  if w<2 or h<2: raise ValueError(f"invalid dimensions: {p}")
  records.append({"section":key[0],"name":key[1],"viewport":key[2],"role":key[3],"environment":key[4],"filename":name,"path":str(p),"sha256":digest(p),"width":w,"height":h,"format":fmt,"light_manifest_file":themes["light"]["file"],"dark_manifest_file":themes["dark"]["file"],"light_axe":themes["light"].get("axe",""),"dark_axe":themes["dark"].get("axe",""),"light_overflow":themes["light"].get("overflow",""),"dark_overflow":themes["dark"].get("overflow","")})
 if len(records)!=expected: raise ValueError(f"{db}: inventory mismatch")
 return {"database":db,"manifest_rows":len(rows),"pair_images":records,"unpaired_manifest_groups":unpaired}

def font(size):
 for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf","/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"):
  try: return ImageFont.truetype(p,size)
  except OSError: pass
 return ImageFont.load_default()

def contact_sheets(inv,out):
 groups=defaultdict(list)
 for r in inv["pair_images"]: groups[r["section"]].append(r)
 outputs=[]
 for section,records in sorted(groups.items()):
  records.sort(key=lambda x:x["filename"])
  for page,start in enumerate(range(0,len(records),12),1):
   batch=records[start:start+12]; cols=3; rows=math.ceil(len(batch)/cols); tw,th,lh,gap=360,210,30,14
   canvas=Image.new("RGB",(cols*(tw+gap)+gap,rows*(th+lh+gap)+gap),"#f2f3f5"); draw=ImageDraw.Draw(canvas)
   for i,r in enumerate(batch):
    x=gap+(i%cols)*(tw+gap); y=gap+(i//cols)*(th+lh+gap); draw.text((x,y),f"{start+i+1:03d} {r['filename']}",fill="#111827",font=font(12))
    with Image.open(r["path"]) as im:
     im=im.convert("RGB"); im.thumbnail((tw,th),Image.Resampling.LANCZOS); canvas.paste(im,(x+(tw-im.width)//2,y+lh+(th-im.height)//2))
   p=Path(out)/"contact-sheets"/f"{inv['database']}-{section}-{page:02d}.jpg"; p.parent.mkdir(parents=True,exist_ok=True); canvas.save(p,quality=86,optimize=True); outputs.append(str(p.relative_to(out)))
 return outputs

def ssim(a,b):
 x=np.asarray(a.resize((64,64),Image.Resampling.BILINEAR).convert("L"),dtype=np.float64); y=np.asarray(b.resize((64,64),Image.Resampling.BILINEAR).convert("L"),dtype=np.float64)
 mx,my=float(x.mean()),float(y.mean()); vx,vy=float(x.var(ddof=1)),float(y.var(ddof=1)); cov=float(((x-mx)*(y-my)).sum()/(x.size-1)); c1=(.01*255)**2; c2=(.03*255)**2
 return ((2*mx*my+c1)*(2*cov+c2))/((mx*mx+my*my+c1)*(vx+vy+c2))

def compare(a,b,out):
 aa={r["filename"]:r for r in a["pair_images"]}; bb={r["filename"]:r for r in b["pair_images"]}
 if set(aa)!=set(bb): raise ValueError("PG16/PG17 pair filenames differ")
 result=[]
 for name in sorted(aa):
  x,y=aa[name],bb[name]
  if (x["width"],x["height"])!=(y["width"],y["height"]): raise ValueError(f"PG dimensions differ: {name}")
  if x["sha256"]==y["sha256"]:
   for theme in ("light","dark"): result.append({"filename":name,"theme":theme,"pg16_sha256":x["sha256"],"pg17_sha256":y["sha256"],"identical_pair_file":True,"mae_0_255":0.0,"changed_pixel_ratio_gt12":0.0,"ssim_global_approx":1.0,"triage_threshold_exceeded":False})
   continue
  with Image.open(x["path"]) as ix, Image.open(y["path"]) as iy:
   for theme in ("light","dark"):
    mid=ix.width//2; cx=ix.crop((0,0,mid,ix.height)) if theme=="light" else ix.crop((mid,0,ix.width,ix.height)); cy=iy.crop((0,0,mid,iy.height)) if theme=="light" else iy.crop((mid,0,iy.width,iy.height))
    w=min(240,cx.width); h=max(1,round(cx.height*w/cx.width)); sx=cx.resize((w,h),Image.Resampling.BILINEAR); sy=cy.resize((w,h),Image.Resampling.BILINEAR); d=ImageChops.difference(sx,sy).convert("L")
    hist=d.histogram(); mae=ImageStat.Stat(d).mean[0]; changed=sum(hist[13:])/(w*h); score=ssim(cx,cy); flagged=changed>.01 or score<.985
    result.append({"filename":name,"theme":theme,"pg16_sha256":x["sha256"],"pg17_sha256":y["sha256"],"identical_pair_file":False,"mae_0_255":round(mae,4),"changed_pixel_ratio_gt12":round(changed,6),"ssim_global_approx":round(score,6),"triage_threshold_exceeded":flagged})
    if flagged:
     ddir=Path(out)/"diffs"; ddir.mkdir(parents=True,exist_ok=True); Image.blend(sx.convert("RGB"),sy.convert("RGB"),.5).save(ddir/f"{Path(name).stem}-{theme}-overlay.jpg",quality=88); ImageChops.difference(sx.convert("RGB"),sy.convert("RGB")).save(ddir/f"{Path(name).stem}-{theme}-diff.png")
    cx.close(); cy.close(); sx.close(); sy.close(); d.close()
 return result

SYSTEM="""You are a senior product designer performing a forensic visual UI review. Inspect the full-resolution composite screenshot: left half is LIGHT theme, right half is DARK theme. Report only visible defects; do not infer hidden behavior. Distinguish intentional theme differences from defects. Review layout, typography, spacing, color/contrast, component consistency, responsive behavior, dark-mode surfaces, visual hierarchy and polish. Do not equate small touch targets automatically with WCAG violations. Return JSON only. Bounding boxes are normalized to the whole image (0..1)."""
USER="""Review this screenshot pair at full resolution. Return JSON:
{"summary":"one concise sentence","findings":[{"category":"layout|typography|spacing|color|component|responsive|dark-mode|visual-hierarchy|consistency|polish","severity":"critical|major|minor|informational","confidence":0.0,"title":"short title","description":"visible evidence and location","recommendation":"specific correction","bbox":[x,y,width,height]}]}
Use an empty findings list if no clear defect is visible. Never claim the whole product is defect-free from one screenshot."""

def vision(path,model,base,key,timeout):
 data="data:image/png;base64,"+base64.b64encode(Path(path).read_bytes()).decode()
 body={"model":model,"temperature":0,"max_tokens":1600,"response_format":{"type":"json_object"},"messages":[{"role":"system","content":SYSTEM},{"role":"user","content":[{"type":"text","text":USER},{"type":"image_url","image_url":{"url":data,"detail":"high"}}]}]}
 req=urllib.request.Request(base.rstrip("/")+"/chat/completions",data=json.dumps(body).encode(),headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
 with urllib.request.urlopen(req,timeout=timeout) as response: payload=json.loads(response.read())
 content=payload["choices"][0]["message"]["content"]
 if isinstance(content,list): content="".join(p.get("text","") for p in content if isinstance(p,dict))
 obj=json.loads(content)
 if not isinstance(obj,dict) or not isinstance(obj.get("summary"),str) or not isinstance(obj.get("findings"),list): raise ValueError("invalid vision JSON shape")
 for f in obj["findings"]:
  if f.get("category") not in CATEGORIES or f.get("severity") not in SEVERITIES: raise ValueError("unsupported finding category/severity")
  if not isinstance(f.get("confidence"),(int,float)) or not 0<=f["confidence"]<=1: raise ValueError("invalid confidence")
  b=f.get("bbox")
  if not isinstance(b,list) or len(b)!=4 or any(not isinstance(v,(int,float)) or not 0<=v<=1 for v in b): raise ValueError("invalid normalized bbox")
 return obj

def ai_review(invs,out,timeout):
 key=os.environ.get("OPENAI_API_KEY","").strip()
 if not key: raise ValueError("AI review requested but OPENAI_API_KEY is not set")
 model=os.environ.get("VISUAL_AUDIT_MODEL","gpt-4.1-mini").strip(); base=os.environ.get("OPENAI_BASE_URL","https://api.openai.com/v1").strip(); cf=Path(out)/"ai-review-cache.jsonl"; cache={}
 if cf.exists():
  for line in cf.read_text(encoding="utf-8").splitlines():
   if line.strip():
    r=json.loads(line)
    if r.get("model")==model and r.get("prompt_version")==VERSION: cache[r["sha256"]]=r["result"]
 results=[]; total=sum(len(i["pair_images"]) for i in invs); n=0
 for inv in invs:
  for rec in inv["pair_images"]:
   n+=1; sha=rec["sha256"]
   try:
    reused=sha in cache
    if not reused:
     cache[sha]=vision(rec["path"],model,base,key,timeout)
     with cf.open("a",encoding="utf-8") as f: f.write(json.dumps({"sha256":sha,"model":model,"prompt_version":VERSION,"result":cache[sha]},ensure_ascii=False)+"\n")
    obj=cache[sha]; status="REUSED_IDENTICAL_IMAGE" if reused else "REVIEWED"
    results.append({"database":inv["database"],"filename":rec["filename"],"sha256":sha,"status":status,"summary":obj["summary"],"findings":obj["findings"]})
    print(f"[{n}/{total}] {status} {inv['database']}/{rec['filename']}",flush=True)
   except Exception as exc:
    results.append({"database":inv["database"],"filename":rec["filename"],"sha256":sha,"status":"REVIEW_ERROR","summary":"","findings":[],"error":str(exc)})
    print(f"[{n}/{total}] REVIEW_ERROR {inv['database']}/{rec['filename']}: {exc}",file=sys.stderr,flush=True)
 return results

def annotate(invs,reviews,out):
 for inv in invs:
  index={r["filename"]:r for r in inv["pair_images"]}
  for r in reviews:
   if r["database"]!=inv["database"] or r["status"] not in ("REVIEWED","REUSED_IDENTICAL_IMAGE") or not r.get("findings"): continue
   with Image.open(index[r["filename"]]["path"]) as im: image=im.convert("RGB")
   draw=ImageDraw.Draw(image)
   for n,f in enumerate(r["findings"],1):
    x,y,w,h=f["bbox"]; rect=(int(x*image.width),int(y*image.height),int((x+w)*image.width),int((y+h)*image.height)); draw.rectangle(rect,outline="#ff2525",width=max(3,image.width//900)); draw.text((rect[0]+4,max(0,rect[1]-22)),f"{n}. {f['severity']}: {f['title'][:55]}",fill="#ff2525",font=font(max(14,image.width//100)))
   target=Path(out)/"annotated"/inv["database"]/r["filename"]; target.parent.mkdir(parents=True,exist_ok=True); image.save(target,optimize=True)

def write_csv(path,rows,fields):
 with Path(path).open("w",encoding="utf-8-sig",newline="") as f:
  w=csv.DictWriter(f,fieldnames=fields,delimiter=";",extrasaction="ignore"); w.writeheader(); w.writerows(rows)

def reports(invs,comps,reviews,sheets,out,expected):
 counts=Counter(f["severity"] for r in reviews if r["status"] in ("REVIEWED","REUSED_IDENTICAL_IMAGE") for f in r.get("findings",[])); statuses=Counter(r["status"] for r in reviews); total=expected*len(invs); reviewed=statuses["REVIEWED"]+statuses["REUSED_IDENTICAL_IMAGE"]; complete=reviewed==total and statuses["REVIEW_ERROR"]==0
 diff_files=len({r["filename"] for r in comps if not r["identical_pair_file"]}); queue=[{"database":r["database"],"filename":r["filename"],"status":"NOT_RUN","finding":f} for r in reviews if r["status"] in ("REVIEWED","REUSED_IDENTICAL_IMAGE") for f in r.get("findings",[]) if f["severity"] in ("critical","major") or f["confidence"]<.75]
 grouped=defaultdict(list)
 for r in reviews:
  if r["status"] not in ("REVIEWED","REUSED_IDENTICAL_IMAGE"): continue
  for f in r.get("findings",[]):
   key=(f["category"],f["severity"],normalize_finding_title(f["title"]))
   grouped[key].append({"database":r["database"],"filename":r["filename"],"title":f["title"].strip(),"confidence":f["confidence"],"description":f["description"]})
 consolidated=[{"category":k[0],"severity":k[1],"title":v[0]["title"],"normalized_title":k[2],"occurrences":len(v),"screenshots":v} for k,v in sorted(grouped.items())]
 report={"pipeline_version":VERSION,"expected_pairs_per_database":expected,"database_inventory":{i["database"]:{"manifest_rows":i["manifest_rows"],"pair_images":len(i["pair_images"]),"unpaired_manifest_groups":len(i["unpaired_manifest_groups"])} for i in invs},"comparison_records":len(comps),"different_pair_files_pg16_vs_pg17":diff_files,"comparison_threshold_flags":sum(bool(r["triage_threshold_exceeded"]) for r in comps),"ai_review_instances":len(reviews),"ai_reviewed_instances":reviewed,"ai_review_status_counts":dict(statuses),"ai_findings_by_severity":dict(counts),"ai_review_complete":complete,"overall_status":"COMPLETE" if complete else "PENDING_AI_REVIEW","human_verification_required":queue,"consolidated_findings":consolidated}
 (Path(out)/"inventory.json").write_text(json.dumps(invs,ensure_ascii=False,indent=2),encoding="utf-8"); (Path(out)/"comparisons.json").write_text(json.dumps(comps,ensure_ascii=False,indent=2),encoding="utf-8"); (Path(out)/"ai-review.json").write_text(json.dumps(reviews,ensure_ascii=False,indent=2),encoding="utf-8"); (Path(out)/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
 write_csv(Path(out)/"comparison.csv",comps,["filename","theme","pg16_sha256","pg17_sha256","identical_pair_file","mae_0_255","changed_pixel_ratio_gt12","ssim_global_approx","triage_threshold_exceeded"])
 write_csv(Path(out)/"review-manifest.csv",[{"database":r["database"],"filename":r["filename"],"sha256":r["sha256"],"status":r["status"],"summary":r.get("summary",""),"finding_count":len(r.get("findings",[])),"error":r.get("error","")} for r in reviews],["database","filename","sha256","status","summary","finding_count","error"])
 lines=["# AI Visual Audit report","",f"- Status: **{report['overall_status']}**",f"- Pair images: {expected} per DB; {total} DB/image instances",f"- AI reviewed: {reviewed}/{total}",f"- PG16↔PG17 theme comparisons: {len(comps)}; changed pair files: {diff_files}; perceptual threshold flags: {report['comparison_threshold_flags']}",f"- Findings: Critical {counts['critical']}, Major {counts['major']}, Minor {counts['minor']}, Informational {counts['informational']}","","Contact sheets are navigation aids only. Review completion requires validated full-resolution vision responses. Diff compares PG16 to PG17 for the same theme; Light is never compared to Dark.",""]
 for inv in invs:
  lines += [f"## {inv['database'].upper()}",f"- Manifest snapshots: {inv['manifest_rows']}; paired images: {len(inv['pair_images'])}; unpaired groups: {len(inv['unpaired_manifest_groups'])}","- Contact sheets:"]+[f"  - {p}" for p in sheets[inv["database"]]]+[""]
 for r in reviews:
  if r["status"] not in ("REVIEWED","REUSED_IDENTICAL_IMAGE"): continue
  for f in r.get("findings",[]): lines += [f"### [{f['severity'].upper()}] {f['title']}",f"- Screenshot: {r['database']}/{r['filename']}; {f['category']}; confidence {f['confidence']:.2f}",f"- Evidence: {f['description']}",f"- Recommendation: {f['recommendation']}",""]
 lines += ["## Consolidated recurring findings",""]
 if consolidated: lines += [f"- [{g['severity']}] {g['title']} — {g['occurrences']} occurrence(s) across "+", ".join(f"{x['database']}/{x['filename']}" for x in g["screenshots"]) for g in consolidated]
 else: lines += ["- No repeated visual finding groups recorded."]
 lines += ["## Human verification queue",""]
 if queue: lines += [f"- {q['database']}/{q['filename']} — {q['finding']['severity']}: {q['finding']['title']} ({q['finding']['confidence']:.2f})" for q in queue]
 else: lines += ["- No Major/Critical or low-confidence findings; any proposed fix still requires browser verification."]
 lines += ["","Evidence: inventory.json, comparison.csv, comparisons.json, review-manifest.csv, ai-review.json, report.json, index.html, contact-sheets/, diffs/, annotated/."]
 (Path(out)/"report.md").write_text("\n".join(lines),encoding="utf-8")
 idx={i["database"]:{r["filename"]:r for r in i["pair_images"]} for i in invs}; htmlrows=[]
 for r in reviews:
  p=Path(idx[r["database"]][r["filename"]]["path"])
  try: href=p.relative_to(Path(out)).as_posix()
  except ValueError: href=""
  ann=Path(out)/"annotated"/r["database"]/r["filename"]; links=f"<a href='{html.escape(href)}'>original</a>" if href else "—"
  if ann.is_file(): links+=f" · <a href='{html.escape(ann.relative_to(out).as_posix())}'>annotated</a>"
  htmlrows.append(f"<tr><td>{html.escape(r['database'])}</td><td>{html.escape(r['filename'])}</td><td>{html.escape(r['status'])}</td><td>{html.escape(r.get('summary',''))}</td><td>{len(r.get('findings',[]))}</td><td>{links}</td></tr>")
 slinks="".join(f"<li>{db}: "+", ".join(f"<a href='{html.escape(p)}'>{html.escape(Path(p).name)}</a>" for p in ps)+"</li>" for db,ps in sheets.items())
 doc="<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>AI Visual Audit</title><style>body{font:14px/1.5 system-ui;margin:2rem;color:#172033}table{border-collapse:collapse;width:100%}td,th{padding:.5rem;border:1px solid #ccd2dc;text-align:left}th{position:sticky;top:0;background:#f4f6f9}tbody tr:nth-child(even){background:#f8fafc}.status{font-weight:700}</style><h1>AI Visual Audit</h1><p class='status'>"+report["overall_status"]+"</p><pre>"+html.escape(json.dumps(report,ensure_ascii=False,indent=2))+"</pre><h2>Contact sheets</h2><ul>"+slinks+"</ul><h2>Per-image register</h2><table><thead><tr><th>DB</th><th>Screenshot pair</th><th>Status</th><th>Summary</th><th>Findings</th><th>Evidence</th></tr></thead><tbody>"+"".join(htmlrows)+"</tbody></table></html>"
 (Path(out)/"index.html").write_text(doc,encoding="utf-8")
 return report

def main():
 p=argparse.ArgumentParser(description="AI Visual Audit pipeline"); sub=p.add_subparsers(dest="command",required=True); r=sub.add_parser("run")
 r.add_argument("--pg16",required=True); r.add_argument("--pg17",required=True); r.add_argument("--out",default="visual-audit-output"); r.add_argument("--expected-pairs",type=int,default=198); r.add_argument("--ai-review",action="store_true"); r.add_argument("--timeout",type=int,default=120); a=p.parse_args()
 try:
  out=Path(a.out).resolve(); out.mkdir(parents=True,exist_ok=True); work=out/"source"; work.mkdir(exist_ok=True)
  invs=[inventory("pg16",a.pg16,work,a.expected_pairs),inventory("pg17",a.pg17,work,a.expected_pairs)]
  sheets={i["database"]:contact_sheets(i,out) for i in invs}; comps=compare(invs[0],invs[1],out)
  if a.ai_review: reviews=ai_review(invs,out,a.timeout); annotate(invs,reviews,out)
  else: reviews=[{"database":i["database"],"filename":x["filename"],"sha256":x["sha256"],"status":"NOT_REVIEWED","summary":"","findings":[]} for i in invs for x in i["pair_images"]]
  report=reports(invs,comps,reviews,sheets,out,a.expected_pairs)
  print(json.dumps({"status":report["overall_status"],"pair_images_per_db":a.expected_pairs,"comparisons":len(comps),"changed_pair_files":report["different_pair_files_pg16_vs_pg17"],"threshold_flags":report["comparison_threshold_flags"],"ai_reviewed":report["ai_reviewed_instances"],"output":str(out)},ensure_ascii=False,indent=2))
  return 0 if report["overall_status"]=="COMPLETE" or not a.ai_review else 2
 except Exception as e:
  print(f"visual-audit failed closed: {e}",file=sys.stderr); return 1
if __name__=="__main__": raise SystemExit(main())
