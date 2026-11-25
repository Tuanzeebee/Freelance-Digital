package usecase

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// After signing, the freelancer confirms the day they start and posts progress updates; both are
// append-only evidence and tell the client (plan 2026-10-22-dot3-phan-c, Q1-Q3, Q7, Q11).

const (
	maxProgressNote   = 500
	progressListLimit = 50
	// maxExpectedDays bounds the informative "expected by" date of a progress update.
	maxExpectedDays = 365
	// maxProgressLinks: a progress update carries at most this many https links (O6).
	maxProgressLinks = 3
)

// Reminder kinds (CHECK of job.contract_reminders) and their levels (Q5).
const (
	reminderPlanMissing      = "plan_missing"
	reminderStartDue         = "start_due"
	reminderStartOverdue     = "start_overdue"
	reminderStartFinal       = "start_final"
	reminderMilestoneDueSoon = "milestone_due_soon"
	reminderMilestoneOverdue = "milestone_overdue"
)

// anchorSigned is the anchor of the one "no start plan yet" reminder.
const anchorSigned = "signed"

func planAnchor(p *entity.StartPlan) string { return "plan:" + p.ID.String() }
func dueAnchor(m entity.Milestone) string   { return "due:" + m.DueDate }

// ProgressView is the progress of a signed (or terminated) contract as its parties and moderators read
// it: plans, updates and reminders newest first, the current reminder level (0-3, Q7) and the range a
// start date may take.
type ProgressView struct {
	Plans     []entity.StartPlan        `json:"plans"`
	Updates   []entity.ProgressUpdate   `json:"updates"`
	Reminders []entity.ContractReminder `json:"reminders"`
	Level     int                       `json:"level"`
	StartMin  string                    `json:"start_min"`
	StartMax  string                    `json:"start_max"`
}

// startRange is the range of a start date: today in Vietnam to the due date of the first milestone, or
// only today once that date has passed (or without milestones).
func startRange(ms []entity.Milestone, now time.Time) (lo, hi string) {
	today := vnToday(now).Format(time.DateOnly)
	hi = today
	if i := slices.IndexFunc(ms, func(m entity.Milestone) bool { return m.Seq == firstSeq(ms) }); i >= 0 && ms[i].DueDate > today {
		hi = ms[i].DueDate
	}
	return today, hi
}

func firstSeq(ms []entity.Milestone) int {
	first := 0
	for _, m := range ms {
		if first == 0 || m.Seq < first {
			first = m.Seq
		}
	}
	return first
}

