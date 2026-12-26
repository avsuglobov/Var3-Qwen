#!/usr/bin/env node
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
const { Pool } = pg;
const REQUIRED_CONFIRMATION = "ISSUE COMMERCIAL OWNER APPROVAL";
function parseArgs(argv) {
  const out = {};
  for (let i=0;i<argv.length;i++) {
    const item=argv[i]; if(!item.startsWith("--")) throw new Error(`Unexpected argument: ${item}`);
    const key=item.slice(2);
    if(key==="help"||key==="confirm-target"){out[key]=true;continue;}
    if(out[key]!==undefined) throw new Error(`Duplicate argument: --${key}`);
    const value=argv[++i]; if(!value||value.startsWith("--")) throw new Error(`Missing value for --${key}`);
    out[key]=value;
  }
  return out;
}
function required(a,key,max=1000){const v=String(a[key]??"").trim();if(!v||v.length>max)throw new Error(`--${key} is required (max ${max})`);return v;}
function canonicalJson(v){
  if(v===null||typeof v!=="object")return JSON.stringify(v);
  if(Array.isArray(v))return `[${v.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(",")}}`;
}
async function main(){
  const a=parseArgs(process.argv.slice(2));
  if(a.help){process.stdout.write("Issue one-time commercial owner approval evidence. Requires DATABASE_URL, AIWS_COMMERCIAL_APPROVAL_CONFIRM='ISSUE COMMERCIAL OWNER APPROVAL', --issued-by ID --approved-by ID --approval-ref REF --identity-evidence-ref REF --terms-file PATH --approved-at ISO --expires-at ISO --expected-database NAME --confirm-target\n");return;}
  if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL is required");
  if(process.env.AIWS_COMMERCIAL_APPROVAL_CONFIRM!==REQUIRED_CONFIRMATION)throw new Error("Explicit issuance confirmation environment variable is required");
  if(a["confirm-target"]!==true)throw new Error("Pass --confirm-target after verifying the exact target database");
  const issuedBy=required(a,"issued-by",500), approvedBy=required(a,"approved-by",500);
  const approvalRef=required(a,"approval-ref",500), identityEvidenceRef=required(a,"identity-evidence-ref",1000);
  const expectedDatabase=required(a,"expected-database",128);
  const approvedAt=new Date(required(a,"approved-at",80)), expiresAt=new Date(required(a,"expires-at",80));
  if(!Number.isFinite(approvedAt.getTime())||approvedAt.getTime()>Date.now())throw new Error("--approved-at must be a valid non-future ISO timestamp");
  if(!Number.isFinite(expiresAt.getTime())||expiresAt.getTime()<=Date.now()||expiresAt<=approvedAt)throw new Error("--expires-at must be a future timestamp later than approval");
  if(issuedBy===approvedBy)throw new Error("Owner approver and evidence issuer must be distinct");
  const terms=JSON.parse(await readFile(required(a,"terms-file"),"utf8"));
  if(!terms||typeof terms!=="object"||Array.isArray(terms)||!["plan.publish","subscription.activate"].includes(terms.actionType)||typeof terms.targetId!=="string"||!terms.targetId.trim()||!terms.terms||typeof terms.terms!=="object"||Array.isArray(terms.terms))throw new Error("Terms file must contain actionType, targetId and terms object");
  const digest=createHash("sha256").update(canonicalJson({actionType:terms.actionType,targetId:terms.targetId,terms:terms.terms})).digest("hex");
  const id=randomUUID(), pool=new Pool({connectionString:process.env.DATABASE_URL,max:1,application_name:"aiws-commercial-owner-approval-issuer"});
  const client=await pool.connect();let inTx=false;
  try{
    const ident=await client.query("SELECT current_database() AS database_name,current_user AS database_user,inet_server_addr()::text AS server_address");
    const db=ident.rows[0];if(db.database_name!==expectedDatabase)throw new Error(`Database mismatch: connected to ${db.database_name}, expected ${expectedDatabase}`);
    await client.query("BEGIN");inTx=true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('aiws.commercial.owner_approval.issue.v1'))");
    const grant=await client.query("SELECT user_id FROM saas_platform_operator_grants WHERE user_id=$1 AND status='active' FOR SHARE",[issuedBy]);
    if(!grant.rows.length)throw new Error("Active Platform Operator grant required for evidence issuer");
    const inserted=await client.query(`INSERT INTO saas_commercial_owner_approvals
      (id,action_type,target_id,terms_sha256,terms_snapshot,approval_ref,approved_by,identity_evidence_ref,approved_at,issued_by,expires_at)
      VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11) RETURNING id,issued_at,expires_at`,
      [id,terms.actionType,terms.targetId,digest,JSON.stringify(terms.terms),approvalRef,approvedBy,identityEvidenceRef,approvedAt.toISOString(),issuedBy,expiresAt.toISOString()]);
    await client.query(`INSERT INTO saas_control_plane_audit
      (id,actor_user_id,tenant_id,workspace_id,action,target_type,target_id,outcome,metadata)
      VALUES ($1,$2,NULL,NULL,'saas.commercial_owner_approval.issued','commercial_owner_approval',$3,'success',$4::jsonb)`,
      [randomUUID(),issuedBy,id,JSON.stringify({actionType:terms.actionType,targetId:terms.targetId,termsSha256:digest,approvedBy,approvalRef,identityEvidenceRef,approvedAt:approvedAt.toISOString(),expiresAt:expiresAt.toISOString(),databaseName:db.database_name,databaseUser:db.database_user})]);
    await client.query("COMMIT");inTx=false;
    process.stdout.write(JSON.stringify({approvalEvidenceId:inserted.rows[0].id,actionType:terms.actionType,targetId:terms.targetId,termsSha256:digest,issuedAt:inserted.rows[0].issued_at,expiresAt:inserted.rows[0].expires_at},null,2)+"\n");
    process.stdout.write("Human owner identity and approval must already be independently verified and evidence retained. This CLI records, but does not authenticate, that approval.\n");
  }catch(e){if(inTx){try{await client.query("ROLLBACK");}catch{}}throw e;}
  finally{client.release();await pool.end();}
}
main().catch(e=>{process.stderr.write(`Commercial owner approval issuance failed: ${e instanceof Error?e.message:String(e)}\n`);process.exitCode=1;});
