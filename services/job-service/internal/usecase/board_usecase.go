package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// BoardUsecase runs the task board of a signed contract (plan 2026-10-21-dot2-phan-b). Only the
// contract's freelancer writes; the client and moderators read. Every write locks job, contract and board
// in that order (the order ContractUsecase.locked uses, so Cancel never deadlocks with it), appends one
// board event and one job.board_changed to the outbox.
type BoardUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewBoardUsecase returns a BoardUsecase. Timestamps are UTC at Postgres precision.
func NewBoardUsecase(store *repository.Store) *BoardUsecase {
	return &BoardUsecase{store: store, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// Actions of board_events that the contract timeline shows (B11); the others are recorded and hidden.
var timelineActions = []string{"card_created", "card_moved", "card_done", "checklist_checked"}

const timelineLimit = 50

// BoardCardView is a card with its checklist.
type BoardCardView struct {
	entity.BoardCard
	Checklist []entity.ChecklistItem `json:"checklist"`
}

// BoardColumnView is a column with its active cards in order.
type BoardColumnView struct {
	entity.BoardColumn
	Cards []BoardCardView `json:"cards"`
}

// BoardView is what every board read and write returns. Board is nil until the freelancer creates it.
type BoardView struct {
	Board             *entity.Board       `json:"board"`
	Columns           []BoardColumnView   `json:"columns"`
	Archived          []BoardCardView     `json:"archived"`
	Summary           BoardSummary        `json:"summary"`
	Timeline          []entity.BoardEvent `json:"timeline"`
	Locked            bool                `json:"locked"` // the contract is cancelled or terminated: read-only for both sides
	MyRole            string              `json:"my_role"`
	SuggestedTemplate string              `json:"suggested_template"`
	Milestones        []entity.Milestone  `json:"milestones"`
	MilestoneProgress []MilestoneProgress `json:"milestone_progress"` // one per milestone, in their order
}

// boardState is a board as loaded under its lock.
type boardState struct {
	c     *entity.Contract
	b     *entity.Board
	cols  []entity.BoardColumn
	cards []entity.BoardCard
	items []entity.ChecklistItem
}

// change is what a write did, for its board event.
type change struct {
	action string
	cardID *uuid.UUID
	data   map[string]any
}

func (s *boardState) col(id uuid.UUID) *entity.BoardColumn {
	for i := range s.cols {
		if s.cols[i].ID == id {
			return &s.cols[i]
		}
	}
	return nil
}

func (s *boardState) card(id uuid.UUID) *entity.BoardCard {
	for i := range s.cards {
		if s.cards[i].ID == id {
			return &s.cards[i]
		}
	}
	return nil
}

// active returns the cards on the board (not archived) in column colID, by position.
func (s *boardState) active(colID uuid.UUID) []*entity.BoardCard {
	var out []*entity.BoardCard
	for i := range s.cards {
		if c := &s.cards[i]; c.ColumnID == colID && c.ArchivedAt == nil {
			out = append(out, c)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Position < out[j].Position })
	return out
}

func (s *boardState) activeCount() int {
	n := 0
	for _, c := range s.cards {
		if c.ArchivedAt == nil {
			n++
		}
	}
	return n
}

func (s *boardState) checklist(cardID uuid.UUID) []entity.ChecklistItem {
	var out []entity.ChecklistItem
	for _, it := range s.items {
		if it.CardID == cardID {
			out = append(out, it)
		}
	}
	return out
}

// renumber gives the cards positions 0..n-1 in list order.
func renumber(list []*entity.BoardCard) []entity.BoardCard {
	out := make([]entity.BoardCard, len(list))
	for i, c := range list {
		c.Position = i
		out[i] = *c
	}
	return out
}

// clamp keeps a position inside 0..n: another tab may have changed the column since this one loaded.
func clamp(pos, n int) int { return max(0, min(pos, n)) }

// lockedBoard runs fn on the board of contract id for its freelancer, with job, contract and board
// locked in that order. A cancelled contract is read-only (ErrBoardLocked). It appends the event fn
// describes, tells both parties' open screens, and touches the board.
func (u *BoardUsecase) lockedBoard(ctx context.Context, v Viewer, id uuid.UUID, fn func(tx *repository.Tx, s *boardState) (change, error)) error {
	c0, err := u.store.ContractByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if err := writerCheck(c0, &v); err != nil {
		return err
	}
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := lockJob(ctx, tx, c0.JobID); err != nil {
			return err
		}
		c, err := tx.LockContract(ctx, id)
		if err != nil {
			return err
		}
		switch c.Status {
		case contractSigned:
		case contractCancelled, contractTerminated, contractCompleted:
			return ErrBoardLocked
		default:
			return ErrInvalidState
		}
		b, err := tx.LockBoard(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		s := &boardState{c: c, b: b}
		if s.cols, err = tx.BoardColumns(ctx, id); err != nil {
			return err
		}
		if s.cards, err = tx.BoardCards(ctx, id); err != nil {
			return err
		}
		if s.items, err = tx.ChecklistItems(ctx, id); err != nil {
			return err
		}
		ch, err := fn(tx, s)
		if err != nil {
			return err
		}
		return u.record(ctx, tx, s, v.AccountID, ch)
	})
}

// writerCheck is who may write: the freelancer. Anyone who cannot see the contract gets ErrNotFound.
func writerCheck(c *entity.Contract, v *Viewer) error {
	switch contractRole(c, v) {
	case partyFreelancer:
		return nil
	case "":
		return ErrNotFound
	}
	return ErrForbidden
}

// record appends the board event and the job.board_changed signal and touches the board.
func (u *BoardUsecase) record(ctx context.Context, tx *repository.Tx, s *boardState, actor uuid.UUID, ch change) error {
	data, err := json.Marshal(ch.data)
	if err != nil {
		return fmt.Errorf("record: %w", err)
	}
	now := u.now()
	if err := tx.InsertBoardEvent(ctx, &entity.BoardEvent{ContractID: s.c.ID, ActorID: actor, Action: ch.action, CardID: ch.cardID,
		Data: data, At: now}); err != nil {
		return err
	}
	s.b.UpdatedAt = now
	if err := tx.SaveBoard(ctx, s.b); err != nil {
		return err
	}
	return enqueueJobEvent(ctx, tx, TopicBoardChanged, boardChangedEvent(s.c))
}

// write runs a lockedBoard change and returns the board as the caller now sees it.
func (u *BoardUsecase) write(ctx context.Context, op string, v Viewer, id uuid.UUID, fn func(tx *repository.Tx, s *boardState) (change, error)) (*BoardView, error) {
	if err := u.lockedBoard(ctx, v, id, fn); err != nil {
		return nil, fmt.Errorf("BoardUsecase.%s: %w", op, err)
	}
	return u.Get(ctx, &v, id)
}

// Create makes the board of a signed contract from a template; lang (VN or EN) picks the column names.
func (u *BoardUsecase) Create(ctx context.Context, v Viewer, contractID uuid.UUID, template, lang string) (*BoardView, error) {
	fields := map[string]string{}
	if !slices.Contains(boardTemplateNames, template) {
		fields["template"] = "must be one of: " + strings.Join(boardTemplateNames, ", ")
	}
	if _, ok := boardTemplates[lang]; !ok {
		fields["lang"] = "must be VN or EN"
	}
	if len(fields) > 0 {
		return nil, fmt.Errorf("BoardUsecase.Create: %w", &ValidationError{Fields: fields})
	}
	err := func() error {
		c0, err := u.store.ContractByID(ctx, contractID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := writerCheck(c0, &v); err != nil {
			return err
		}
		return u.store.InTx(ctx, func(tx *repository.Tx) error {
			if _, err := lockJob(ctx, tx, c0.JobID); err != nil {
				return err
			}
			c, err := tx.LockContract(ctx, contractID)
			if err != nil {
				return err
			}
			if c.Status != contractSigned {
				return ErrInvalidState
			}
			if _, err := tx.LockBoard(ctx, contractID); err == nil {
				return ErrBoardExists
			} else if !errors.Is(err, repository.ErrNotFound) {
				return err
			}
			now := u.now()
			b := &entity.Board{ContractID: contractID, Template: template, LabelNames: map[string]string{}, CreatedAt: now, UpdatedAt: now}
			if err := tx.InsertBoard(ctx, b); err != nil {
				var pg *pgconn.PgError
				if errors.As(err, &pg) && pg.Code == "23505" {
					return ErrBoardExists
				}
				return err
			}
			names := boardTemplates[lang][template]
			for i, name := range names {
				if err := tx.InsertColumn(ctx, &entity.BoardColumn{ID: uuid.New(), ContractID: contractID, Name: name, Position: i,
					IsDone: i == len(names)-1}); err != nil {
					return err
				}
			}
			return u.record(ctx, tx, &boardState{c: c, b: b}, v.AccountID, change{action: "board_created", data: map[string]any{"template": template}})
		})
	}()
	if err != nil {
		return nil, fmt.Errorf("BoardUsecase.Create: %w", err)
	}
	return u.Get(ctx, &v, contractID)
}

// Get returns the board to the contract's parties or a moderator; anyone else gets ErrNotFound.
func (u *BoardUsecase) Get(ctx context.Context, v *Viewer, contractID uuid.UUID) (*BoardView, error) {
	cw, err := u.store.ContractWithJobByID(ctx, contractID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("BoardUsecase.Get: %w", err)
	}
	c := cw.Contract
	role := contractRole(c, v)
	if role == "" {
		return nil, ErrNotFound
	}
	j, err := u.store.JobByID(ctx, c.JobID)
	if err != nil {
		return nil, fmt.Errorf("BoardUsecase.Get: %w", err)
	}
	out := &BoardView{Columns: []BoardColumnView{}, Archived: []BoardCardView{}, Timeline: []entity.BoardEvent{},
		Locked: c.Status == contractCancelled || c.Status == contractTerminated || c.Status == contractCompleted, MyRole: role, SuggestedTemplate: SuggestedTemplate(j.Category),
		Summary: SummarizeBoard(nil, nil, nil, u.now())}
	if out.Milestones, err = u.store.Milestones(ctx, contractID); err != nil {
		return nil, fmt.Errorf("BoardUsecase.Get: %w", err)
	}
	out.MilestoneProgress = MilestoneSummaries(nil, nil, nil, out.Milestones, u.now())
	s := &boardState{c: c}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		if s.b, err = tx.Board(ctx, contractID); err != nil {
			return err
		}
		if s.cols, err = tx.BoardColumns(ctx, contractID); err != nil {
			return err
		}
		if s.cards, err = tx.BoardCards(ctx, contractID); err != nil {
			return err
		}
		s.items, err = tx.ChecklistItems(ctx, contractID)
		return err
	})
	if errors.Is(err, repository.ErrNotFound) {
		return out, nil
	}
	if err != nil {
		return nil, fmt.Errorf("BoardUsecase.Get: %w", err)
	}
	out.Board = s.b
	out.Summary = SummarizeBoard(s.cols, s.cards, s.items, u.now())
	out.MilestoneProgress = MilestoneSummaries(s.cols, s.cards, s.items, out.Milestones, u.now())
	for _, col := range s.cols {
		cv := BoardColumnView{BoardColumn: col, Cards: []BoardCardView{}}
		for _, card := range s.active(col.ID) {
			cv.Cards = append(cv.Cards, cardView(s, card))
		}
		out.Columns = append(out.Columns, cv)
	}
	for i := range s.cards {
		if s.cards[i].ArchivedAt != nil {
			out.Archived = append(out.Archived, cardView(s, &s.cards[i]))
		}
	}
	sort.SliceStable(out.Archived, func(i, j int) bool { return out.Archived[i].ArchivedAt.After(*out.Archived[j].ArchivedAt) })
	if out.Timeline, err = u.store.BoardTimeline(ctx, contractID, timelineActions, timelineLimit); err != nil {
		return nil, fmt.Errorf("BoardUsecase.Get: %w", err)
	}
	return out, nil
}

