#!/usr/bin/env node
/**
 * Read-only legacy Workspace -> Tenant proposal analyzer.
 * Input is an authorized, sanitized JSON export. This program never connects to a DB
 * and never applies a mapping. Raw identity/billing values are used only in memory;
 * reports contain opaque SHA-256 evidence IDs, not the values themselves.
 *
 * Usage: node scripts/tenant-mapping-analyzer.mjs input.json output-directory
 *
 * Input contract:
 * {
 *   "workspaces": [{
 *     "id": "legacy workspace id", "name": "...", "createdAt": "...",
 *     "isDefault": false,
 *     "members": [{"identityKey":"opaque stable person key","role":"admin","isContractor":false,"email":"owner@corp.example"}],
 *     "billing": [{"payerKey":"...","contractKey":"...","taxId":"...","legalEntityKey":"..."}],
 *     "ssoProviderKeys": ["..."],
 *     "activity": {"lastUserActivityAt":"...","activeUsers":2,"recordCounts":{"leads":3},
 *                  "succeededPayments":0,"activeProductionIntegrations":0,
 *                  "demoOrBootstrap":false,"empty":false}
 *   }]
 * }
 */
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const VERSION = "1.0.0";
const PUBLIC_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yandex.ru", "yandex.com", "ya.ru", "mail.ru",
  "list.ru", "bk.ru", "inbox.ru", "outlook.com", "hotmail.com", "live.com",
  "rambler.ru", "icloud.com", "me.com", "yahoo.com", "proton.me", "protonmail.com"
]);
const hash = (value) => createHash("sha256").update(String(value)).digest("hex");
const opaque = (kind, value) => kind + "_" + hash(value).slice(0, 20);
const csvCell = (value) => {
  let s = value == null ? "" : Array.isArray(value) ? value.join(";") : String(value);
  // Prevent Excel/Sheets formula execution, including after leading whitespace.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
const csv = (headers, rows) => "\uFEFF" + [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))]
  .map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
const iso = (value) => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
};
const cleanText = (v, max = 160) => typeof v === "string" ? v.slice(0, max) : "";
const fail = (message) => { throw new Error(message); };

function validate(input) {
  if (!input || !Array.isArray(input.workspaces)) fail("Input must contain a workspaces array.");
  const ids = new Set();
  for (const [i, w] of input.workspaces.entries()) {
    if (!w || typeof w.id !== "string" || !w.id.trim()) fail("Workspace at index " + i + " has no string id.");
    if (ids.has(w.id)) fail("Duplicate workspace id: " + w.id);
    ids.add(w.id);
    for (const key of ["members", "billing", "ssoProviderKeys"]) {
      if (w[key] != null && !Array.isArray(w[key])) fail("Workspace " + w.id + ": " + key + " must be an array.");
    }
  }
  return input.workspaces;
}
function domainOf(email) {
  if (typeof email !== "string" || !email.includes("@")) return "";
  const domain = email.trim().toLowerCase().split("@").pop();
  return domain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : "";
}
function distinct(values) { return [...new Set(values.filter(Boolean))]; }
function pairKey(a, b) { return [a, b].sort().join("\u0000"); }

