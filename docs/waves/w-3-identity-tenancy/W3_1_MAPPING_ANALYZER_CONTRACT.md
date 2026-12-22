# W-3.1 — Tenant mapping analysis contract

**Status:** implementation contract draft for W-3.1; no production data is read and no migration is performed by this tool.
**Branch:** `saas/w3-1-tenant-control-plane`

## 1. Purpose and safety boundary

Produce a reproducible, read-only evidence inventory for owner-led mapping of legacy Workspace records to Tenants. The analyzer never groups Workspaces automatically. The analyzer MUST NOT:
- connect to or read production;
- write to PostgreSQL, KV stores, application storage, or Google Sheets;
- create, merge, rename, or activate Tenant records;
- treat an inferred group as an approved migration map;
- expose raw email addresses, payment identifiers, tax IDs, API keys, or personal data in spreadsheet exports.

Inputs are sanitized, immutable exports from an authorized staging snapshot. The report records SHA-256 digests of each input file, analyzer version, thresholds, and generation timestamp. A later migration consumes only a separately owner-approved, versioned map—not analyzer output directly.

## 2. Evidence model

The accepted OAD-01 signals remain an evidence taxonomy, not an automated grouping algorithm. Any signal count (including two or more independent signals) creates a review case only. A shared Tenant group may be entered only in a separate owner-approved, versioned mapping artifact after confirming legal/business entity, data ownership, and access responsibility. A single signal is a review candidate; contradictory evidence is a STOP/compat case; no evidence does not authorize merging. Existing signals:
- S-1: shared payer/payment trail;
- S-2: qualifying membership overlap, excluding shared contractor identities;
- S-3: qualifying corporate email-domain concentration, excluding public domains;
- S-4: matching explicit company attributes (Tax ID / legal entity profile);
- S-5: same creator is weak corroboration only and is never an independent grouping signal.

The project-owner's W-3.1 refinement adds these safeguards:
- A confirmed legal-entity identifier (e.g. INN/Tax ID) or contract/legal-entity match is a hard ownership signal.
- A payer/payment account match is strong billing evidence, but is not alone proof that operationally independent companies should share one Tenant.
- Corporate domain is corroborative only; public domains are never ownership evidence.
- SSO/SAML/IdP sharing is identity-infrastructure evidence only. It MUST NOT cause unconditional grouping and MUST NOT override conflicting legal-entity evidence.
- One Owner, one contractor, one email, or one shared IdP MUST NOT merge Workspace records.

**Compatibility note:** the additions above refine the evidence quality and conflict handling; they do not silently replace accepted OAD-01 thresholds (S-2 >= 0.5 Jaccard / shared admin; S-3 >= 60% with at least one admin; >=2 independent S-1…S-4 signals). Any change to these formal thresholds or the approved mapping rules must be recorded as an OAD-01 revision before migration.

## 3. Decision classes

Each proposed relationship is assigned one of:
- `GROUP_CANDIDATE`: at least one positive signal, but fewer than two independent accepted signals;
- `MULTI_SIGNAL_OWNER_REVIEW`: at least two independent signal families; evidence is shown to the owner, but no group is proposed by the analyzer;
- `PENDING_REVIEW`: conflicting legal-entity/payer evidence, contractor/agency overlap, public-domain-only identity, shared SSO without ownership evidence, holding/franchise ambiguity, malformed or incomplete source data;
- `COMPAT_REQUIRED`: OAD-01 deterministic compatibility case (e.g. empty membership registry or contradictory company candidates); the target is an isolated compat Tenant per legacy Workspace;
- `SINGLETON_PROPOSED`: no qualifying relationship evidence; one Workspace remains its own proposed Tenant. This is not a claim that the Workspace owner has been legally verified.

No confidence score can override a decision class or approve a map. Analyzer version 1.1.0 emits zero automatic grouped proposals; all evidence-backed relationships remain `PENDING_REVIEW` until the owner decides.

## 4. Special cases