func cardView(s *boardState, c *entity.BoardCard) BoardCardView {
	items := s.checklist(c.ID)
	if items == nil {
		items = []entity.ChecklistItem{}
	}
	return BoardCardView{BoardCard: *c, Checklist: items}
}

// SetLabels sets the names of the label colours; a colour left out or named "" has no name.
func (u *BoardUsecase) SetLabels(ctx context.Context, v Viewer, contractID uuid.UUID, names map[string]string) (*BoardView, error) {
	clean := map[string]string{}
	for k, n := range names {
		if n = strings.TrimSpace(n); n != "" {
			clean[k] = n
		}
	}
	if err := validateLabelNames(clean); err != nil {
		return nil, fmt.Errorf("BoardUsecase.SetLabels: %w", err)
	}
	return u.write(ctx, "SetLabels", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		s.b.LabelNames = clean
		return change{action: "labels_set", data: map[string]any{"names": clean}}, nil
	})
}

// AddColumn appends a column (at most six).
func (u *BoardUsecase) AddColumn(ctx context.Context, v Viewer, contractID uuid.UUID, name string) (*BoardView, error) {
	name = strings.TrimSpace(name)
	if err := validateColumnName(name); err != nil {
		return nil, fmt.Errorf("BoardUsecase.AddColumn: %w", err)
	}
	return u.write(ctx, "AddColumn", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		if len(s.cols) >= maxBoardColumns {
			return change{}, &ValidationError{Fields: map[string]string{"columns": fmt.Sprintf("at most %d columns", maxBoardColumns)}}
		}
		col := entity.BoardColumn{ID: uuid.New(), ContractID: contractID, Name: name, Position: len(s.cols)}
		return change{action: "column_added", data: map[string]any{"name": name}}, tx.InsertColumn(ctx, &col)
	})
}