function analyze(workspaces, inputDigest, referenceTime) {
  const edges = new Map();
  const review = [];
  const evidenceRows = [];
  const defaultRows = [];
  const workspaceRows = [];
  const mappingRows = [];
  const ids = workspaces.map((w) => w.id).sort();
  const evidence = (signal, a, b, explanation) => {
    const id = opaque("ev", [signal, ...[a, b].sort()].join("|"));
    evidenceRows.push({ evidence_id: id, signal_id: signal, workspace_ids: [a, b].sort().join(";"),
      normalized_result: "MATCH", source_digest: inputDigest, redacted_explanation: explanation });
    const key = pairKey(a, b);
    const list = edges.get(key) ?? [];
    if (!list.some((x) => x.signal === signal)) list.push({ signal, id });
    edges.set(key, list);
  };
  const conflict = (a, b, reason) => review.push({ case_id: opaque("case", pairKey(a, b) + reason),
    workspace_ids: [a, b].sort().join(";"), conflict_class: "HARD_CONFLICT",
    redacted_evidence_summary: reason, required_owner_decision: "Confirm separate legal/operational boundary; do not merge." });

  for (let i = 0; i < workspaces.length; i++) for (let j = i + 1; j < workspaces.length; j++) {
    const a = workspaces[i], b = workspaces[j];
    const ba = a.billing ?? [], bb = b.billing ?? [];
    const taxA = distinct(ba.map((x) => x.taxId || x.legalEntityKey));
    const taxB = distinct(bb.map((x) => x.taxId || x.legalEntityKey));
    const legalConflict = taxA.length && taxB.length && !taxA.some((x) => taxB.includes(x));
    if (legalConflict) conflict(a.id, b.id, "Different confirmed legal-entity identifiers; merge prohibited.");

    const payerA = distinct(ba.map((x) => x.payerKey));
    const payerB = distinct(bb.map((x) => x.payerKey));
    if (payerA.some((x) => payerB.includes(x))) evidence("S1_SHARED_PAYER", a.id, b.id, "Shared payer/payment account; corroborative only.");
    const contractA = distinct(ba.map((x) => x.contractKey));
    const contractB = distinct(bb.map((x) => x.contractKey));
    if (contractA.some((x) => contractB.includes(x))) evidence("S4_SHARED_CONTRACT", a.id, b.id, "Shared contract key; confirm legal entity.");
    const legalA = distinct(ba.flatMap((x) => [x.taxId, x.legalEntityKey]).filter(Boolean));
    const legalB = distinct(bb.flatMap((x) => [x.taxId, x.legalEntityKey]).filter(Boolean));
    if (!legalConflict && legalA.length && legalB.length && legalA.some((x) => legalB.includes(x)))
      evidence("S4_LEGAL_ENTITY", a.id, b.id, "Matching legal-entity identifier.");

    const membersA = a.members ?? [], membersB = b.members ?? [];
    const eligible = (m) => m && m.identityKey && !m.isContractor;
    const setA = new Set(membersA.filter(eligible).map((m) => m.identityKey));
    const setB = new Set(membersB.filter(eligible).map((m) => m.identityKey));
    const intersection = [...setA].filter((x) => setB.has(x));
    const union = new Set([...setA, ...setB]);
    const jaccard = union.size ? intersection.length / union.size : 0;
    const sharedAdmin = intersection.some((key) =>
      membersA.some((m) => m.identityKey === key && m.role === "admin") &&
      membersB.some((m) => m.identityKey === key && m.role === "admin"));
    if (jaccard >= 0.5 && sharedAdmin && intersection.length >= 2)
      evidence("S2_MEMBERSHIP_OVERLAP", a.id, b.id, "Membership overlap >= 0.5 with shared admin; contractor identities excluded.");

    const adminsA = membersA.filter((m) => m.role === "admin");
    const adminsB = membersB.filter((m) => m.role === "admin");
    const domainSetA = new Set(adminsA.map((m) => domainOf(m.email)).filter((d) => d && !PUBLIC_DOMAINS.has(d)));
    const domainSetB = new Set(adminsB.map((m) => domainOf(m.email)).filter((d) => d && !PUBLIC_DOMAINS.has(d)));
    const allAdminDomains = [...adminsA, ...adminsB].map((m) => domainOf(m.email)).filter((d) => d && !PUBLIC_DOMAINS.has(d));
    const commonDomains = [...domainSetA].filter((d) => domainSetB.has(d));
    const domainRatio = allAdminDomains.length ? allAdminDomains.filter((d) => commonDomains.includes(d)).length / allAdminDomains.length : 0;
    if (commonDomains.length && domainRatio >= 0.6)
      evidence("S3_CORPORATE_DOMAIN", a.id, b.id, "Corporate admin-domain concentration >= 60%; corroborative only.");

    const ssoA = distinct(a.ssoProviderKeys ?? []), ssoB = distinct(b.ssoProviderKeys ?? []);
    if (ssoA.some((x) => ssoB.includes(x)) && !edges.has(pairKey(a.id, b.id))) {
      review.push({ case_id: opaque("case", pairKey(a.id, b.id) + "SSO"),
        workspace_ids: [a.id, b.id].sort().join(";"), conflict_class: "SHARED_IDP_ONLY",
        redacted_evidence_summary: "Shared SSO/IdP is identity infrastructure, not ownership evidence.",
        required_owner_decision: "Confirm company boundary; no automatic merge." });
    }
    if ((adminsA.some((m) => (m.email || "").includes("@") && PUBLIC_DOMAINS.has(domainOf(m.email))) ||
         adminsB.some((m) => (m.email || "").includes("@") && PUBLIC_DOMAINS.has(domainOf(m.email)))) &&
        !(edges.get(pairKey(a.id, b.id)) ?? []).length) {
      // Public email is not positive evidence; only surface it where the pair is otherwise under review.
    }
  }

  // Connected components are accepted only if every pair in the component is compatible
  // and every merge edge has >=2 independent OAD signals. No transitive bridge across conflict.
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (x) => { let p = parent.get(x); while (p !== parent.get(p)) p = parent.get(p); let y=x; while(parent.get(y)!==p){const n=parent.get(y);parent.set(y,p);y=n;} return p; };
  const hardPairs = new Set(review.filter((r) => r.conflict_class === "HARD_CONFLICT").map((r) => r.workspace_ids.split(";").sort().join("\u0000")));
  const proposals = [...edges.entries()].filter(([key, sig]) =>
    new Set(sig.map((item) => item.signal.startsWith("S4_") ? "S4" : item.signal)).size >= 2 && !hardPairs.has(key))
    .sort(([a], [b]) => a.localeCompare(b));
  for (const [key, sig] of edges) {
    if (new Set(sig.map((item) => item.signal.startsWith("S4_") ? "S4" : item.signal)).size < 2 && !hardPairs.has(key)) {
      const [a,b] = key.split("\u0000");
      review.push({ case_id: opaque("case", key + "single-signal"), workspace_ids: [a,b].join(";"),
        conflict_class: "SINGLE_SIGNAL", redacted_evidence_summary: sig[0].signal + " is insufficient alone.",
        required_owner_decision: "Provide independent evidence or keep separate." });
    }
  }
  for (const [key] of proposals) {
    const [a,b] = key.split("\u0000");
    if (find(a) === find(b)) continue;
    const members = [...ids].filter((id) => find(id) === find(a) || find(id) === find(b));
    let safe = true;
    for (let x=0;x<members.length;x++) for(let y=x+1;y<members.length;y++) {
      if (hardPairs.has(pairKey(members[x],members[y]))) safe = false;
    }
    if (safe) parent.set(find(b), find(a));
    else {
      review.push({ case_id: opaque("case", key + "transitive-conflict"), workspace_ids: [a,b].join(";"),
        conflict_class: "TRANSITIVE_CONFLICT", redacted_evidence_summary: "Proposed transitive group crosses contradictory legal-entity evidence.",
        required_owner_decision: "Resolve legal entity boundary before grouping." });
    }
  }

  const groups = new Map();
  for (const id of ids) { const root=find(id); const list=groups.get(root)??[];list.push(id);groups.set(root,list); }
  const decisionById = new Map();
  for (const group of groups.values()) {
    const proposed = group.length > 1;
    const groupKey = opaque("proposal", group.join("|"));
    for (const id of group) decisionById.set(id, { groupKey, status: proposed ? "GROUP_PROPOSED" : "SINGLETON_PROPOSED",
      reason: proposed ? "At least two independent signals; owner approval required." : "No qualifying multi-signal relationship." });
  }
  const affected = new Set(review.flatMap((r) => r.workspace_ids.split(";")));
  for (const id of affected) {
    if (decisionById.has(id)) {
      const d = decisionById.get(id);
      decisionById.set(id, { ...d, status: "PENDING_REVIEW",
        reason: "Review required: " + review.filter((r) => r.workspace_ids.split(";").includes(id)).map((r) => r.conflict_class).join("; ") });
    }
  }
  for (const w of workspaces) {
    const d=decisionById.get(w.id);
    workspaceRows.push({ workspace_id:w.id, source_type:w.sourceType || "legacy_export",
      display_name:cleanText(w.name), created_at:iso(w.createdAt), member_count:(w.members??[]).length,
      record_counts:Object.entries(w.activity?.recordCounts??{}).map(([k,v])=>k+":"+v).join(";"),
      source_digest:inputDigest });
    const proposedTenantKind=d.status==="PENDING_REVIEW"?"ISOLATED_REVIEW":w.isDefault?"DEFAULT_REVIEW":"TENANT";
    // Workspace IDs are source keys; all other sensitive identity values are redacted.
    mappingRows.push({workspace_id:w.id,proposed_group_key:d.groupKey,proposed_tenant_kind:proposedTenantKind,
      decision_status:d.status,evidence_ids:[...edges.entries()].filter(([k])=>k.split("\u0000").includes(w.id)).flatMap(([,v])=>v.map(x=>x.id)).join(";"),
      confidence:d.status==="GROUP_PROPOSED"?"MULTI_SIGNAL":"NOT_ESTABLISHED",
      review_reason:d.reason,owner_approval_status:"NOT_APPROVED"});
    if (w.isDefault || w.id === "default") {
      const a=w.activity??{};
      const last=iso(a.lastUserActivityAt);
      const ageMonths=last?((referenceTime-new Date(last).getTime())/(30.4375*86400000)):Infinity;
      const businessCounts=Object.values(a.recordCounts??{}).reduce((n,v)=>n+(Number(v)||0),0);
      const active=Number(a.activeUsers)||0, payments=Number(a.succeededPayments)||0, integrations=Number(a.activeProductionIntegrations)||0;
      const recent=ageMonths<=6;
      // Inventory metrics are descriptive only. They never decide ownership, Tenant assignment,
      // compatibility classification, archival, or grouping. Owner approval is always required.
      defaultRows.push({category:"default-workspace",counts:businessCounts,decision_basis:"NONE — ownership-based owner review; metrics are descriptive only",
        evidence_status:"OBSERVED_INPUTS_ONLY",proposed_disposition:"PENDING_REVIEW",
        review_reason:"No record-level automatic movement or numeric classification. Establish actual data owner, legal/business entity or contract, payer relationship, and access-control responsibility. Inventory only — integrations: "+integrations+"; payments: "+payments+"; active users: "+active+"; recent activity: "+recent});
    }
  }
  const pendingRows = review.map((r)=>({case_id:r.case_id,workspace_ids:r.workspace_ids,conflict_class:r.conflict_class,
    redacted_evidence_summary:r.redacted_evidence_summary,required_owner_decision:r.required_owner_decision}));
  const counts = {source:workspaces.length,proposed:[...decisionById.values()].filter(x=>x.status==="GROUP_PROPOSED").length,
    pending:[...decisionById.values()].filter(x=>x.status==="PENDING_REVIEW").length,reviewCases:review.length};
  return {workspaceRows,mappingRows,evidenceRows,defaultRows,pendingRows,counts};
}

