# Commercial Owner Approval Evidence — Post-Deploy Runbook

## Purpose and safety

This procedure records a separately verified human commercial-owner decision for exactly one plan publication or manual Tenant subscription activation. It does not publish a plan, activate a subscription, collect payment, or authorize a production deployment.

Do not run this procedure until the production database has the approved W-4 migration set, the Platform Operator grant is separately provisioned, the owner identity is independently verified, and the approval artifact is retained in the organization's controlled evidence store. No credentials, identity documents, personal data or secrets belong in Git, CLI arguments, CI logs or this repository.

The CLI records the approval; it is not an identity provider and cannot itself prove that the human approver is the legal/commercial owner. The human verification and approval artifact must be performed and retained out of band by the authorized owner process.

## Required separation

- Commercial owner approves the exact terms.
- A different active Platform Operator issues the approval evidence record.
- A different Platform Operator executes the publication/activation operation (the runtime also rejects the owner as executor).
- The evidence is one-time, action-specific, target-specific, terms-specific and time-limited.
- A database trigger independently checks the issuer's active Platform Operator grant and only permits fresh evidence insertion.
- Audit failure rolls back issuance. Evidence rows cannot be deleted or edited; only issued-to-consumed or issued-to-revoked transitions are permitted.

## Canonical terms file

The CLI reads a JSON file with `actionType`, `targetId` and `terms`. It recursively sorts object keys and preserves array order before computing SHA-256.

Plan publication:
```json
{
  "actionType": "plan.publish",
  "targetId": "<plan-version-uuid>",
  "terms": {
    "planId": "<plan-uuid>",
    "version": 1,
    "currency": "RUB",
    "amountMinor": 10000,
    "billingInterval": "month",
    "entitlements": {
      "ai.period_tokens": 0,
      "workspaces.max": 0,
      "users.active.max": 0,
      "leads.max": 0,
      "integrations.max": 0
    }
  }
}
```

The example values above are illustrative only and must not be used as approved commercial terms. Replace them only with actual owner-approved values.

Subscription activation uses:
```json
{
  "actionType": "subscription.activate",
  "targetId": "<subscription-uuid>",
  "terms": {
    "tenantId": "<tenant-uuid>",
    "planVersionId": "<published-plan-version-uuid>",
    "periodStart": "2026-12-01T00:00:00.000Z",
    "periodEnd": "2027-01-01T00:00:00.000Z"
  }
}
```

Timestamps must match the persisted PostgreSQL timestamps exactly after UTC ISO-8601 normalization. The runtime recomputes the digest from locked database rows; any changed field makes the evidence unusable.

## Issuance

Use a protected host and approved secret-injection mechanism for `DATABASE_URL`. Never paste connection strings into chat or commit them.

```bash
AIWS_COMMERCIAL_APPROVAL_CONFIRM='ISSUE COMMERCIAL OWNER APPROVAL' \
node web/scripts/issue-commercial-owner-approval.mjs \
  --issued-by '<active-platform-operator-id>' \
  --approved-by '<verified-owner-user-id>' \
  --approval-ref '<controlled-approval-record-id>' \
  --identity-evidence-ref '<controlled-identity-verification-record-id>' \
  --terms-file '/secure/path/approved-terms.json' \
  --approved-at '<owner-approval-ISO-8601>' \
  --expires-at '<future-ISO-8601>' \
  --expected-database '<exact-database-name>' \
  --confirm-target
```

The output includes `approvalEvidenceId`. Treat it as an operational reference, not a secret. The subsequent internal commercial action must supply this UUID as `approval.evidenceId`. It is consumed in the same database transaction as the action. Reusing it, changing the target or terms, or executing after expiry fails closed.

## Verification and revocation

Read-only verification:
```sql
SELECT id, action_type, target_id, terms_sha256, approval_ref,
       approved_by, issued_by, approved_at, issued_at, expires_at,
       status, consumed_by, consumed_at, revoked_by, revoked_at
  FROM saas_commercial_owner_approvals
 WHERE id = '<approval-evidence-uuid>';
```

To revoke an unused record, an authorized operational procedure may transition it once from `issued` to `revoked`, setting `revoked_by` and `revoked_at`, and write an audit event in the same transaction. Do not edit or delete the evidence row.

## Explicit non-authorizations

This runbook does not authorize applying migrations to staging/production, creating a Platform Operator grant, deploying code, publishing any plan, activating payment collection, connecting a payment provider, processing charges/refunds, or enabling critical OFQ-1 operations. Those require separate approvals and operational controls.
