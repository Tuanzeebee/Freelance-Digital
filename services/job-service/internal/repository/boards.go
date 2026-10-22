package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Task boards (plan 2026-10-21-dot2-phan-b). Positions are plain ints renumbered by the usecase under
// the board row lock, so there is no unique index on them.

// LockBoard reads a contract's board FOR UPDATE (ErrNotFound when it has none).
func (t *Tx) LockBoard(ctx context.Context, contractID uuid.UUID) (*entity.Board, error) {
	return t.board(ctx, contractID, " FOR UPDATE")
}

// Board reads a contract's board without locking it (ErrNotFound when it has none).
func (t *Tx) Board(ctx context.Context, contractID uuid.UUID) (*entity.Board, error) {
	return t.board(ctx, contractID, "")
}

func (t *Tx) board(ctx context.Context, contractID uuid.UUID, lock string) (*entity.Board, error) {
	var b entity.Board
	err := t.tx.QueryRow(ctx, `SELECT contract_id, template, label_names, created_at, updated_at
		FROM job.boards WHERE contract_id = $1`+lock, contractID).
		Scan(&b.ContractID, &b.Template, &b.LabelNames, &b.CreatedAt, &b.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Tx.Board: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.Board: %w", err)
	}
	return &b, nil
}

func labelNamesOf(b *entity.Board) map[string]string {
	if b.LabelNames == nil {
		return map[string]string{}
	}
	return b.LabelNames
}

// InsertBoard stores a new board.
func (t *Tx) InsertBoard(ctx context.Context, b *entity.Board) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.boards (contract_id, template, label_names, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5)`, b.ContractID, b.Template, labelNamesOf(b), b.CreatedAt, b.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.InsertBoard: %w", err)
	}
	return nil
}

// SaveBoard writes the template, label names and update time of an existing board.
func (t *Tx) SaveBoard(ctx context.Context, b *entity.Board) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.boards SET template = $2, label_names = $3, updated_at = $4 WHERE contract_id = $1`,
		b.ContractID, b.Template, labelNamesOf(b), b.UpdatedAt)
	if err != nil {
		return fmt.Errorf("Tx.SaveBoard: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveBoard: %w", ErrNotFound)
	}
	return nil
}

// --- columns

// BoardColumns reads a board's columns in order.
func (t *Tx) BoardColumns(ctx context.Context, contractID uuid.UUID) ([]entity.BoardColumn, error) {
	rows, err := t.tx.Query(ctx, `SELECT id, contract_id, name, position, is_done FROM job.board_columns
		WHERE contract_id = $1 ORDER BY position, id`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.BoardColumns: %w", err)
	}
	cols, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.BoardColumn, error) {
		var c entity.BoardColumn
		return c, r.Scan(&c.ID, &c.ContractID, &c.Name, &c.Position, &c.IsDone)
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.BoardColumns: %w", err)
	}
	return cols, nil
}

