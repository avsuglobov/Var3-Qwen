# AI-VISUAL-AUDIT-PIPELINE-20261230 — implementation handoff

**Status at start:** IN PROGRESS  
**Role:** DESIGN / visual quality engineering  
**Owner authorization:** explicit confirmation in project conversation on 2026-12-30 to implement the complete seven-stage pipeline in the existing branch `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`; no new branch or PR.  
**Coordination baseline:** `a0de79be99b6f5d0ec7f335fd5f7031e3ad2c323`  
**Product baseline:** `main@b93751331bd12a7b7e32db38946447afdaf5383e`  
**Task branch baseline:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230@8392bd186038e411004c781d9c0818b31210eece` (7 ahead / 0 behind main at start; no open PRs).  
**Latest verified branch CI:** run [#52749760999](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52749760999), SUCCESS on the baseline SHA.  
**Source audit evidence:** UI audit run [#52749927574](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52749927574), SUCCESS on the same SHA; PG16 artifact `18240738616`, PG17 artifact `18242240571`.

## Scope

Implement an evidence-first AI Visual Audit pipeline for the existing UI audit artifacts. Do not modify application runtime behavior, tenant/security/CORE paths, production data, or main. Do not create a branch or PR. Coordination is updated only by this unique handoff file.

## Seven-stage plan

1. **Artifact inventory:** ingest PG16/PG17 workflow artifacts, validate zip integrity, manifest rows, paired Light/Dark groups, exact file coverage, image dimensions, SHA-256, and PG16/PG17 filename parity. Fail closed on missing/duplicate/corrupt images.
2. **Contact sheets:** create section-grouped contact sheets with stable screenshot labels; explicitly treat these as navigation aids only, never as full-resolution review evidence.
3. **Full-resolution AI review:** submit each unique full-resolution pair to a configured vision model through an OpenAI-compatible API. Persist per-image checkpoints, reuse results only for byte-identical SHA-256 images, and record every PG16/PG17 instance as REVIEWED / REUSED_IDENTICAL_IMAGE / REVIEW_ERROR / NOT_REVIEWED. Never infer review completion from a contact sheet.
4. **Cross-comparison:** compare PG16 against PG17 for the same screenshot and same theme (left Light half and right Dark half); produce pixel-diff and approximate SSIM triage, overlays and difference images. Never compare Light directly with Dark.
5. **Defect classification:** validate model output against category/severity/confidence/bounding-box schema; retain evidence, recommendations and screenshot coordinates; consolidate repeated findings in the report without discarding per-image provenance.
6. **Human verification:** queue all Critical/Major and low-confidence findings for browser reproduction; keep human verification distinct from AI review and do not claim it happened automatically.
7. **Final evidence report:** produce JSON/CSV/Markdown/HTML reports, review completeness ledger, contact sheets, comparison artifacts and annotated screenshots. Overall status stays PENDING_AI_REVIEW unless every required image instance has a validated vision result; Major/Critical findings require human verification before acceptance.

## Acceptance criteria

- Both artifact inputs have 408 manifest snapshots and 198 paired Light/Dark images (configurable expected count).
- Each image is uniquely inventoried by database, filename and SHA-256.
- PG16/PG17 inventories have exact filename parity and equal image dimensions.
- Contact sheets cover every pair and are indexed by section.
- Every pair instance has an explicit review status; API failure, missing key, invalid JSON or missing image cannot be counted as reviewed.
- Image diffs are only same-page/same-theme PG16↔PG17 comparisons; outputs include numeric metrics and visual overlays.
- Every finding includes category, severity, confidence, description, recommendation and normalized bounding box.
- HTML/Markdown reports include unresolved review count, AI findings, human verification queue and direct artifact paths.
- Tests cover inventory validation, archive path safety, duplicate/missing files, theme pairing, comparison and fail-closed review states.
- CI workflow is manual and artifact-run-ID scoped; AI transmission is opt-in and requires a configured secret. No screenshots are sent to an external model by default.

## Evidence available at start

The PG16 and PG17 archives were downloaded from run #1246 and extracted locally. Each contains 408 manifest rows and 198 paired PNGs; each has 12 manifest groups without both themes (these are retained as unpaired coverage notes, not silently counted as pairs). The 198 pair PNGs combine the Light and Dark screen halves. PG16 and PG17 filenames match exactly; 163 pair files are byte-identical and 35 differ, so cross-version comparison remains necessary.

## Guardrails / known limitations

- Existing screenshots are test-fixture artifacts; before enabling an external vision API, confirm they contain only approved synthetic/demo data. AI review is opt-in.
- Pixel/perceptual metrics are triage signals, not design judgments or universal pass/fail thresholds.
- Touch target size and WCAG conformance must not be conflated.
- A successful workflow is not proof of zero design defects.
- Full browser reproduction and final design acceptance remain human decisions.
- No main changes, merge, PR creation, deployment, database mutation or product runtime change is authorized by this task.

## Initial status

- Coordination gate: read; live branch routing rechecked.
- Product branch: exists; 7 ahead / 0 behind main; exact initial SHA recorded above.
- Open PRs: none.
- Baseline CI: PASS.
- Existing UI audit: PASS (PG16 + PG17), artifacts available.
- Implementation: IN PROGRESS.
- AI vision review on the existing artifacts: NOT RUN (no external AI API key/explicit opt-in supplied in this execution).
- Human browser verification: NOT RUN.


## Implementation update — 2026-12-30

**Work branch:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`  
**Latest observed branch commit:** `07bf766e7daddb0ab946ef1dc07289c2f63e1640` (22 commits ahead / 0 behind `main@b93751331bd12a7b7e32db38946447afdaf5383e`; no open PR).  
**Coordination handoff plan commit:** `8c28209337c9d23abc0145a88e174b4e7f4087cb`.

