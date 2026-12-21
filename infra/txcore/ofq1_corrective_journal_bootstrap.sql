-- OFQ-1 corrective journal bootstrap (separate prerequisite operation).
-- Run only after B-01/B-02/B-03 approval, as the exact principal that owns
-- app.actor_context_keys and ops. The corrective runner never creates/repairs
-- this journal. This file is NOT part of infra/txcore/migrations/TC-0101..0108.
BEGIN;

CREATE TABLE ops.corrective_wave_journal (
    target_identity       text        NOT NULL,
    operation_id          text        NOT NULL,
    operation_version     text        NOT NULL,
    checksum_algorithm    text        NOT NULL,
    checksum              text        NOT NULL,
    outcome               text        NOT NULL,
    started_at            timestamptz NOT NULL,
    completed_at          timestamptz NOT NULL,
    session_user_name     text        NOT NULL,
    current_user_name     text        NOT NULL,
    runner_version        text        NOT NULL,
    evidence_ref          text,
    correlation_id        text        NOT NULL,
    CONSTRAINT corrective_wave_journal_pk
        PRIMARY KEY (target_identity, operation_id, operation_version),
    CONSTRAINT corrective_wave_journal_outcome_ck
        CHECK (outcome = 'SUCCEEDED')
);

REVOKE ALL ON TABLE ops.corrective_wave_journal FROM PUBLIC;
REVOKE CREATE ON SCHEMA ops FROM PUBLIC;

COMMIT;