// validateStartPlan checks a start plan (Q1).
func validateStartPlan(startDate, note string, ms []entity.Milestone, now time.Time) error {
	c := &checker{f: map[string]string{}, publish: true}
	lo, hi := startRange(ms, now)
	if d, err := time.Parse(time.DateOnly, startDate); err != nil || d.Format(time.DateOnly) < lo || d.Format(time.DateOnly) > hi {
		c.fail("start_date", fmt.Sprintf("must be a date from %s to %s", lo, hi))
	}
	c.signed("note", note, 0, maxProgressNote)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// validateProgress checks a progress update (Q2): a note, and an expected date from today to a year out.
func validateProgress(note string, expected *string, links []string, now time.Time) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("note", note, 1, maxProgressNote)
	c.links(links, maxProgressLinks)
	if expected != nil {
		today := vnToday(now)
		d, err := time.ParseInLocation(time.DateOnly, *expected, vnLoc)
		if err != nil || d.Before(today) || d.After(today.AddDate(0, 0, maxExpectedDays)) {
			c.fail("expected_date", fmt.Sprintf("must be a date from today to %d days from now", maxExpectedDays))
		}
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// currentReminder reports whether r is about the plan and the milestone dates in force: the "no plan"
// reminder only while there is no plan, the start reminders of the newest plan, the milestone
// reminders of each milestone's current due date.
func currentReminder(r entity.ContractReminder, plan *entity.StartPlan, ms []entity.Milestone) bool {
	switch r.Kind {
	case reminderPlanMissing:
		return plan == nil
	case reminderStartDue, reminderStartOverdue, reminderStartFinal:
		return plan != nil && r.Anchor == planAnchor(plan)
	case reminderMilestoneDueSoon, reminderMilestoneOverdue:
		i := slices.IndexFunc(ms, func(m entity.Milestone) bool { return m.Seq == r.MilestoneSeq })
		return i >= 0 && r.Anchor == dueAnchor(ms[i])
	}
	return false
}

// progressLevel is the highest level among the current reminders sent after the freelancer last
// responded (Q7): a response brings it back to 0.
func progressLevel(rs []entity.ContractReminder, plan *entity.StartPlan, ms []entity.Milestone, lastResponse *time.Time) int {
	level := 0
	for _, r := range rs {
		if r.Level > level && currentReminder(r, plan, ms) && (lastResponse == nil || r.At.After(*lastResponse)) {
			level = r.Level
		}
	}
	return level
}

// progressView builds the view of contract c (signed or terminated) with milestones ms.
func (u *ContractUsecase) progressView(ctx context.Context, c *entity.Contract, ms []entity.Milestone) (*ProgressView, error) {
	rec, err := u.store.Progress(ctx, c.ID, timelineActions, progressListLimit)
	if err != nil {
		return nil, err
	}
	out := &ProgressView{Plans: rec.Plans, Updates: rec.Updates, Reminders: rec.Reminders}
	out.StartMin, out.StartMax = startRange(ms, u.now())
	if c.Status == contractSigned {
		var plan *entity.StartPlan
		if len(rec.Plans) > 0 {
			plan = &rec.Plans[0]
		}
		out.Level = progressLevel(rec.Reminders, plan, ms, rec.LastResponse)
	}
	if out.Plans == nil {
		out.Plans = []entity.StartPlan{}
	}
	if out.Updates == nil {
		out.Updates = []entity.ProgressUpdate{}
	}
	if out.Reminders == nil {
		out.Reminders = []entity.ContractReminder{}
	}
	return out, nil
}

// progressLevels is the current level of each signed contract among ids.
func (u *ContractUsecase) progressLevels(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]int, error) {
	out := map[uuid.UUID]int{}
	if len(ids) == 0 {
		return out, nil
	}
	facts, err := u.store.SignedReminderFacts(ctx, timelineActions, ids, nil)
	if err != nil {
		return nil, err
	}
	for _, f := range facts {
		out[f.Contract.ID] = progressLevel(f.Reminders, f.Plan, f.Milestones, f.LastResponse)
	}
	return out, nil
}

// progressWriter lets only the freelancer of a signed contract write its progress (Q3).
func progressWriter(c *entity.Contract, v *Viewer) error {
	switch role := contractRole(c, v); {
	case role == "":
		return ErrNotFound
	case role != partyFreelancer:
		return ErrForbidden
	case c.Status != contractSigned:
		return ErrInvalidState
	}
	return nil
}

// StartPlan records the day the freelancer starts (Q1) and tells the client. The same date and note as
// the plan in force write nothing.
func (u *ContractUsecase) StartPlan(ctx context.Context, v Viewer, id uuid.UUID, startDate, note string) (*ContractView, error) {
	startDate, note = strings.TrimSpace(startDate), strings.TrimSpace(note)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		if err := progressWriter(c, &v); err != nil {
			return err
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		now := u.now()
		if err := validateStartPlan(startDate, note, ms, now); err != nil {
			return err
		}
		rec, err := tx.Progress(ctx, c.ID, timelineActions, 1)
		if err != nil {
			return err
		}
		if len(rec.Plans) > 0 && rec.Plans[0].StartDate == startDate && rec.Plans[0].Note == note {
			return nil
		}
		if err := tx.InsertStartPlan(ctx, &entity.StartPlan{ID: uuid.New(), ContractID: c.ID, AccountID: v.AccountID,
			StartDate: startDate, Note: note, At: now}); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicContractStartPlanned, contractEvent(c, j.Title, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.StartPlan: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// UpdateProgress records one progress update of the freelancer (Q2) and tells the client. The expected
// date is information only and never moves a milestone. Up to three https links go with it (O6); the
// event names none of them.
func (u *ContractUsecase) UpdateProgress(ctx context.Context, v Viewer, id uuid.UUID, note string, expected *string, links []string) (*ContractView, error) {
	note, links = strings.TrimSpace(note), tidyLinks(links)
	if expected != nil {
		e := strings.TrimSpace(*expected)
		expected = &e
		if e == "" {
			expected = nil
		}
	}
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		if err := progressWriter(c, &v); err != nil {
			return err
		}
		now := u.now()
		if err := validateProgress(note, expected, links, now); err != nil {
			return err
		}
		if err := tx.InsertProgressUpdate(ctx, &entity.ProgressUpdate{ID: uuid.New(), ContractID: c.ID, AccountID: v.AccountID,
			Note: note, ExpectedDate: expected, Links: links, At: now}); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicContractProgress, contractEvent(c, j.Title, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.UpdateProgress: %w", err)
	}
	return u.Get(ctx, &v, id)
}