### Implemented files

- `.github/workflows/ai-visual-audit.yml` — manual run-ID scoped artifact workflow; push-triggered Python unit job; AI review opt-in only.
- `web/scripts/visual-audit.py` — artifact validation/inventory, zip safety, SHA-256, Light/Dark pairing, section contact sheets, PG16↔PG17 per-theme pixel + approximate SSIM triage, opt-in vision API review, resumable image-hash/model/prompt cache, strict finding schema, screenshot annotations, recurring-finding consolidation, per-image review ledger, HTML/Markdown/JSON/CSV reports.
- `web/tests/visual-audit.test.py` and `web/tests/visual-audit.test.mjs` — inventory, missing theme, zip traversal, identical image diff, API-secret fail-closed regression coverage; Vitest wrapper installs Pillow/NumPy and invokes Python tests.
- `web/scripts/AI_VISUAL_AUDIT.md` — local usage, API opt-in/data handling, outputs and acceptance limits.
- `web/package.json` — `visual-audit`, `visual-audit:test`, `visual-audit:check` commands.

### Commits on the task branch

`115e071b32a9335eac0a0b7023307a5084e5d892`, `29deedbd44b7ebd98227dc4d93aa83fc6929c3ca`, `a6a286b0ccf5de4ff746971e7a936a782975a2fd`, `f27fde8f47be22fe03bc804a186f7913d4ff7e8a`, `d812a4cb8f19cdf66c00494bae1efd673bcd2bee`, `236512d534d51c8a1ee36b8b7cc0a55b1b564bd3`, `901e25e5520f9f5ac922434f4747045dce591de4`, `29dd8cdef11e913e13f337236a8167282b061bfa`, `2b0cbb721d6d0de2d769720e3267899a00449b30`, `efbf9386847f5f39e2e0fa267500e702fa0844fa`, `5240e5a80431b50a0f274840029e688d797c421f`, `b47c2b92c5ad1c920a12f0d0c37e53b4022aac51`, `977ddbde2d6f2af251fbe0fa7864325df16c548f`, `172584656076d0c23d29d3dca203c5f67bd0da73`, `07bf766e7daddb0ab946ef1dc07289c2f63e1640`.

### Evidence / verification status

- Existing source UI audit run #1246: PG16 artifact `18240738616`, PG17 artifact `18242240571`; each archive was locally extracted and inspected. Each manifest has 408 snapshots, 198 complete Light/Dark pairs and 12 unpaired manifest groups. The 198 pair PNG filenames match across PG16/PG17; 163 files are byte-identical and 35 differ.
- A local offline implementation/prototype pass on those artifacts generated inventories/contact sheets and 396 same-theme PG16↔PG17 comparisons. It found 2 per-theme perceptual threshold flags. This is triage evidence only; it is not an AI visual review or design acceptance.
- Exact committed pipeline's GitHub CI and dedicated push-triggered Python test run were queued when last checked: CI run `52761350046`; AI Visual Audit workflow run `52761350083`. The latter's Python unit job was queued and its artifact-review job was correctly skipped for the push event. No PASS is claimed until these jobs finish on the exact current SHA.
- AI vision review: **NOT RUN**; no API key/explicit opt-in was supplied. All images must remain `NOT_REVIEWED` until a validated response is recorded.
- Human browser verification: **NOT RUN**.
- Manual workflow dispatch from this task branch was not executed. The workflow is ready for use when the repository permits dispatching that workflow ref; no PR/merge was created.
- No application runtime, CORE/backend, database, migrations, production configuration or `main` changes. No PR created.

### Current status

**IMPLEMENTED / READY FOR CI VERIFICATION; AI REVIEW PENDING; HUMAN VERIFICATION NOT RUN.** The pipeline deliberately cannot claim a complete visual audit without full-resolution vision results for all 396 PG/image instances (byte-identical images may reuse a validated response with explicit ledger status) and human verification of Critical/Major or low-confidence findings.


### Exact-head workflow refresh

The branch's latest commit is confirmed as `07bf766e7daddb0ab946ef1dc07289c2f63e1640` (22 ahead / 0 behind main). Exact-head workflows have now been observed:
- CI run [#52761546540](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52761546540): **QUEUED**.
- AI Visual Audit push/unit run [#52761546634](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52761546634): Python regression job **QUEUED**; the artifact-review job is **SKIPPED** as expected for a push event (manual workflow_dispatch is the artifact-processing entry point).
Earlier queued runs #52761350046/#52761350083 correspond to the preceding implementation SHA and are superseded for exact-head verification. No workflow result is marked PASS yet.