### Freelancers, agencies, and contractors
A person present in multiple Workspace memberships is not sufficient evidence to group them. If the identity is classified as a contractor/shared service account, exclude it from S-2 overlap calculations. If classification is unknown and materially affects the result, emit `PENDING_REVIEW`.

### Public email domains
Gmail, Yandex, Mail.ru, Outlook, Rambler, and other configured public domains are excluded from S-3. Public-domain matches are never a hard ownership signal.

### Holdings and franchises
A common payer or IdP may coexist with independent legal entities and separate data-access boundaries. Conflicting Tax IDs/legal entities force `PENDING_REVIEW`; do not merge. Where one payer covers multiple legal entities, preserve separate Tenant proposals unless an owner-approved mapping explicitly states otherwise.

### default-workspace
The analyzer must produce a separate inventory for the default context and classify evidence, not automatically move individual records. It must report at least:
- successful payment history;
- non-admin active users;
- business collection counts and configured thresholds;
- real-user activity in the configured 3–6 month window;
- active production integrations/webhooks/API credentials (presence only; never export secret values);
- demo/bootstrap/test markers;
- empty/inactive status and last activity.

The OAD-01 D-01/D-02/D-03 decision remains authoritative. Mixed default data is not split record-by-record by heuristic. Until the owner confirms the business-data threshold and disposition, mark the default decision `PENDING_REVIEW`. Inventory counts, payment history, active users, and activity windows are descriptive only; none is an ownership threshold or automatic disposition rule.

## 5. Spreadsheet export

Generate separate CSV sheets (UTF-8 with BOM for Excel compatibility), importable into Excel/Google Sheets:
1. `workspace_inventory.csv`: legacy workspace ID, source type, display name, created timestamp, member count, record counts, source digest.
2. `tenant_mapping_proposal.csv`: legacy workspace ID, proposed group key, proposed Tenant kind, decision status, evidence IDs, confidence label, review reason, owner approval status (always `NOT_APPROVED` on analyzer output).
3. `identity_evidence.csv`: opaque evidence ID, signal ID, participating workspace IDs, normalized result, source digest, redacted explanation. No raw identifiers.
4. `default_workspace_analysis.csv`: category, counts, threshold, evidence status, proposed disposition, review reason.
5. `pending_review.csv`: case ID, workspace IDs, conflict class, redacted evidence summary, required owner decision.
6. `migration_summary.csv`: source counts, mapped counts, compat candidates, pending-review counts, orphan/conflict counts, input digests, analyzer version.

Every Workspace in the source inventory must appear exactly once in the proposal output. A workspace assigned to two groups, a missing source row, duplicate identity key, malformed export, or unresolved hard conflict prevents the report from being labeled migration-ready.

## 6. Required tests

- deterministic output for identical inputs;
- two or more signals produce an owner-review case and never an automatic group proposal;
- one signal produces a candidate only;
- same Owner/contractor alone never groups;
- public-domain email never groups;
- shared SSO/IdP alone never groups;
- different Tax IDs/legal entities never merge, even with shared payer/domain/SSO;
- same payer with independent legal entities remains separate / pending review;
- holding/franchise ambiguity becomes pending review;
- empty membership and contradictory evidence become isolated compat candidates per OAD-01;
- default D-01/D-02/D-03 boundary and mixed-data review;
- no secret, raw email, payment token, or Tax ID appears in exports;
- full one-to-one Workspace coverage and duplicate/missing/orphan detection;
- CSV round-trip and spreadsheet formula-injection protection.

## 7. Gate

This contract supports preparation only. TC-0201 remains blocked until:
1. the full inventory and report are generated from an authorized staging snapshot;
2. the owner approves a versioned mapping (100% coverage);
3. the owner confirms default-workspace disposition and threshold;
4. orphan/conflict cases are resolved;
5. the W-3 staging migration rehearsal and required database acceptance checks pass.

No staging/production DDL, credentials, deployment, or data cutover is part of this analyzer.
