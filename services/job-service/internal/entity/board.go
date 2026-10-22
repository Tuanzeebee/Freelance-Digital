package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Board is one row of job.boards: the task board of a signed contract (plan 2026-10-21-dot2-phan-b).
// Template is code | uiux | assets; LabelNames maps each of the six label colours to the name the
// freelancer gave it.
type Board struct {
	ContractID uuid.UUID         `json:"contract_id"`
	Template   string            `json:"template"`
	LabelNames map[string]string `json:"label_names"`
	CreatedAt  time.Time         `json:"created_at"`
	UpdatedAt  time.Time         `json:"updated_at"`
}

// BoardColumn is one row of job.board_columns. Exactly one column of a board has IsDone.
type BoardColumn struct {
	ID         uuid.UUID `json:"id"`
	ContractID uuid.UUID `json:"contract_id"`
	Name       string    `json:"name"`
	Position   int       `json:"position"`
	IsDone     bool      `json:"is_done"`
}

// BoardCard is one row of job.board_cards. DueDate is "YYYY-MM-DD"; an archived card (ArchivedAt set)
// is off the board and out of the progress.
type BoardCard struct {
	ID           uuid.UUID  `json:"id"`
	ContractID   uuid.UUID  `json:"contract_id"`
	ColumnID     uuid.UUID  `json:"column_id"`
	Position     int        `json:"position"`
	Title        string     `json:"title"`
	Description  string     `json:"description"`
	DueDate      *string    `json:"due_date"`
	Labels       []string   `json:"labels"`
	MilestoneSeq *int       `json:"milestone_seq"`
	ArchivedAt   *time.Time `json:"archived_at"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

// ChecklistItem is one row of job.card_checklist_items.
type ChecklistItem struct {
	ID       uuid.UUID  `json:"id"`
	CardID   uuid.UUID  `json:"card_id"`
	Position int        `json:"position"`
	Text     string     `json:"text"`
	Done     bool       `json:"done"`
	DoneAt   *time.Time `json:"done_at"`
}

// BoardEvent is one row of job.board_events (append-only): a change to the board, and the source of a
// chain event. Data carries the card title and the column names before and after, never more.
type BoardEvent struct {
	ID         uuid.UUID       `json:"id"`
	ContractID uuid.UUID       `json:"contract_id"`
	ActorID    uuid.UUID       `json:"actor_id"`
	Action     string          `json:"action"`
	CardID     *uuid.UUID      `json:"card_id"`
	Data       json.RawMessage `json:"data"`
	At         time.Time       `json:"at"`
}
