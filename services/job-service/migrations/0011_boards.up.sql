-- Wave 2 part B (plan 2026-10-21-dot2-phan-b, B1–B15). One task board per signed contract, edited by the
-- freelancer only. Columns, cards and checklists are live state; board_events is the append-only
-- record of every change and the seventh source of the contract hash chain.
CREATE TABLE job.boards (
  contract_id UUID PRIMARY KEY REFERENCES job.contracts(id),
  template    TEXT NOT NULL CHECK (template IN ('code','uiux','assets')),
  label_names JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(label_names) = 'object'),
  created_at  TIMESTAMPTZ NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE job.board_columns (
  id          UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES job.boards(contract_id),
  name        TEXT NOT NULL,
  position    INT NOT NULL CHECK (position >= 0),
  is_done     BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX idx_board_columns_contract ON job.board_columns (contract_id, position);
-- exactly one "done" column is kept by the usecase; the index makes a second one impossible
CREATE UNIQUE INDEX uq_board_columns_done ON job.board_columns (contract_id) WHERE is_done;

CREATE TABLE job.board_cards (
  id            UUID PRIMARY KEY,
  contract_id   UUID NOT NULL REFERENCES job.boards(contract_id),
  column_id     UUID NOT NULL REFERENCES job.board_columns(id),
  position      INT NOT NULL CHECK (position >= 0),
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  due_date      DATE,
  labels        TEXT[] NOT NULL DEFAULT '{}'
                CHECK (labels <@ ARRAY['red','orange','yellow','green','blue','purple']::text[]),
  milestone_seq INT CHECK (milestone_seq BETWEEN 1 AND 5),
  archived_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_board_cards_column ON job.board_cards (column_id, position);
CREATE INDEX idx_board_cards_contract ON job.board_cards (contract_id);

CREATE TABLE job.card_checklist_items (
  id       UUID PRIMARY KEY,
  card_id  UUID NOT NULL REFERENCES job.board_cards(id),
  position INT NOT NULL CHECK (position >= 0),
  text     TEXT NOT NULL,
  done     BOOLEAN NOT NULL DEFAULT false,
  done_at  TIMESTAMPTZ
);
CREATE INDEX idx_card_checklist_card ON job.card_checklist_items (card_id, position);

CREATE TABLE job.board_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  actor_id    UUID NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('board_created','labels_set','column_added','column_renamed',
                'column_moved','column_done_marked','column_deleted','card_created','card_updated',
                'card_moved','card_reordered','card_done','card_archived','card_restored','checklist_checked')),
  card_id     UUID,
  data        JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(data) = 'object'),
  at          TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_board_events_contract ON job.board_events (contract_id, at);

CREATE TRIGGER board_events_append_only BEFORE UPDATE OR DELETE ON job.board_events
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER board_events_no_truncate BEFORE TRUNCATE ON job.board_events
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- the hash chain takes board events (plan B12)
ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event'));