// RenameColumn renames a column.
func (u *BoardUsecase) RenameColumn(ctx context.Context, v Viewer, contractID, colID uuid.UUID, name string) (*BoardView, error) {
	name = strings.TrimSpace(name)
	if err := validateColumnName(name); err != nil {
		return nil, fmt.Errorf("BoardUsecase.RenameColumn: %w", err)
	}
	return u.write(ctx, "RenameColumn", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		col := s.col(colID)
		if col == nil {
			return change{}, ErrNotFound
		}
		from := col.Name
		col.Name = name
		return change{action: "column_renamed", data: map[string]any{"from": from, "to": name}}, tx.SaveColumns(ctx, []entity.BoardColumn{*col})
	})
}

// MoveColumn puts a column at position (0 is the left-most; a position past the end means the end).
func (u *BoardUsecase) MoveColumn(ctx context.Context, v Viewer, contractID, colID uuid.UUID, position int) (*BoardView, error) {
	return u.write(ctx, "MoveColumn", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		i := slices.IndexFunc(s.cols, func(c entity.BoardColumn) bool { return c.ID == colID })
		if i < 0 {
			return change{}, ErrNotFound
		}
		col := s.cols[i]
		rest := slices.Delete(slices.Clone(s.cols), i, i+1)
		to := clamp(position, len(rest))
		s.cols = slices.Insert(rest, to, col)
		for k := range s.cols {
			s.cols[k].Position = k
		}
		return change{action: "column_moved", data: map[string]any{"name": col.Name, "from": i, "to": to}}, tx.SaveColumns(ctx, s.cols)
	})
}

