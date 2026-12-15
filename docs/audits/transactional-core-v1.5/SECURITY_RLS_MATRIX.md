# SECURITY_RLS_MATRIX — Transactional Core v1.5

Сгенерировано из живых каталогов PostgreSQL 16.16/17.12 (2026-12-15, чистая установка `txcore_schema.sql` + `txcore_security.sql` v1.5). Раздел 4 (v1.5) добавляет проверку соответствия модели всех LOGIN-ролей — исполнителей запросов. Полную трассируемость см. в TEST_TRACEABILITY_MATRIX.md; контракт — SECURITY_CONTRACT.md.

## 1. Полная матрица таблиц (59)

| Таблица | Владелец | RLS ENABLE | FORCE RLS | Политик | App (aiws_app) | Operator (aiws_operator) | Readonly | Примечание |
|---|---|---|---|---|---|---|---|---|
| actor_context_keys | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) | TAC-хранилище; доступ только через SECURITY DEFINER (helper) |
| actor_context_nonces | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) | TAC-хранилище; доступ только через SECURITY DEFINER (helper) |
| actor_sessions | aiws_migrator | true | true | 2 | actor_sessions_self [SELECT] | actor_sessions_self [SELECT] | — (deny-all) | TAC: только собственная строка (actor_sessions_self, SELECT) |
| agents | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| ai_usage_ledger | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| analytics_grants | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| audit_events | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| blobs | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| calendar_events | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| channel_messages | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| contacts | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| conversations | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| document_attachments | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| documents | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| email_messages | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| integration_catalog | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| integration_cursors | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| integration_versions | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| invoice_status_history | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| invoices | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| knowledge_sources | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| lead_events | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| leads | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| message_attachments | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| messages | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| notification_recipients | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| notifications | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| operation_receipts | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) | append-only (REVOKE UPDATE/DELETE + триггер) |
| operations | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| operator_accounts | aiws_migrator | true | true | 2 | — (deny-all) | operator_self_read [SELECT] | — (deny-all) |  |
| payment_operations | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| plan_versions | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) | платформенный каталог; SELECT-грант без политик → строки скрыты от runtime |
| plans | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) | платформенный каталог; SELECT-грант без политик → строки скрыты от runtime |
| projection_checkpoints | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| public_routes | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| recovery_log | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| search_documents | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| secret_references | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| snapshot_blob_refs | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| subscriptions | aiws_migrator | true | true | 5 | subs_read [SELECT]; subs_update [UPDATE]; subs_write [INSERT] | subs_operator_read [SELECT] | — (deny-all) |  |
| supply_offers | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| supply_requests | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| support_grants | aiws_migrator | true | true | 5 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE]; support_grants_own_read [SELECT] | — (deny-all) |  |
| tasks | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| tenant_control | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |
| tenant_integrations | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| tenant_memberships | aiws_migrator | true | true | 5 | tm_insert [INSERT]; tm_read [SELECT]; tm_update [UPDATE] | tm_operator_read [SELECT] | — (deny-all) |  |
| tenants | aiws_migrator | true | true | 3 | tenants_read [SELECT] | tenants_operator_read [SELECT] | — (deny-all) |  |
| transactional_inbox | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| transactional_outbox | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| usage_reservations | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| users | aiws_migrator | true | true | 5 | users_insert [INSERT]; users_read [SELECT]; users_update [UPDATE] | users_operator_read [SELECT] | — (deny-all) |  |
| workflow_runs | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workflows | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workspace_control | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workspace_memberships | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workspace_settings | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workspace_snapshots | aiws_migrator | true | true | 4 | tenant_workspace_app [ALL] | operator_grant_read [SELECT]; operator_grant_write [UPDATE] | — (deny-all) |  |
| workspaces | aiws_migrator | true | true | 1 | — (deny-all) | — (deny-all) | — (deny-all) |  |

## 2. Политики по таблицам (детально)


### app.actor_context_keys

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.actor_context_nonces

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.actor_sessions

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| actor_sessions_self | SELECT | aiws_app,aiws_operator | (backend_pid = pg_backend_pid()) | — |
| migrator_full | ALL | aiws_migrator | true | true |