async function main() {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) fail("Usage: node scripts/tenant-mapping-analyzer.mjs input.json output-directory");
  const raw = await readFile(inputPath);
  const inputDigest = hash(raw);
  const input = JSON.parse(raw.toString("utf8"));
  const workspaces = validate(input);
  const referenceTime = input.analysisAsOf ? new Date(input.analysisAsOf).getTime() : Date.now();
  if (!Number.isFinite(referenceTime)) fail("analysisAsOf must be a valid ISO date.");
  const result = analyze(workspaces, inputDigest, referenceTime);
  await mkdir(outputPath,{recursive:true});
  const summary=[{source_workspace_count:result.counts.source,proposed_grouped_workspace_count:result.counts.proposed,
    pending_review_workspace_count:result.counts.pending,pending_review_case_count:result.counts.reviewCases,
    orphan_count:0,conflict_count:result.pendingRows.filter(x=>x.conflict_class==="HARD_CONFLICT").length,
    input_sha256:inputDigest,analyzer_version:VERSION,owner_approval_status:"NOT_APPROVED"}];
  const files = {
    workspace_inventory:csv(["workspace_id","source_type","display_name","created_at","member_count","record_counts","source_digest"],result.workspaceRows),
    tenant_mapping_proposal:csv(["workspace_id","proposed_group_key","proposed_tenant_kind","decision_status","evidence_ids","confidence","review_reason","owner_approval_status"],result.mappingRows),
    identity_evidence:csv(["evidence_id","signal_id","workspace_ids","normalized_result","source_digest","redacted_explanation"],result.evidenceRows),
    default_workspace_analysis:csv(["category","counts","decision_basis","evidence_status","proposed_disposition","review_reason"],result.defaultRows),
    pending_review:csv(["case_id","workspace_ids","conflict_class","redacted_evidence_summary","required_owner_decision"],result.pendingRows),
    migration_summary:csv(["source_workspace_count","proposed_grouped_workspace_count","pending_review_workspace_count","pending_review_case_count","orphan_count","conflict_count","input_sha256","analyzer_version","owner_approval_status"],summary)
  };
  for (const [name,body] of Object.entries(files)) await writeFile(path.join(outputPath,name+".csv"),body,{encoding:"utf8",flag:"w"});
  process.stdout.write(JSON.stringify({status:"PROPOSAL_ONLY",input_sha256:inputDigest,analyzer_version:VERSION,
    workspace_count:result.counts.source,files:Object.keys(files).map(x=>x+".csv"),owner_approval_status:"NOT_APPROVED"})+"\n");
}
main().catch((error)=>{process.stderr.write("tenant-mapping-analyzer: "+error.message+"\n");process.exitCode=1;});