// MarkDone makes colID the board's "done" column.
func (u *BoardUsecase) MarkDone(ctx context.Context, v Viewer, contractID, colID uuid.UUID) (*BoardView, error) {
	return u.write(ctx, "MarkDone", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		if s.col(colID) == nil {
			return change{}, ErrNotFound
		}
		var name string
		for i := range s.cols {
			s.cols[i].IsDone = s.cols[i].ID == colID
			if s.cols[i].IsDone {
				name = s.cols[i].Name
			}
		}
		return change{action: "column_done_marked", data: map[string]any{"name": name}}, tx.SaveColumns(ctx, s.cols)
	})
}

// DeleteColumn removes an empty column. The "done" column stays (ErrInvalidState) and so does a column
// that still holds a card, archived ones included (ErrColumnNotEmpty).
func (u *BoardUsecase) DeleteColumn(ctx context.Context, v Viewer, contractID, colID uuid.UUID) (*BoardView, error) {
	return u.write(ctx, "DeleteColumn", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		i := slices.IndexFunc(s.cols, func(c entity.BoardColumn) bool { return c.ID == colID })
		switch {
		case i < 0:
			return change{}, ErrNotFound
		case s.cols[i].IsDone:
			return change{}, ErrInvalidState
		case slices.ContainsFunc(s.cards, func(c entity.BoardCard) bool { return c.ColumnID == colID }):
			return change{}, ErrColumnNotEmpty
		}
		name := s.cols[i].Name
		if err := tx.DeleteColumn(ctx, colID); err != nil {
			return change{}, err
		}
		s.cols = slices.Delete(s.cols, i, i+1)
		for k := range s.cols {
			s.cols[k].Position = k
		}
		return change{action: "column_deleted", data: map[string]any{"name": name}}, tx.SaveColumns(ctx, s.cols)
	})
}