### app.agents

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.ai_usage_ledger

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.analytics_grants

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.audit_events

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.blobs

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.calendar_events

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.channel_messages

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.contacts

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.conversations

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.document_attachments

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.documents

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.email_messages

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.integration_catalog

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.integration_cursors

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.integration_versions

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.invoice_status_history

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.invoices

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.knowledge_sources

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.lead_events

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.leads

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.message_attachments

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.messages

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.notification_recipients

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.notifications

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.operation_receipts

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.operations

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.operator_accounts

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_self_read | SELECT | aiws_operator | (id = app.fn_operator_from_session()) | — |

### app.payment_operations

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.plan_versions

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.plans

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.projection_checkpoints

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.public_routes

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.recovery_log

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.search_documents

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.secret_references

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.snapshot_blob_refs

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.subscriptions

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| subs_operator_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, NULL::uuid, app.fn_operator_from_session(), 'read'::text) | — |
| subs_read | SELECT | aiws_app | app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) | — |
| subs_update | UPDATE | aiws_app | app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text) | app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text) |
| subs_write | INSERT | aiws_app | — | app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text) |

### app.supply_offers

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.supply_requests

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.support_grants

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| support_grants_own_read | SELECT | aiws_operator | (operator_id = app.fn_operator_from_session()) | — |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.tasks

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.tenant_control

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

### app.tenant_integrations

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.tenant_memberships

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| tm_insert | INSERT | aiws_app | — | app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text) |
| tm_operator_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, NULL::uuid, app.fn_operator_from_session(), 'read'::text) | — |
| tm_read | SELECT | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) OR (user_id = app.fn_session_actor_id())) | — |
| tm_update | UPDATE | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) OR (user_id = app.fn_session_actor_id())) | (((user_id = app.fn_session_actor_id()) AND (status = 'active'::text)) OR app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) |

### app.tenants

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| tenants_operator_read | SELECT | aiws_operator | app.fn_support_grant_allows(id, NULL::uuid, app.fn_operator_from_session(), 'read'::text) | — |
| tenants_read | SELECT | aiws_app | app.fn_actor_is_tenant_member(app.fn_session_actor_id(), id) | — |

### app.transactional_inbox

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.transactional_outbox

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.usage_reservations

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.users

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| users_insert | INSERT | aiws_app | — | ((id = app.fn_session_actor_id()) OR (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), app.fn_session_tenant_id()) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), app.fn_session_tenant_id(), 'manager'::text))) |
| users_operator_read | SELECT | aiws_operator | (app.fn_support_grant_allows(app.fn_session_tenant_id(), NULL::uuid, app.fn_operator_from_session(), 'read'::text) AND app.fn_actor_is_tenant_member(id, app.fn_session_tenant_id())) | — |
| users_read | SELECT | aiws_app | ((id = app.fn_session_actor_id()) OR (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), app.fn_session_tenant_id()) AND app.fn_actor_is_tenant_member(id, app.fn_session_tenant_id()))) | — |
| users_update | UPDATE | aiws_app | (id = app.fn_session_actor_id()) | (id = app.fn_session_actor_id()) |

### app.workflow_runs

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workflows

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workspace_control

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workspace_memberships

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workspace_settings

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workspace_snapshots

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |
| operator_grant_read | SELECT | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read'::text) | — |
| operator_grant_write | UPDATE | aiws_operator | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) | app.fn_support_grant_allows(tenant_id, workspace_id, app.fn_operator_from_session(), 'read_write'::text) |
| tenant_workspace_app | ALL | aiws_app | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) | (app.fn_actor_is_tenant_member(app.fn_session_actor_id(), tenant_id) AND (((app.fn_session_scope() = 'tenant'::text) AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), tenant_id, 'manager'::text)) OR ((workspace_id = app.fn_session_workspace_id()) AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), workspace_id, tenant_id)))) |

### app.workspaces

| Политика | Команда | Роли | USING | WITH CHECK |
|---|---|---|---|---|
| migrator_full | ALL | aiws_migrator | true | true |

