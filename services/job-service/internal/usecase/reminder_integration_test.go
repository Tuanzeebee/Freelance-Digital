package usecase

import (
	"context"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// The reminder round on a real database with a fake clock (plan 2026-10-22-dot3-phan-c, Q5-Q7, Q10).

// reminderAt is a reminder round whose clock reads at.
func (e *contractEnv) reminderAt(at time.Time) *ReminderUsecase {
	u := NewReminderUsecase(repository.NewStore(e.pool), testTimings)
	u.now = func() time.Time { return at.UTC().Truncate(time.Microsecond) }
	return u
}

// round runs one reminder round at at; only errors fail the test, other contracts of the shared
// database may be reminded too.
func (e *contractEnv) round(at time.Time) {
	e.t.Helper()
	if _, err := e.reminderAt(at).Run(context.Background()); err != nil {
		e.t.Fatalf("reminder round: %v", err)
	}
}

// reminderKinds lists a contract's reminders as kind/level, oldest first.
func (e *contractEnv) reminderKinds(id uuid.UUID) []string {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT kind || '/' || level FROM job.contract_reminders
		WHERE contract_id = $1 ORDER BY at, id`, id)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, s)
	}
	return out
}

// startToday hires a freelancer who plans to start today; the milestones are ten days out.
func (e *contractEnv) startToday() (c, f Viewer, jobID uuid.UUID, id uuid.UUID) {
	e.t.Helper()
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	e.startPlan(f, cv.Contract.ID, dayFromNow(0))
	return c, f, jobID, cv.Contract.ID
}

func TestReminderRun_Escalates_OneLevelPerRound(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.startToday()
	now := time.Now()
	e.round(now)
	if got := e.reminderKinds(id); len(got) != 0 {
		t.Fatalf("right after planning to start today: %v", got)
	}
	e.round(now.Add(25 * time.Hour))
	e.round(now.Add(25 * time.Hour))
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1"}) {
		t.Fatalf("a day after the plan: %v", got)
	}
	rows := e.outbox(jobID, TopicContractReminder)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(f.AccountID)) ||
		rows[0].Fields["reminder"] != reminderStartDue || rows[0].Fields["level"] != float64(1) {
		t.Fatalf("reminder events = %+v", rows)
	}
	e.round(now.Add(25*time.Hour + time.Millisecond)) // another pod right after: nothing more
	e.round(now.Add(49 * time.Hour))
	e.round(now.Add(49 * time.Hour))
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1", "start_overdue/2"}) {
		t.Fatalf("a day after level 1: %v", got)
	}
	e.round(now.Add(49*time.Hour + 47*time.Hour))
	e.round(now.Add(49*time.Hour + 48*time.Hour))
	e.round(now.Add(49*time.Hour + 48*time.Hour))
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1", "start_overdue/2", "start_final/3"}) {
		t.Fatalf("48 hours after level 2: %v", got)
	}
	over := e.outbox(jobID, TopicContractOverdue)
	if len(over) != 2 || over[0].Fields["level"] != float64(2) || over[1].Fields["level"] != float64(3) {
		t.Fatalf("overdue events = %+v", over)
	}
	for _, r := range over {
		if !slices.Equal(uuidList(t, r, "recipient_ids"), sortedStrings(c.AccountID, f.AccountID)) {
			t.Fatalf("overdue recipients = %v", r.Fields["recipient_ids"])
		}
	}
	cv, err := e.cons.Get(ctx, &c, id)
	if err != nil || cv.Progress.Level != 3 || len(cv.Progress.Reminders) != 3 || cv.Progress.Reminders[0].Kind != reminderStartFinal {
		t.Fatalf("progress after level 3: %+v, %v", cv.Progress, err)
	}
}

func TestReminderRun_PayloadKeys(t *testing.T) {
	e := newContractEnv(t)
	_, _, jobID, id := e.startToday()
	now := time.Now()
	e.round(now.Add(25 * time.Hour))
	e.round(now.Add(50 * time.Hour))
	r := e.outbox(jobID, TopicContractReminder)[0]
	wantEnvelope(t, r)
	wantKeys(t, r, append(slices.Clone(contractEventKeys), "reminder", "level")...)
	o := e.outbox(jobID, TopicContractOverdue)[0]
	wantKeys(t, o, append(slices.Clone(contractEventKeys), "reminder", "level")...)
	if slices.Contains(e.reminderKinds(id), "plan_missing/1") {
		t.Fatal("plan_missing with a plan")
	}
	// a milestone reminder names the milestone
	if _, err := e.pool.Exec(context.Background(), `UPDATE job.contract_milestones SET due_date = $2::date WHERE contract_id = $1`,
		id, dayFromNow(-1)); err != nil {
		t.Fatal(err)
	}
	e.round(now.Add(51 * time.Hour))
	m := e.outbox(jobID, TopicContractOverdue)
	last := m[len(m)-1]
	wantKeys(t, last, append(slices.Clone(contractEventKeys), "reminder", "level", "milestone_seq")...)
	if last.Fields["reminder"] != reminderMilestoneOverdue || last.Fields["milestone_seq"] != float64(1) {
		t.Fatalf("milestone overdue event = %s", last.Raw)
	}
}

func TestReminderRun_PlanMissing_FreelancerOnly(t *testing.T) {
	e := newContractEnv(t)
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	e.round(time.Now().Add(23 * time.Hour))
	if got := e.reminderKinds(cv.Contract.ID); len(got) != 0 {
		t.Fatalf("before 24 hours: %v", got)
	}
	e.round(time.Now().Add(25 * time.Hour))
	if got := e.reminderKinds(cv.Contract.ID); !slices.Equal(got, []string{"plan_missing/1"}) {
		t.Fatalf("after 24 hours: %v", got)
	}
	rows := e.outbox(jobID, TopicContractReminder)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(f.AccountID)) || rows[0].Fields["reminder"] != reminderPlanMissing {
		t.Fatalf("plan missing events = %+v", rows)
	}
}

// plannedYesterday hires a freelancer whose plan, made a day ago, starts today: level 1 is due right now.
func (e *contractEnv) plannedYesterday() (c, f Viewer, id uuid.UUID) {
	e.t.Helper()
	c, f, _, cv := e.hired(validInput(tagOf()))
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO job.contract_start_plans (id, contract_id, account_id, start_date, note, at)
		VALUES ($1,$2,$3,$4::date,'',now() - interval '25 hours')`, uuid.New(), cv.Contract.ID, f.AccountID, dayFromNow(0)); err != nil {
		e.t.Fatal(err)
	}
	return c, f, cv.Contract.ID
}