// AddCard adds a card with just a title at the bottom of a column.
func (u *BoardUsecase) AddCard(ctx context.Context, v Viewer, contractID, colID uuid.UUID, title string) (*BoardView, error) {
	title = strings.TrimSpace(title)
	if err := validateCard(CardInput{Title: title}, u.now(), 0); err != nil {
		return nil, fmt.Errorf("BoardUsecase.AddCard: %w", err)
	}
	return u.write(ctx, "AddCard", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		col := s.col(colID)
		if col == nil {
			return change{}, ErrNotFound
		}
		if s.activeCount() >= maxActiveCards {
			return change{}, &ValidationError{Fields: map[string]string{"cards": fmt.Sprintf("at most %d cards on the board", maxActiveCards)}}
		}
		now := u.now()
		card := entity.BoardCard{ID: uuid.New(), ContractID: contractID, ColumnID: colID, Position: len(s.active(colID)), Title: title,
			Labels: []string{}, CreatedAt: now, UpdatedAt: now}
		return change{action: "card_created", cardID: &card.ID, data: map[string]any{"title": title, "column": col.Name}}, tx.InsertCard(ctx, &card)
	})
}

// UpdateCard rewrites a card's title, description, due date, labels, milestone and checklist. Ticking
// an item is logged as checklist_checked, anything else as card_updated.
func (u *BoardUsecase) UpdateCard(ctx context.Context, v Viewer, contractID, cardID uuid.UUID, in CardInput) (*BoardView, error) {
	in.Title, in.Description = strings.TrimSpace(in.Title), strings.TrimSpace(in.Description)
	for i := range in.Checklist {
		in.Checklist[i].Text = strings.TrimSpace(in.Checklist[i].Text)
	}
	return u.write(ctx, "UpdateCard", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		card := s.card(cardID)
		if card == nil {
			return change{}, ErrNotFound
		}
		if card.ArchivedAt != nil {
			return change{}, ErrInvalidState
		}
		ms, err := tx.Milestones(ctx, contractID)
		if err != nil {
			return change{}, err
		}
		now := u.now()
		if err := validateCard(in, now, len(ms)); err != nil {
			return change{}, err
		}
		old := map[uuid.UUID]entity.ChecklistItem{}
		for _, it := range s.checklist(cardID) {
			old[it.ID] = it
		}
		items := make([]entity.ChecklistItem, len(in.Checklist))
		var checked []string
		kept := map[uuid.UUID]bool{} // an id sent twice keeps its item once; the repeat is a new item
		for i, ci := range in.Checklist {
			it := entity.ChecklistItem{ID: uuid.New(), CardID: cardID, Position: i, Text: ci.Text, Done: ci.Done}
			prev, known := entity.ChecklistItem{}, false
			if ci.ID != nil && !kept[*ci.ID] {
				prev, known = old[*ci.ID]
			}
			if known {
				it.ID = prev.ID
				kept[prev.ID] = true
			}
			switch {
			case !ci.Done:
			case known && prev.Done:
				it.DoneAt = prev.DoneAt
			default:
				it.DoneAt = ptr(now)
				checked = append(checked, ci.Text)
			}
			items[i] = it
		}
		card.Title, card.Description, card.DueDate, card.MilestoneSeq, card.UpdatedAt = in.Title, in.Description, in.DueDate, in.MilestoneSeq, now
		card.Labels = append([]string{}, in.Labels...)
		if err := tx.SaveCard(ctx, card); err != nil {
			return change{}, err
		}
		if err := tx.ReplaceChecklist(ctx, cardID, items); err != nil {
			return change{}, err
		}
		if len(checked) > 0 {
			return change{action: "checklist_checked", cardID: &cardID, data: map[string]any{"title": in.Title, "checked": checked}}, nil
		}
		return change{action: "card_updated", cardID: &cardID, data: map[string]any{"title": in.Title}}, nil
	})
}

