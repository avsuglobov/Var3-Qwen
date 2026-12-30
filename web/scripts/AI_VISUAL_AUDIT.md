# AI Visual Audit Pipeline

Evidence-first review pipeline for PG16/PG17 artifacts from the UI-аудит workflow.

## Local run

Download and extract the two PG artifacts from the same exact UI audit run. Each directory must contain manifest.csv and aiws-audit-pairs.zip.

```bash
python3 -m pip install pillow numpy
python3 scripts/visual-audit.py run --pg16 /path/to/pg16 --pg17 /path/to/pg17 --out visual-audit-output --expected-pairs 198
```

This validates paired images, writes SHA-256 inventory, creates section contact sheets, compares PG16↔PG17 for the same theme, and creates Markdown/HTML/JSON/CSV reports. A run without AI deliberately records every item as NOT_REVIEWED and keeps overall status PENDING_AI_REVIEW.

## Full-resolution AI review (opt-in)

Only enable this for artifacts containing approved synthetic/demo data. Full-resolution screenshot pairs are transmitted to the configured OpenAI-compatible vision endpoint. Do not send customer/production data without the applicable data-owner/privacy approval.

```bash
export OPENAI_API_KEY=...
export VISUAL_AUDIT_MODEL=gpt-4.1-mini
python3 scripts/visual-audit.py run --pg16 /path/to/pg16 --pg17 /path/to/pg17 --out visual-audit-output --expected-pairs 198 --ai-review
```

Optional: OPENAI_BASE_URL=https://api.openai.com/v1. The checkpoint cache reuses a result only when image SHA-256, model and prompt version match. Byte-identical PG16/PG17 images are sent once, but each database/image instance receives a separate REVIEWED or REUSED_IDENTICAL_IMAGE ledger row. API errors remain REVIEW_ERROR; no missing or failed item is marked reviewed. AI mode exits non-zero unless all required instances have validated responses.

## Output

- report.md, index.html, report.json: status, findings and human verification queue.
- inventory.json: source manifest, dimensions and SHA-256.
- review-manifest.csv, ai-review.json, ai-review-cache.jsonl: review provenance/checkpoints.
- contact-sheets/: section indexes only; never substitutes for full-resolution review.
- comparison.csv, comparisons.json, diffs/: PG16↔PG17 pixel and approximate SSIM triage, separately for Light and Dark.
- annotated/: screenshot copies with finding bounding boxes.

The 12 manifest groups lacking one theme are recorded as unpaired coverage notes and are not silently counted as pairs. Pixel/SSIM thresholds are triage signals, not design acceptance rules. Critical/Major and low-confidence findings require human browser verification.

## GitHub Actions

Run the AI Visual Audit workflow manually with the source UI audit run ID. AI review defaults off. To enable it, configure the OPENAI_API_KEY repository secret and explicitly select ai_review=true. A successful no-AI workflow means inventory/comparison/report generation succeeded, not that the visual review is complete.

CI runs the Python regression suite through the Vitest wrapper in `tests/visual-audit.test.mjs`; the dedicated manual workflow also runs it before downloading artifacts.
