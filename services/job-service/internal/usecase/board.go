package usecase

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Task board rules (plan 2026-10-21-dot2-phan-b, B1–B8): templates, field checks and progress. Pure:
// no database, so the table tests run anywhere.

// Limits of a board (plan "Giới hạn").
const (
	maxBoardColumns   = 6
	maxColumnName     = 40
	maxActiveCards    = 300
	maxCardTitle      = 120
	maxCardDesc       = 4000
	maxChecklistItems = 30
	maxChecklistText  = 200
	maxLabelName      = 30
	maxCardDueDays    = 730
)

var (
	// labelColors are the six label colours of a board (B5).
	labelColors = []string{"red", "orange", "yellow", "green", "blue", "purple"}

	boardTemplateNames = []string{"code", "uiux", "assets"}

	// boardTemplates[lang][template] are the columns a new board starts with, the last one being "done" (B2).
	boardTemplates = map[string]map[string][]string{
		"VN": {
			"code":   {"Việc cần làm", "Đang làm", "Review", "Xong"},
			"uiux":   {"Ý tưởng", "Phác thảo", "Chỉnh sửa", "Duyệt"},
			"assets": {"Nội dung", "Thiết kế", "Hoàn thiện", "Xong"},
		},
		"EN": {
			"code":   {"To do", "In progress", "Review", "Done"},
			"uiux":   {"Ideas", "Sketch", "Revise", "Approved"},
			"assets": {"Content", "Design", "Polish", "Done"},
		},
	}
)

// SuggestedTemplate is the template offered for a job category (B2); code when the category is unknown.
func SuggestedTemplate(category string) string {
	switch category {
	case "design":
		return "uiux"
	case "writing", "marketing", "music":
		return "assets"
	}
	return "code"
}

// CardInput is the editable part of a card, sent whole on every edit. ID of a checklist item is nil for a
// new item; an existing one keeps its id so its tick history survives a reorder.
type CardInput struct {
	Title        string           `json:"title"`
	Description  string           `json:"description"`
	DueDate      *string          `json:"due_date"`
	Labels       []string         `json:"labels"`
	MilestoneSeq *int             `json:"milestone_seq"`
	Checklist    []ChecklistInput `json:"checklist"`
}

// ChecklistInput is one checklist item of a CardInput.
type ChecklistInput struct {
	ID   *uuid.UUID `json:"id"`
	Text string     `json:"text"`
	Done bool       `json:"done"`
}