// MoveCard puts a card at position of column colID (a position past the end means the bottom), then
// renumbers the cards of both columns 0..n-1. Moving into the "done" column is logged as card_done, into
// any other column as card_moved, and within a column as card_reordered.
func (u *BoardUsecase) MoveCard(ctx context.Context, v Viewer, contractID, cardID, colID uuid.UUID, position int) (*BoardView, error) {
	return u.write(ctx, "MoveCard", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		card := s.card(cardID)
		to := s.col(colID)
		if card == nil || to == nil {
			return change{}, ErrNotFound
		}
		if card.ArchivedAt != nil {
			return change{}, ErrInvalidState
		}
		from := s.col(card.ColumnID)
		src := slices.DeleteFunc(s.active(card.ColumnID), func(c *entity.BoardCard) bool { return c.ID == cardID })
		dst := src
		if colID != card.ColumnID {
			dst = s.active(colID)
		}
		dst = slices.Insert(dst, clamp(position, len(dst)), card)
		card.ColumnID = colID
		// ponytail: rewrites every card of both columns; write only the changed ones if a column gets long
		moved := renumber(dst)
		if from.ID != colID {
			moved = append(moved, renumber(src)...)
		}
		action := "card_moved"
		switch {
		case from.ID == colID:
			action = "card_reordered"
		case to.IsDone:
			action = "card_done"
		}
		return change{action: action, cardID: &cardID, data: map[string]any{"title": card.Title, "from": from.Name, "to": to.Name}},
			tx.SaveCardPositions(ctx, moved)
	})
}

// ArchiveCard takes a card off the board and out of the progress (B6).
func (u *BoardUsecase) ArchiveCard(ctx context.Context, v Viewer, contractID, cardID uuid.UUID) (*BoardView, error) {
	return u.write(ctx, "ArchiveCard", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		card := s.card(cardID)
		if card == nil {
			return change{}, ErrNotFound
		}
		if card.ArchivedAt != nil {
			return change{}, ErrInvalidState
		}
		now := u.now()
		card.ArchivedAt, card.UpdatedAt, card.Position = ptr(now), now, 0
		if err := tx.SaveCard(ctx, card); err != nil {
			return change{}, err
		}
		return change{action: "card_archived", cardID: &cardID, data: map[string]any{"title": card.Title, "column": s.col(card.ColumnID).Name}},
			tx.SaveCardPositions(ctx, renumber(s.active(card.ColumnID)))
	})
}

// RestoreCard brings an archived card back to the bottom of the column it left.
func (u *BoardUsecase) RestoreCard(ctx context.Context, v Viewer, contractID, cardID uuid.UUID) (*BoardView, error) {
	return u.write(ctx, "RestoreCard", v, contractID, func(tx *repository.Tx, s *boardState) (change, error) {
		card := s.card(cardID)
		if card == nil {
			return change{}, ErrNotFound
		}
		if card.ArchivedAt == nil {
			return change{}, ErrInvalidState
		}
		if s.activeCount() >= maxActiveCards {
			return change{}, &ValidationError{Fields: map[string]string{"cards": fmt.Sprintf("at most %d cards on the board", maxActiveCards)}}
		}
		card.ArchivedAt, card.UpdatedAt, card.Position = nil, u.now(), len(s.active(card.ColumnID))
		return change{action: "card_restored", cardID: &cardID, data: map[string]any{"title": card.Title, "column": s.col(card.ColumnID).Name}},
			tx.SaveCard(ctx, card)
	})
}