## 3. Инварианты матрицы (проверено тестами BASE/RLS/GRANT/ROLE/MIGRATION/REPEAT)

1. ENABLE + FORCE RLS на всех 59 таблицах (BASE-06, REPEAT-02).
2. aiws_readonly не имеет НИ ОДНОЙ политики на клиентских данных — строк не видит вовсе (RLS deny-all); аналитика только через агрегат app.fn_analytics_usage_monthly (RLS-44, GRANT-02).
3. aiws_operator: INSERT/DELETE политик нет → deny by default (GRANT-04/05).
4. Таблицы без политик для runtime (каталоги, TAC-хранилище) — недоступны (GRANT-03, ACT-14/15).
5. aiws_rls_helper — единственный BYPASSRLS; без членов; минимальные табличные гранты (ROLE-01..05).
6. Снапшот политик/ACL/ролей стабилен при повторном применении security-контракта (REPEAT-01..03); v1.5: снапшот включает атрибуты LOGIN-ролей.

## 4. LOGIN-роли: соответствие модели доступа (v1.5, P0-LR)

Все роли, способные читать или изменять данные, проходят проверку соответствия заявленной модели: атрибуты, членства (прямые и транзитивные), прямые привилегии, возможность обхода RLS — проверяются из живого каталога при каждом применении `txcore_security.sql` §1c и негативными тестами.

| Роль (исполнитель запросов) | Привилегии (откуда) | Применяемые политики | Может обойти RLS? | Тесты |
|---|---|---|---|---|
| `app_login` (через `aiws_app`) | DML схеме app — по членству в `aiws_app` (наследование) | `tenant_workspace_app` (+ специализ: tenants_read, tm_*, subs_*, users_*, actor_sessions_self) | Нет: атрибуты NOSUPERUSER/NOBYPASSRLS нормализуются (LR-01/05/06); прямой ACL нулевой (LR-04/12); SET ROLE в привилегированные роли запрещён (LR-16); транзитивная достижимость внутри `aiws_app` (LR-03) | LR-01…16, RLS-01…45, REPEAT-01…03 |
| `op_login`, `op2_login` (через `aiws_operator`) | SELECT на все таблицы + UPDATE бизнес-списка — по членству | `operator_grant_read`/`operator_grant_write`, `operator_self_read`, `actor_sessions_self` | Нет: те же нормализации; доступ к строкам только по действующему support grant | LR-01…16, RLS-17…25, OP, SCOPE, SGR |
| `op3_login` (через `aiws_operator` + `aiws_grant_admin`) | как operator + EXECUTE lifecycle-функций | operator-политики; lifecycle — SECURITY DEFINER с внутренней авторизацией по членству | Нет: dual-role членство входит в контракт точно (LR-02); migrator/helper недостижимы (LR-03/16) | LR-01…16, SGR, ACT-16…18 |
| `ga_login`, `ga2_login` (через `aiws_grant_admin`) | EXECUTE lifecycle/аналитических грант-функций | политики не дают строк данных; доступ к данным — только через SD-функции | Нет: BYPASSRLS исключён (LR-01); прямой EXECUTE сверх матрицы отзывается (LR-13/14) | LR-01…16, GRANT-06, SGR |
| `ro_login`, `bi_login` (через `aiws_readonly`) | каталоги платформы + SD-агрегат | политик для `aiws_readonly` нет → deny-all на клиентских данных | Нет: `pg_read_all_data` и прочие `pg_*` членства отзываются (LR-10) | LR-01…16, RLS-44, GRANT-02 |
| Любая LOGIN-роль → `aiws_migrator`/`aiws_rls_helper` | — | — | Невозможно: ни прямого, ни транзитивного членства; SET ROLE запрещён | LR-03/09/11/16 |

Дополнительные гарантии v1.5: дрейф атрибутов (SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION), неразрешённых членств и прямых ACL устраняется при каждом применении security SQL и проверяется фактическим отказом, а не отсутствием ошибки SQL (LR-05…15); неизвестная привилегированная LOGIN-роль прерывает применение скрипта (fail-closed, LR-15).

