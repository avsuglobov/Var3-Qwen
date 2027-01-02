-- TC-W5-003: worker-scoped attachment/blob access for inbound TX-2.
-- Additive extension: TC-0107/0108 remain frozen. No worker UPDATE/DELETE
-- privilege is introduced; access is bounded by the approved W-3 mapping.
BEGIN;

DROP POLICY IF EXISTS worker_blob_select ON app.blobs;
CREATE POLICY worker_blob_select ON app.blobs
  FOR SELECT TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id,workspace_id));

DROP POLICY IF EXISTS worker_blob_insert ON app.blobs;
CREATE POLICY worker_blob_insert ON app.blobs
  FOR INSERT TO aiws_app
  WITH CHECK (app.fn_worker_scope_allows(tenant_id,workspace_id));

DROP POLICY IF EXISTS worker_message_attachment_select ON app.message_attachments;
CREATE POLICY worker_message_attachment_select ON app.message_attachments
  FOR SELECT TO aiws_app
  USING (app.fn_worker_scope_allows(tenant_id,workspace_id));

DROP POLICY IF EXISTS worker_message_attachment_insert ON app.message_attachments;
CREATE POLICY worker_message_attachment_insert ON app.message_attachments
  FOR INSERT TO aiws_app
  WITH CHECK (app.fn_worker_scope_allows(tenant_id,workspace_id));

COMMIT;
