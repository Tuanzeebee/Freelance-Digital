package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// Start plans and progress updates on a signed contract (plan 2026-10-22-dot3-phan-c, Q1-Q3, Q11).

const planNote = "Bắt đầu với phần phác thảo."

func (e *contractEnv) startPlan(v Viewer, id uuid.UUID, date string) *ContractView {
	e.t.Helper()
	cv, err := e.cons.StartPlan(context.Background(), v, id, date, planNote)
	if err != nil {
		e.t.Fatalf("StartPlan: %v", err)
	}
	return cv
}

func (e *contractEnv) count(table string, contractID uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.`+table+` WHERE contract_id = $1`, contractID).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestContractStartPlan_Freelancer_RowEventAndView(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	got := e.startPlan(f, cv.Contract.ID, dayFromNow(1))
	p := got.Progress
	if p == nil || len(p.Plans) != 1 || p.Plans[0].StartDate != dayFromNow(1) || p.Plans[0].Note != planNote || p.Level != 0 ||
		p.StartMin != dayFromNow(0) || p.StartMax != got.Milestones[0].DueDate {
		t.Fatalf("progress view = %+v", p)
	}
	rows := e.outbox(jobID, TopicContractStartPlanned)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("start planned events = %+v", rows)
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], contractEventKeys...)
	if strings.Contains(rows[0].Raw, dayFromNow(1)) || strings.Contains(rows[0].Raw, "phác thảo") {
		t.Fatalf("the event carries the plan: %s", rows[0].Raw)
	}
}

func TestContractStartPlan_SameAgain_NoRowNoEvent(t *testing.T) {
	e := newContractEnv(t)
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	e.startPlan(f, cv.Contract.ID, dayFromNow(1))
	e.startPlan(f, cv.Contract.ID, dayFromNow(1))
	if n := e.count("contract_start_plans", cv.Contract.ID); n != 1 {
		t.Fatalf("plans after the same plan twice = %d", n)
	}
	if n := len(e.outbox(jobID, TopicContractStartPlanned)); n != 1 {
		t.Fatalf("events after the same plan twice = %d", n)
	}
}

func TestContractStartPlan_Edit_NewRowNewestFirst(t *testing.T) {
	e := newContractEnv(t)
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	e.startPlan(f, cv.Contract.ID, dayFromNow(1))
	got := e.startPlan(f, cv.Contract.ID, dayFromNow(0))
	if ps := got.Progress.Plans; len(ps) != 2 || ps[0].StartDate != dayFromNow(0) || ps[1].StartDate != dayFromNow(1) {
		t.Fatalf("plans after an edit = %+v", ps)
	}
	if n := len(e.outbox(jobID, TopicContractStartPlanned)); n != 2 {
		t.Fatalf("events after an edit = %d", n)
	}
}

func TestContractUpdateProgress_ClientTold(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	expected := dayFromNow(2)
	got, err := e.cons.UpdateProgress(context.Background(), f, cv.Contract.ID, "Chậm 1–2 ngày vì chờ tài liệu.", &expected, nil)
	if err != nil {
		t.Fatal(err)
	}
	if us := got.Progress.Updates; len(us) != 1 || us[0].Note != "Chậm 1–2 ngày vì chờ tài liệu." || us[0].ExpectedDate == nil || *us[0].ExpectedDate != expected {
		t.Fatalf("updates = %+v", us)
	}
	if got.Milestones[0].DueDate == expected && got.Milestones[0].DueDate != cv.Milestones[0].DueDate {
		t.Fatal("an expected date moved the milestone")
	}
	rows := e.outbox(jobID, TopicContractProgress)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("progress events = %+v", rows)
	}
	wantKeys(t, rows[0], contractEventKeys...)
	if strings.Contains(rows[0].Raw, "tài liệu") || strings.Contains(rows[0].Raw, expected) {
		t.Fatalf("the event carries the update: %s", rows[0].Raw)
	}
	var ve *ValidationError
	if _, err := e.cons.UpdateProgress(context.Background(), f, cv.Contract.ID, " ", nil, nil); !errors.As(err, &ve) || ve.Fields["note"] == "" {
		t.Fatalf("empty note: %v", err)
	}
}

func TestContractProgressWrites_NotFreelancer_Forbidden_Stranger404_NotSigned409(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.hired(validInput(tagOf()))
	id := cv.Contract.ID
	write := map[string]func(Viewer, uuid.UUID) error{
		"start plan": func(v Viewer, id uuid.UUID) error {
			_, err := e.cons.StartPlan(ctx, v, id, dayFromNow(0), "")
			return err
		},
		"progress": func(v Viewer, id uuid.UUID) error {
			_, err := e.cons.UpdateProgress(ctx, v, id, "Đúng tiến độ.", nil, nil)
			return err
		},
	}
	_, sentF, _, sent := e.ready(validInput(tagOf()))
	for name, w := range write {
		for who, tc := range map[string]struct {
			v    Viewer
			id   uuid.UUID
			want error
		}{
			"client": {c, id, ErrForbidden}, "moderator": {modViewer(), id, ErrForbidden}, "stranger": {freelancerViewer(), id, ErrNotFound},
			"freelancer of a sent contract": {sentF, sent.Contract.ID, ErrInvalidState},
		} {
			if err := w(tc.v, tc.id); !errors.Is(err, tc.want) {
				t.Errorf("%s by %s: %v, want %v", name, who, err, tc.want)
			}
		}
	}
	e.terminate(f, id, "personal")
	for name, w := range write {
		if err := w(f, id); !errors.Is(err, ErrInvalidState) {
			t.Errorf("%s on a terminated contract: %v, want ErrInvalidState", name, err)
		}
	}
	if n := e.count("contract_start_plans", id) + e.count("contract_progress_updates", id); n != 0 {
		t.Fatalf("refused writes left %d rows", n)
	}
}

func TestContractGet_ProgressForPartiesAndModerator(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.hired(validInput(tagOf()))
	e.startPlan(f, cv.Contract.ID, dayFromNow(1))
	for who, v := range map[string]Viewer{"client": c, "moderator": modViewer()} {
		got, err := e.cons.Get(ctx, &v, cv.Contract.ID)
		if err != nil || got.Progress == nil || len(got.Progress.Plans) != 1 {
			t.Fatalf("%s reads progress: %+v, %v", who, got, err)
		}
	}
	dc, _, _, draft := e.ready(validInput(tagOf()))
	if got, err := e.cons.Get(ctx, &dc, draft.Contract.ID); err != nil || got.Progress != nil {
		t.Fatalf("progress of a contract not signed yet: %+v, %v", got.Progress, err)
	}
	e.terminate(c, cv.Contract.ID, "late")
	if got, err := e.cons.Get(ctx, &f, cv.Contract.ID); err != nil || got.Progress == nil || len(got.Progress.Plans) != 1 || got.Progress.Level != 0 {
		t.Fatalf("progress of a terminated contract: %+v, %v", got.Progress, err)
	}
}

func TestContractMine_ProgressLevel(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.hired(validInput(tagOf()))
	id := cv.Contract.ID
	e.startPlan(f, id, dayFromNow(0))
	var planID uuid.UUID
	if err := e.pool.QueryRow(ctx, `SELECT id FROM job.contract_start_plans WHERE contract_id = $1`, id).Scan(&planID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.contract_reminders (id, contract_id, kind, level, milestone_seq, anchor, at)
		VALUES ($1,$2,'start_overdue',2,0,$3,now())`, uuid.New(), id, "plan:"+planID.String()); err != nil {
		t.Fatal(err)
	}
	level := func(v Viewer, role string) int {
		t.Helper()
		items, err := e.cons.Mine(ctx, v, role)
		if err != nil {
			t.Fatal(err)
		}
		i := slices.IndexFunc(items, func(x ContractListItem) bool { return x.Contract.ID == id })
		if i < 0 {
			t.Fatal("contract not listed")
		}
		return items[i].ProgressLevel
	}
	if l, lc := level(f, partyFreelancer), level(c, partyClient); l != 2 || lc != 2 {
		t.Fatalf("progress_level = %d / %d, want 2", l, lc)
	}
	if _, err := e.cons.UpdateProgress(ctx, f, id, "Đã bắt đầu.", nil, nil); err != nil {
		t.Fatal(err)
	}
	if l := level(c, partyClient); l != 0 {
		t.Fatalf("progress_level after a response = %d, want 0", l)
	}
}