// InsertColumn stores a new column.
func (t *Tx) InsertColumn(ctx context.Context, c *entity.BoardColumn) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.board_columns (id, contract_id, name, position, is_done) VALUES ($1,$2,$3,$4,$5)`,
		c.ID, c.ContractID, c.Name, c.Position, c.IsDone); err != nil {
		return fmt.Errorf("Tx.InsertColumn: %w", err)
	}
	return nil
}

// SaveColumns writes name, position and is_done of each column. The columns that lose the done mark
// are written first, so the one-done-column index never sees two.
func (t *Tx) SaveColumns(ctx context.Context, cols []entity.BoardColumn) error {
	for _, wantDone := range []bool{false, true} {
		for _, c := range cols {
			if c.IsDone != wantDone {
				continue
			}
			if _, err := t.tx.Exec(ctx, `UPDATE job.board_columns SET name = $2, position = $3, is_done = $4 WHERE id = $1`,
				c.ID, c.Name, c.Position, c.IsDone); err != nil {
				return fmt.Errorf("Tx.SaveColumns: %w", err)
			}
		}
	}
	return nil
}

// DeleteColumn removes a column; the usecase only does so for an empty one (a card still pointing at it
// fails the foreign key).
func (t *Tx) DeleteColumn(ctx context.Context, id uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `DELETE FROM job.board_columns WHERE id = $1`, id); err != nil {
		return fmt.Errorf("Tx.DeleteColumn: %w", err)
	}
	return nil
}

// --- cards

const cardCols = `id, contract_id, column_id, position, title, description, to_char(due_date,'YYYY-MM-DD'), labels,
	milestone_seq, archived_at, created_at, updated_at`

// BoardCards reads every card of a board, archived ones included, by column position then card position.
func (t *Tx) BoardCards(ctx context.Context, contractID uuid.UUID) ([]entity.BoardCard, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+cardCols+` FROM job.board_cards c WHERE contract_id = $1
		ORDER BY (SELECT position FROM job.board_columns k WHERE k.id = c.column_id), position, created_at, id`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.BoardCards: %w", err)
	}
	cards, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.BoardCard, error) {
		var c entity.BoardCard
		err := r.Scan(&c.ID, &c.ContractID, &c.ColumnID, &c.Position, &c.Title, &c.Description, &c.DueDate, &c.Labels,
			&c.MilestoneSeq, &c.ArchivedAt, &c.CreatedAt, &c.UpdatedAt)
		if c.Labels == nil {
			c.Labels = []string{}
		}
		return c, err
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.BoardCards: %w", err)
	}
	return cards, nil
}

func cardArgs(c *entity.BoardCard) []any {
	labels := c.Labels
	if labels == nil {
		labels = []string{}
	}
	return []any{c.ID, c.ContractID, c.ColumnID, c.Position, c.Title, c.Description, c.DueDate, labels,
		c.MilestoneSeq, c.ArchivedAt, c.CreatedAt, c.UpdatedAt}
}

// InsertCard stores a new card.
func (t *Tx) InsertCard(ctx context.Context, c *entity.BoardCard) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.board_cards (id, contract_id, column_id, position, title, description,
			due_date, labels, milestone_seq, archived_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12)`, cardArgs(c)...); err != nil {
		return fmt.Errorf("Tx.InsertCard: %w", err)
	}
	return nil
}

// SaveCard writes every field of an existing card.
func (t *Tx) SaveCard(ctx context.Context, c *entity.BoardCard) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.board_cards SET contract_id = $2, column_id = $3, position = $4, title = $5,
			description = $6, due_date = $7::date, labels = $8, milestone_seq = $9, archived_at = $10, created_at = $11,
			updated_at = $12 WHERE id = $1`, cardArgs(c)...)
	if err != nil {
		return fmt.Errorf("Tx.SaveCard: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveCard: %w", ErrNotFound)
	}
	return nil
}

// SaveCardPositions writes column and position of each card (after a move renumbers them).
func (t *Tx) SaveCardPositions(ctx context.Context, cards []entity.BoardCard) error {
	for _, c := range cards {
		if _, err := t.tx.Exec(ctx, `UPDATE job.board_cards SET column_id = $2, position = $3 WHERE id = $1`,
			c.ID, c.ColumnID, c.Position); err != nil {
			return fmt.Errorf("Tx.SaveCardPositions: %w", err)
		}
	}
	return nil
}

// --- checklists

// ChecklistItems reads the checklist items of every card of a board, by card then position.
func (t *Tx) ChecklistItems(ctx context.Context, contractID uuid.UUID) ([]entity.ChecklistItem, error) {
	rows, err := t.tx.Query(ctx, `SELECT i.id, i.card_id, i.position, i.text, i.done, i.done_at
		FROM job.card_checklist_items i JOIN job.board_cards c ON c.id = i.card_id
		WHERE c.contract_id = $1 ORDER BY i.card_id, i.position`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.ChecklistItems: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.ChecklistItem, error) {
		var i entity.ChecklistItem
		return i, r.Scan(&i.ID, &i.CardID, &i.Position, &i.Text, &i.Done, &i.DoneAt)
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.ChecklistItems: %w", err)
	}
	return items, nil
}

// ReplaceChecklist replaces a card's checklist with items (their ids are kept, positions are as given).
func (t *Tx) ReplaceChecklist(ctx context.Context, cardID uuid.UUID, items []entity.ChecklistItem) error {
	if _, err := t.tx.Exec(ctx, `DELETE FROM job.card_checklist_items WHERE card_id = $1`, cardID); err != nil {
		return fmt.Errorf("Tx.ReplaceChecklist: %w", err)
	}
	for _, i := range items {
		if _, err := t.tx.Exec(ctx, `INSERT INTO job.card_checklist_items (id, card_id, position, text, done, done_at)
			VALUES ($1,$2,$3,$4,$5,$6)`, i.ID, cardID, i.Position, i.Text, i.Done, i.DoneAt); err != nil {
			return fmt.Errorf("Tx.ReplaceChecklist: %w", err)
		}
	}
	return nil
}

// --- events

// InsertBoardEvent appends one board event (the id and time are set when zero).
func (t *Tx) InsertBoardEvent(ctx context.Context, e *entity.BoardEvent) error {
	if e.ID == uuid.Nil {
		e.ID = uuid.New()
	}
	if e.At.IsZero() {
		e.At = time.Now().UTC()
	}
	if len(e.Data) == 0 {
		e.Data = json.RawMessage(`{}`)
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.board_events (id, contract_id, actor_id, action, card_id, data, at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, e.ID, e.ContractID, e.ActorID, e.Action, e.CardID, []byte(e.Data), e.At); err != nil {
		return fmt.Errorf("Tx.InsertBoardEvent: %w", err)
	}
	return nil
}

// BoardTimeline reads the newest limit board events of a contract with one of actions, newest first.
func (s *Store) BoardTimeline(ctx context.Context, contractID uuid.UUID, actions []string, limit int) ([]entity.BoardEvent, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, contract_id, actor_id, action, card_id, data, at FROM job.board_events
		WHERE contract_id = $1 AND action = ANY($2) ORDER BY at DESC, id DESC LIMIT $3`, contractID, actions, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.BoardTimeline: %w", err)
	}
	out, err := collectBoardEvents(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.BoardTimeline: %w", err)
	}
	return out, nil
}