func TestReminderRun_ResponseStopsEscalation(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, id := e.plannedYesterday()
	now := time.Now()
	e.round(now)
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1"}) {
		t.Fatalf("on the start day of a plan made before it: %v", got)
	}
	if _, err := e.cons.UpdateProgress(ctx, f, id, "Đã bắt đầu, đang phác thảo.", nil, nil); err != nil {
		t.Fatal(err)
	}
	e.round(now.Add(50 * time.Hour))
	e.round(now.Add(150 * time.Hour))
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1"}) {
		t.Fatalf("after a response: %v", got)
	}
	if cv, err := e.cons.Get(ctx, &c, id); err != nil || cv.Progress.Level != 0 {
		t.Fatalf("level after a response: %+v, %v", cv.Progress, err)
	}
}

func TestReminderRun_BoardActivityCountsAsResponse(t *testing.T) {
	e := newBoardEnv(t)
	_, f, _, id, bv := e.withBoard()
	e.startPlan(f, id, dayFromNow(0))
	now := time.Now()
	e.round(now.Add(25 * time.Hour))
	e.mustCard(f, id, bv.Columns[0].ID, "Phác thảo trang chủ")
	e.round(now.Add(50 * time.Hour))
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1"}) {
		t.Fatalf("after board activity: %v", got)
	}
}

func TestReminderRun_Concurrent_OneReminderOneEvent(t *testing.T) {
	e := newContractEnv(t)
	_, _, jobID, id := e.startToday()
	now := time.Now()
	var wg sync.WaitGroup
	errs := make([]error, 4)
	for i := range errs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = e.reminderAt(now.Add(25*time.Hour + time.Duration(i)*time.Millisecond)).Run(context.Background())
		}()
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatalf("concurrent round: %v", err)
		}
	}
	if got := e.reminderKinds(id); !slices.Equal(got, []string{"start_due/1"}) {
		t.Fatalf("after four concurrent rounds: %v", got)
	}
	if n := len(e.outbox(jobID, TopicContractReminder)); n != 1 {
		t.Fatalf("events after four concurrent rounds = %d", n)
	}
}

func TestReminderRun_MilestoneDoneOnBoard_Skipped(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, jobID, id, bv := e.withBoard()
	e.startPlan(f, id, dayFromNow(0))
	if _, err := e.pool.Exec(ctx, `UPDATE job.contract_milestones SET due_date = $2::date WHERE contract_id = $1`, id, dayFromNow(-1)); err != nil {
		t.Fatal(err)
	}
	seq := 1
	done := bv.Columns[len(bv.Columns)-1].ID
	card := e.mustCard(f, id, done, "Bàn giao milestone 1")
	if _, err := e.boards.UpdateCard(ctx, f, id, card, CardInput{Title: "Bàn giao milestone 1", MilestoneSeq: &seq}); err != nil {
		t.Fatal(err)
	}
	e.round(time.Now())
	if got := e.reminderKinds(id); slices.Contains(got, "milestone_overdue/2") {
		t.Fatalf("a milestone done on the board was reminded of: %v", got)
	}
	// the same overdue milestone with work left is
	todo := bv.Columns[0].ID
	e.mustCard(f, id, todo, "Còn dở")
	card2 := e.mustCard(f, id, todo, "Còn dở 2")
	if _, err := e.boards.UpdateCard(ctx, f, id, card2, CardInput{Title: "Còn dở 2", MilestoneSeq: &seq}); err != nil {
		t.Fatal(err)
	}
	e.round(time.Now())
	if got := e.reminderKinds(id); !slices.Contains(got, "milestone_overdue/2") {
		t.Fatalf("an overdue milestone with work left: %v", got)
	}
	if n := len(e.outbox(jobID, TopicContractOverdue)); n != 1 {
		t.Fatalf("overdue events = %d", n)
	}
}
