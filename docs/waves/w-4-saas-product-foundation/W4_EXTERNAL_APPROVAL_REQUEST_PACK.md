# W-4 external approval request pack

**Status:** READY FOR OWNER DISTRIBUTION — no approval is implied or recorded by this template.  
**Working branch:** `saas/w4-product-foundation`  
**Related control record:** `W4_EXTERNAL_BLOCKER_CLEARANCE_AND_ROUTE_ADMISSION.md`  
**Use:** copy the relevant request to the responsible owner through the organization's approved communication channel. Sensitive exports and secrets must never be attached to GitHub, chat, ordinary email or CI.

## 1. Data Owner — source population and sanitized package (A-01)

Please provide or formally designate:
- authoritative source system(s), population definition and snapshot/as-of timestamp;
- export owner and sanitization method/version;
- confirmation that the package is limited to the approved purpose and excludes prohibited direct identifiers/secrets;
- restricted-system reference for the immutable archive and its SHA-256 digest;
- named reviewer authorized to resolve TC-0205 relationship conflicts.

Deliverable: the canonical `aiws.tc-data-package@1.0.0`, Option C, containing `package.v1.json` and TC-0201..TC-0205 files, transferred only through the approved secure channel. The repository receives metadata/reference and digest only.

## 2. Tenant / Workspace owners — exact identity decisions (A-02, A-03)

For every proposed Tenant and Workspace mapping, confirm from authoritative source evidence:
- source record reference and canonical target UUID;
- Tenant generation epoch;
- Workspace-to-Tenant parent relationship and Workspace generation epoch;
- status/effective period and any superseded/revoked mapping;
- explicit disposition of default/system Workspaces and ambiguous duplicates.

Approval must bind to the exact package SHA-256. Do not approve from UUID syntax, names, email addresses, slugs or presumed hierarchy.

## 3. Data Owner — user links and relationship review (A-04, A-06)

For every user identity link:
- identify the authoritative user record and canonical application user ID;
- provide evidence for the link and its effective status;
- reject email/name-only matching;
- resolve every TC-0205 ambiguity as approve, reject or remain unresolved, with a reason and evidence reference.

Unresolved rows remain non-effective and block dependent memberships.

## 4. Membership / role owners — independent authorization (A-05, A-07)

For each Platform, Tenant and Workspace membership independently, approve:
- subject identity;
- exact scope type and scope ID;
- exact role and status;
- generation epoch / effective period;
- evidence reference and approving authority.

Separately approve the versioned W-3-to-TC role crosswalk, including explicit deny/unsupported cases. Do not infer a Workspace role from a Tenant role or vice versa. Bind both decisions to the same final package digest.

## 5. Platform Owner, DBA and Security — TC-W4-001 change approval (A-08, A-09)

Before any shared-environment execution is considered, jointly complete one environment-specific change ticket containing:
- exact environment/database identity and PostgreSQL version;
- reviewed TC-W4-001 SQL SHA-256 and immutable TC-0108 baseline verification;
- named requestor, approver, DBA executor, independent backup/restore verifier and rollback authority;
- read-only preflight and current policy/RLS inventory;
- encrypted backup plus independently evidenced restore test;
- maintenance window, monitoring, stop conditions and rollback/recovery plan;
- explicit authorization naming that one environment.

Approval of a document or CI run is not execution approval. No production/staging operation is authorized by this request pack.

## 6. Platform / Security / DBA — runtime provisioning evidence (A-10)

If and only if the schema change is separately approved and completed, arrange through controlled systems:
- dedicated least-privilege runtime role;
- isolated `AIWS_TXCORE_DATABASE_URL` secret delivery;
- TAC key generation, storage, rotation and revocation;
- matching key metadata provisioning through an approved controlled process;
- read-only evidence of runtime role attributes, pool identity and gate result.

Never return passwords, DSNs, TAC key bytes, secret values or key files in this repository or request response. Return immutable restricted-system references and non-secret verification evidence only.

## 7. Product, Platform and Security — route selection (A-11)

Review:
- `W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md`;
- `W4_AI_PRODUCT_BLOCKS_READ_ROUTE_TECHNICAL_DESIGN.md`.

The AI product-block GET is a design-only read path and is explicitly not proposed for TM integration at this time. Select a pilot only after stating the business operation, method/path, exact data scope, user roles, side effects, environment, consumer contract and rollback owner. A signed decision must explicitly accept or reject the candidate; silence is not consent.

## 8. Change authority — rollout-stage authorization (A-12)

Only after prior gates are evidenced, issue a separate authorization naming:
- exact environment and route/commit;
- rollout stage and traffic/data boundary;
- start/end window;
- monitoring owner, incident contact and rollback authority;
- stop conditions and decision authority.

No earlier approval automatically authorizes this stage.

## 9. Required decision record format

For each A-01..A-12, record in the restricted approval system:
- decision ID and status: `APPROVED | REJECTED | NEEDS_CHANGES | PENDING`;
- exact subject (package digest, SQL digest, environment, route/commit or rollout stage);
- authority name/role and decision timestamp;
- evidence references and immutable revision/digest;
- conditions, exceptions and expiry/review date;
- independent verifier where separation of duties applies.

Only the decision ID, non-sensitive reference, digest and status may be copied into the repository register. Do not copy personal data or confidential evidence.

## 10. Current request status

All A-01..A-12 remain **BLOCKED / NOT RECEIVED** until actual signed artifacts are supplied and validated. This pack is an administrative aid only. It does not authorize identity import, role activation, TC-W4-001 execution, runtime provisioning, TM route integration, deployment, staging/production activity, live billing/payment/AI settlement, OFQ-1 operations, PR merge or marking PR #127 ready.
