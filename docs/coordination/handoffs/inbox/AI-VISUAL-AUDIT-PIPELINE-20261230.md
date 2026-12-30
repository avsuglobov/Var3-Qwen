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