func collectBoardEvents(rows pgx.Rows) ([]entity.BoardEvent, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.BoardEvent, error) {
		var e entity.BoardEvent
		var data []byte
		err := r.Scan(&e.ID, &e.ContractID, &e.ActorID, &e.Action, &e.CardID, &data, &e.At)
		e.Data = data
		return e, err
	})
}

// BoardRows reads the columns, cards (archived ones too) and checklist items of the boards of the given
// contracts, for list screens.
func (s *Store) BoardRows(ctx context.Context, contractIDs []uuid.UUID) ([]entity.BoardColumn, []entity.BoardCard, []entity.ChecklistItem, error) {
	cr, err := s.pool.Query(ctx, `SELECT id, contract_id, name, position, is_done FROM job.board_columns WHERE contract_id = ANY($1)`, contractIDs)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	cols, err := pgx.CollectRows(cr, func(r pgx.CollectableRow) (entity.BoardColumn, error) {
		var c entity.BoardColumn
		return c, r.Scan(&c.ID, &c.ContractID, &c.Name, &c.Position, &c.IsDone)
	})
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	kr, err := s.pool.Query(ctx, `SELECT `+cardCols+` FROM job.board_cards WHERE contract_id = ANY($1)`, contractIDs)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	cards, err := pgx.CollectRows(kr, func(r pgx.CollectableRow) (entity.BoardCard, error) {
		var c entity.BoardCard
		return c, r.Scan(&c.ID, &c.ContractID, &c.ColumnID, &c.Position, &c.Title, &c.Description, &c.DueDate, &c.Labels,
			&c.MilestoneSeq, &c.ArchivedAt, &c.CreatedAt, &c.UpdatedAt)
	})
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	ir, err := s.pool.Query(ctx, `SELECT i.id, i.card_id, i.position, i.text, i.done, i.done_at FROM job.card_checklist_items i
		JOIN job.board_cards c ON c.id = i.card_id WHERE c.contract_id = ANY($1)`, contractIDs)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	items, err := pgx.CollectRows(ir, func(r pgx.CollectableRow) (entity.ChecklistItem, error) {
		var i entity.ChecklistItem
		return i, r.Scan(&i.ID, &i.CardID, &i.Position, &i.Text, &i.Done, &i.DoneAt)
	})
	if err != nil {
		return nil, nil, nil, fmt.Errorf("Store.BoardRows: %w", err)
	}
	return cols, cards, items, nil
}
