package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Delivery Phase 2 on a real database: review reminders in the reminder round, the auto-accept round,
// false positive strikes (D3, D8, D16b, D24, X1-A).

func reviewKinds(kinds []string) []string {
	return slices.DeleteFunc(slices.Clone(kinds), func(k string) bool { return !strings.HasPrefix(k, "review_") })
}

func reminderEvents(rows []outboxRow, kind string) []outboxRow {
	return slices.DeleteFunc(rows, func(r outboxRow) bool { return r.Fields["reminder"] != kind })
}

func TestReminderRun_ReviewReminders_ClientThenBothTwice(t *testing.T) {
	e := newDeliveryEnv(t)
	c, f, jobID, id := e.hiredWith(1, 0)
	md := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1)
	due := *md.ReviewDueAt
	e.round(due.Add(-time.Hour))
	e.round(due.Add(-time.Minute)) // already sent
	if got := reviewKinds(e.reminderKinds(id)); !slices.Equal(got, []string{"review_due_soon/1"}) {
		t.Fatalf("before the deadline: %v", got)
	}
	soon := reminderEvents(e.outbox(jobID, TopicContractReminder), "review_due_soon")
	if len(soon) != 1 || !slices.Equal(soon[0].Fields["recipient_ids"].([]any), []any{c.AccountID.String()}) {
		t.Fatalf("review_due_soon events = %+v", soon)
	}
	e.round(due.Add(time.Minute))
	e.round(due.Add(2 * time.Minute))
	e.round(due.Add(time.Minute + reviewOverdueRepeat))
	e.round(due.Add(60 * 24 * time.Hour))
	if got := reviewKinds(e.reminderKinds(id)); !slices.Equal(got, []string{"review_due_soon/1", "review_overdue/2", "review_overdue/3"}) {
		t.Fatalf("after the deadline: %v", got)
	}
	over := reminderEvents(e.outbox(jobID, TopicContractOverdue), "review_overdue")
	if len(over) != 2 || len(over[0].Fields["recipient_ids"].([]any)) != 2 || over[0].Fields["milestone_seq"] != float64(1) {
		t.Fatalf("review_overdue events = %+v", over)
	}
	var decided int
	_ = e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.delivery_reviews WHERE contract_id = $1`, id).Scan(&decided)
	if decided != 0 {
		t.Fatalf("contract-v1 delivery decided by a round (%d)", decided)
	}
}

func TestAutoAccept_NoTemplateWithClause_ReadsNothing(t *testing.T) {
	e := newDeliveryEnv(t)
	_, f, _, id := e.hiredWith(1, 0)
	e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF))
	e.at(60 * 24 * time.Hour)
	if n, err := e.cons.AutoAccept(context.Background()); n != 0 || err != nil {
		t.Fatalf("AutoAccept = %d, %v", n, err)
	}
	cv, _ := e.cons.Get(context.Background(), &f, id)
	if milestoneOf(cv, 1).State != milestoneInReview {
		t.Fatalf("contract-v1 after the round: %+v", milestoneOf(cv, 1))
	}
}

func TestAutoAccept_WithClause_OverdueAcceptedOnce_Concurrent(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredWith(2, 0)
	e.withAutoAccept(id)
	e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF))
	e.deliver(f, id, 2, e.file(f, id, 2, "b.pdf", ndaPDF))
	if _, err := e.cons.AutoAccept(ctx); err != nil { // nothing is overdue yet
		t.Fatal(err)
	}
	if cv, _ := e.cons.Get(ctx, &c, id); milestoneOf(cv, 1).State != milestoneInReview {
		t.Fatal("accepted before the deadline")
	}
	e.at(30 * 24 * time.Hour)
	errs := race(2, func(int) error { _, err := e.cons.AutoAccept(ctx); return err })
	if errs[0] != nil || errs[1] != nil {
		t.Fatalf("AutoAccept: %v", errs)
	}
	cv, _ := e.cons.Get(ctx, &c, id)
	if cv.Contract.Status != contractCompleted || milestoneOf(cv, 1).State != milestoneAutoAccepted ||
		milestoneOf(cv, 2).State != milestoneAutoAccepted {
		t.Fatalf("after the round: %s %+v", cv.Contract.Status, cv.Deliveries.Milestones)
	}
	if acc := e.outbox(jobID, TopicDeliveryAccepted); len(acc) != 2 {
		t.Fatalf("%d delivery_accepted events, want 2", len(acc))
	}
	if done := e.outbox(jobID, TopicContractCompleted); len(done) != 1 {
		t.Fatalf("%d contract_completed events, want 1", len(done))
	}
}

func TestMarkFalsePositive_ClearsStrike_RulesAndAppendOnly(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	bad, mod := clientViewer(), modViewer()
	jobID := e.draft(bad, validInput(tagOf()))
	now := time.Now().UTC()
	s1 := e.attach(jobID, bad.AccountID, "rejected", "infected", now, false)
	e.attach(jobID, bad.AccountID, "rejected", "infected", now, true)
	heur := e.attach(jobID, bad.AccountID, "rejected", "heuristic", now, false)
	if _, err := e.jobs.CreateDraft(ctx, bad, validInput(tagOf())); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("two strikes: %v", err)
	}
	selfMod := Viewer{AccountID: bad.AccountID, Roles: []string{"CLIENT", "MODERATOR"}}
	for name, tc := range map[string]struct {
		v      Viewer
		id     uuid.UUID
		reason string
		want   error
	}{
		"client":       {bad, s1, "nhầm", ErrForbidden},
		"own file":     {selfMod, s1, "nhầm", ErrForbidden},
		"no reason":    {mod, s1, "  ", ErrValidation},
		"long reason":  {mod, s1, strings.Repeat("a", 501), ErrValidation},
		"not a strike": {mod, heur, "nhầm", ErrInvalidState},
		"no such file": {mod, uuid.New(), "nhầm", ErrNotFound},
	} {
		if _, err := e.att.MarkFalsePositive(ctx, tc.v, tc.id, tc.reason); !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", name, err, tc.want)
		}
	}
	r, err := e.att.MarkFalsePositive(ctx, mod, s1, "ClamAV nhận nhầm file PNG xuất từ Figma")
	if err != nil || r.Decision != "false_positive" || r.ReviewerID != mod.AccountID {
		t.Fatalf("mark: %+v, %v", r, err)
	}
	if _, err := e.jobs.CreateDraft(ctx, bad, validInput(tagOf())); err != nil {
		t.Fatalf("one strike left must not block: %v", err)
	}
	if _, err := e.att.MarkFalsePositive(ctx, modViewer(), s1, "lần hai"); !errors.Is(err, ErrStrikeReviewed) {
		t.Fatalf("second mark: %v", err)
	}
	for _, q := range []string{`UPDATE job.strike_reviews SET reason = 'x' WHERE attachment_id = $1`,
		`DELETE FROM job.strike_reviews WHERE attachment_id = $1`} {
		_, err := e.pool.Exec(ctx, q, s1)
		wantSQLState(t, err, "55000", q)
	}
}