func validateColumnName(name string) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("name", name, 1, maxColumnName)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// validateLabelNames checks the names a freelancer gives the label colours.
func validateLabelNames(names map[string]string) error {
	c := &checker{f: map[string]string{}, publish: true}
	for color, name := range names {
		if !slices.Contains(labelColors, color) {
			c.fail("labels."+color, "must be one of: "+strings.Join(labelColors, ", "))
			continue
		}
		c.signed("labels."+color, name, 0, maxLabelName)
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// validateCard checks a card against the board limits. milestones is how many milestones the contract
// has; now fixes "today" in Vietnam for the due-date ceiling. A due date in the past is allowed: the card
// is simply overdue.
func validateCard(in CardInput, now time.Time, milestones int) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("title", in.Title, 1, maxCardTitle)
	c.signed("description", in.Description, 0, maxCardDesc)
	if len(in.Checklist) > maxChecklistItems {
		c.fail("checklist", fmt.Sprintf("at most %d items", maxChecklistItems))
	}
	for i, it := range in.Checklist {
		c.signed(fmt.Sprintf("checklist.%d.text", i), it.Text, 1, maxChecklistText)
	}
	seen := map[string]bool{}
	for _, l := range in.Labels {
		switch {
		case !slices.Contains(labelColors, l):
			c.fail("labels", "must be from: "+strings.Join(labelColors, ", "))
		case seen[l]:
			c.fail("labels", "a colour at most once")
		}
		seen[l] = true
	}
	if s := in.MilestoneSeq; s != nil && (*s < 1 || *s > milestones) {
		c.fail("milestone_seq", "must be one of the contract's milestones")
	}
	if in.DueDate != nil {
		due, err := time.ParseInLocation(time.DateOnly, *in.DueDate, vnLoc)
		if err != nil || due.Format(time.DateOnly) != *in.DueDate {
			c.fail("due_date", "must be a date as YYYY-MM-DD")
		} else if due.After(vnToday(now).AddDate(0, 0, maxCardDueDays)) {
			c.fail("due_date", fmt.Sprintf("at most %d days ahead", maxCardDueDays))
		}
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// vnToday is the calendar day of now in Vietnam, at midnight there.
func vnToday(now time.Time) time.Time {
	y, m, d := now.In(vnLoc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, vnLoc)
}

// OverdueCard is a card past its due date that is not done.
type OverdueCard struct {
	CardID   uuid.UUID `json:"card_id"`
	ColumnID uuid.UUID `json:"column_id"`
	Title    string    `json:"title"`
	DueDate  string    `json:"due_date"`
}

// BoardSummary is the progress of a board (B7, B8): units done over units, whole percent rounded down.
type BoardSummary struct {
	Percent        int               `json:"percent"`
	UnitsDone      int               `json:"units_done"`
	UnitsTotal     int               `json:"units_total"`
	CardsPerColumn map[uuid.UUID]int `json:"cards_per_column"`
	Overdue        []OverdueCard     `json:"overdue"`
}

// SummarizeBoard counts the progress of the cards on a board. Every checklist item is one unit and a card
// without a checklist is one unit. In the done column all of a card's units are done; elsewhere only the
// ticked items are, and a card without a checklist is not. Archived cards count for nothing.
func SummarizeBoard(cols []entity.BoardColumn, cards []entity.BoardCard, items []entity.ChecklistItem, now time.Time) BoardSummary {
	doneCol := map[uuid.UUID]bool{}
	s := BoardSummary{CardsPerColumn: map[uuid.UUID]int{}, Overdue: []OverdueCard{}}
	for _, c := range cols {
		doneCol[c.ID] = c.IsDone
		s.CardsPerColumn[c.ID] = 0
	}
	type tally struct{ total, ticked int }
	byCard := map[uuid.UUID]*tally{}
	for _, it := range items {
		t := byCard[it.CardID]
		if t == nil {
			t = &tally{}
			byCard[it.CardID] = t
		}
		t.total++
		if it.Done {
			t.ticked++
		}
	}
	today := vnToday(now).Format(time.DateOnly)
	for _, c := range cards {
		if c.ArchivedAt != nil {
			continue
		}
		s.CardsPerColumn[c.ColumnID]++
		inDone := doneCol[c.ColumnID]
		switch t := byCard[c.ID]; {
		case t != nil && inDone:
			s.UnitsTotal, s.UnitsDone = s.UnitsTotal+t.total, s.UnitsDone+t.total
		case t != nil:
			s.UnitsTotal, s.UnitsDone = s.UnitsTotal+t.total, s.UnitsDone+t.ticked
		case inDone:
			s.UnitsTotal, s.UnitsDone = s.UnitsTotal+1, s.UnitsDone+1
		default:
			s.UnitsTotal++
		}
		if !inDone && c.DueDate != nil && *c.DueDate < today {
			s.Overdue = append(s.Overdue, OverdueCard{CardID: c.ID, ColumnID: c.ColumnID, Title: c.Title, DueDate: *c.DueDate})
		}
	}
	if s.UnitsTotal > 0 {
		s.Percent = s.UnitsDone * 100 / s.UnitsTotal
	}
	sort.SliceStable(s.Overdue, func(i, j int) bool { return s.Overdue[i].DueDate < s.Overdue[j].DueDate })
	return s
}

// MilestoneProgress is the progress of the cards tagged with one milestone (plan 2026-10-22-dot3-phan-b,
// Q14), counted as SummarizeBoard counts a board.
type MilestoneProgress struct {
	Seq        int `json:"seq"`
	Percent    int `json:"percent"`
	UnitsTotal int `json:"units_total"`
}

// MilestoneSummaries sums up the cards of each milestone, in the milestones' order; a milestone without
// cards is 0 of 0 units and a card without a milestone counts for none.
func MilestoneSummaries(cols []entity.BoardColumn, cards []entity.BoardCard, items []entity.ChecklistItem, milestones []entity.Milestone, now time.Time) []MilestoneProgress {
	out := make([]MilestoneProgress, 0, len(milestones))
	for _, m := range milestones {
		var mine []entity.BoardCard
		for _, c := range cards {
			if c.MilestoneSeq != nil && *c.MilestoneSeq == m.Seq {
				mine = append(mine, c)
			}
		}
		s := SummarizeBoard(cols, mine, items, now)
		out = append(out, MilestoneProgress{Seq: m.Seq, Percent: s.Percent, UnitsTotal: s.UnitsTotal})
	}
	return out
}

// boardBriefs reads the boards of the given contracts in one go and sums each up; a contract without a
// board (no columns) has no entry.
func (u *ContractUsecase) boardBriefs(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*BoardBrief, error) {
	cols, cards, items, err := u.store.BoardRows(ctx, ids)
	if err != nil {
		return nil, err
	}
	colsOf, cardsOf, itemsOf, owner := map[uuid.UUID][]entity.BoardColumn{}, map[uuid.UUID][]entity.BoardCard{},
		map[uuid.UUID][]entity.ChecklistItem{}, map[uuid.UUID]uuid.UUID{}
	for _, c := range cols {
		colsOf[c.ContractID] = append(colsOf[c.ContractID], c)
	}
	for _, c := range cards {
		cardsOf[c.ContractID] = append(cardsOf[c.ContractID], c)
		owner[c.ID] = c.ContractID
	}
	for _, it := range items {
		itemsOf[owner[it.CardID]] = append(itemsOf[owner[it.CardID]], it)
	}
	now := u.now()
	out := make(map[uuid.UUID]*BoardBrief, len(colsOf))
	for id := range colsOf {
		s := SummarizeBoard(colsOf[id], cardsOf[id], itemsOf[id], now)
		out[id] = &BoardBrief{Percent: s.Percent, Overdue: len(s.Overdue)}
	}
	return out, nil
}
