package usecase

import (
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

var testTimings = ReminderTimings{PlanAfter: 24 * time.Hour, OverdueAfter: 24 * time.Hour, FinalAfter: 48 * time.Hour,
	MilestoneBefore: 24 * time.Hour, ReviewBefore: 24 * time.Hour}

// kinds lists the kinds of due reminders, with the milestone seq for milestone ones ("milestone_overdue/2").
func dueKinds(ds []dueReminder) []string {
	out := []string{}
	for _, d := range ds {
		k := d.Kind
		if d.MilestoneSeq > 0 {
			k += "/" + string(rune('0'+d.MilestoneSeq))
		}
		out = append(out, k)
	}
	return out
}

func wantDue(t *testing.T, f *repository.ReminderFacts, done map[int]bool, now time.Time, want ...string) []dueReminder {
	t.Helper()
	got := dueReminders(f, done, now, testTimings)
	if want == nil {
		want = []string{}
	}
	if !slices.Equal(dueKinds(got), want) {
		t.Fatalf("at %s: due = %v, want %v", now.In(vnLoc).Format(time.DateTime), dueKinds(got), want)
	}
	return got
}

func sent(f *repository.ReminderFacts, d dueReminder, at time.Time) {
	f.Reminders = append(f.Reminders, entity.ContractReminder{Kind: d.Kind, Level: d.Level, MilestoneSeq: d.MilestoneSeq, Anchor: d.Anchor, At: at})
}

func signedFacts(signedAt time.Time, dues ...string) *repository.ReminderFacts {
	f := &repository.ReminderFacts{Contract: &entity.Contract{ID: uuid.New(), SignedAt: &signedAt}}
	for i, d := range dues {
		f.Milestones = append(f.Milestones, entity.Milestone{Seq: i + 1, DueDate: d})
	}
	return f
}

func TestDueReminders_PlanMissing(t *testing.T) {
	signed := vnTime(2026, 10, 22, 9, 0)
	f := signedFacts(signed, "2026-12-31")
	wantDue(t, f, nil, signed.Add(23*time.Hour+59*time.Minute))
	d := wantDue(t, f, nil, signed.Add(24*time.Hour), reminderPlanMissing)
	if d[0].Level != 1 || d[0].Anchor != anchorSigned {
		t.Fatalf("plan_missing = %+v", d[0])
	}
	sent(f, d[0], signed.Add(24*time.Hour))
	wantDue(t, f, nil, signed.Add(240*time.Hour)) // once only: the spec has no level 2 without a plan
	f.Reminders = nil
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-12-01", At: signed.Add(time.Hour)}
	wantDue(t, f, nil, signed.Add(25*time.Hour)) // a plan in time: no reminder
}

func TestDueReminders_StartChain(t *testing.T) {
	signed := vnTime(2026, 10, 22, 9, 0)
	f := signedFacts(signed, "2026-12-31")
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-24", At: signed.Add(time.Hour)}
	f.LastResponse = &f.Plan.At
	wantDue(t, f, nil, vnTime(2026, 10, 23, 23, 59))
	d := wantDue(t, f, nil, vnTime(2026, 10, 24, 0, 0), reminderStartDue)
	if d[0].Level != 1 || d[0].Anchor != planAnchor(f.Plan) {
		t.Fatalf("start_due = %+v", d[0])
	}
	sent(f, d[0], vnTime(2026, 10, 24, 0, 5))
	// level 2 counts 24 hours from when level 1 was really sent
	wantDue(t, f, nil, vnTime(2026, 10, 25, 0, 4))
	d = wantDue(t, f, nil, vnTime(2026, 10, 25, 0, 5), reminderStartOverdue)
	if d[0].Level != 2 {
		t.Fatalf("start_overdue = %+v", d[0])
	}
	// level 3 counts 48 hours from when level 2 was really sent
	l2 := vnTime(2026, 10, 25, 6, 0)
	sent(f, d[0], l2)
	wantDue(t, f, nil, l2.Add(48*time.Hour-time.Minute))
	d = wantDue(t, f, nil, l2.Add(48*time.Hour), reminderStartFinal)
	if d[0].Level != 3 {
		t.Fatalf("start_final = %+v", d[0])
	}
	sent(f, d[0], l2.Add(48*time.Hour))
	wantDue(t, f, nil, l2.Add(500*time.Hour))
}

func TestDueReminders_LateRound_OneLevelAtATime(t *testing.T) {
	signed := vnTime(2026, 10, 22, 9, 0)
	f := signedFacts(signed, "2026-12-31")
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-22", At: signed.Add(time.Hour)}
	f.LastResponse = &f.Plan.At
	now := vnTime(2026, 10, 30, 9, 0) // the service was down for a week
	d := wantDue(t, f, nil, now, reminderStartDue)
	sent(f, d[0], now)
	// the freelancer still gets a full day after the late level 1 (another pod's round right after sends nothing)
	wantDue(t, f, nil, now.Add(time.Millisecond))
	wantDue(t, f, nil, now.Add(24*time.Hour-time.Minute))
	wantDue(t, f, nil, now.Add(24*time.Hour), reminderStartOverdue)
}

func TestDueReminders_PlanOnTheStartDay_CountsFromTheConfirmation(t *testing.T) {
	signed := vnTime(2026, 10, 20, 9, 0)
	f := signedFacts(signed, "2026-12-31")
	confirmed := vnTime(2026, 10, 22, 23, 50) // "today", ten minutes before midnight
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-22", At: confirmed}
	f.LastResponse = &confirmed
	wantDue(t, f, nil, vnTime(2026, 10, 22, 23, 55))
	wantDue(t, f, nil, vnTime(2026, 10, 23, 0, 10))
	wantDue(t, f, nil, confirmed.Add(24*time.Hour-time.Minute))
	d := wantDue(t, f, nil, confirmed.Add(24*time.Hour), reminderStartDue)
	sent(f, d[0], confirmed.Add(24*time.Hour))
	wantDue(t, f, nil, confirmed.Add(48*time.Hour-time.Minute))
	wantDue(t, f, nil, confirmed.Add(48*time.Hour), reminderStartOverdue)
}

func TestDueReminders_ResponseResets(t *testing.T) {
	signed := vnTime(2026, 10, 22, 9, 0)
	f := signedFacts(signed, "2026-12-31")
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-24", At: signed.Add(time.Hour)}
	d := wantDue(t, f, nil, vnTime(2026, 10, 24, 1, 0), reminderStartDue)
	sent(f, d[0], vnTime(2026, 10, 24, 1, 0))
	moved := vnTime(2026, 10, 24, 8, 0) // a card moved on the board
	f.LastResponse = &moved
	wantDue(t, f, nil, vnTime(2026, 10, 27, 0, 0))
	// a new plan is a new series: it starts again from level 1
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-28", At: vnTime(2026, 10, 27, 10, 0)}
	f.LastResponse = &f.Plan.At
	wantDue(t, f, nil, vnTime(2026, 10, 27, 23, 0))
	d = wantDue(t, f, nil, vnTime(2026, 10, 28, 0, 1), reminderStartDue)
	if d[0].Anchor != planAnchor(f.Plan) {
		t.Fatalf("anchor of the new series = %s", d[0].Anchor)
	}
	// work before the start date counts as starting
	early := vnTime(2026, 10, 27, 11, 0)
	f.LastResponse = &early
	wantDue(t, f, nil, vnTime(2026, 10, 30, 0, 0))
}

func TestDueReminders_Milestones(t *testing.T) {
	signed := vnTime(2026, 10, 20, 9, 0)
	f := signedFacts(signed, "2026-10-25", "2026-11-10")
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-21", At: signed.Add(time.Hour)}
	work := vnTime(2026, 10, 21, 9, 0)
	f.LastResponse = &work
	wantDue(t, f, nil, vnTime(2026, 10, 24, 23, 59))
	d := wantDue(t, f, nil, vnTime(2026, 10, 25, 0, 0), reminderMilestoneDueSoon+"/1")
	if d[0].Level != 1 || d[0].Anchor != "due:2026-10-25" {
		t.Fatalf("due soon = %+v", d[0])
	}
	sent(f, d[0], vnTime(2026, 10, 25, 0, 0))
	wantDue(t, f, nil, vnTime(2026, 10, 25, 23, 59))
	d = wantDue(t, f, nil, vnTime(2026, 10, 26, 0, 0), reminderMilestoneOverdue+"/1")
	if d[0].Level != 2 {
		t.Fatalf("overdue = %+v", d[0])
	}
	sent(f, d[0], vnTime(2026, 10, 26, 0, 0))
	wantDue(t, f, nil, vnTime(2026, 11, 1, 0, 0))
	// a round after the due date skips the "due soon" reminder
	wantDue(t, f, nil, vnTime(2026, 11, 12, 0, 0), reminderMilestoneOverdue+"/2")
	// a milestone done on the board is not reminded of
	wantDue(t, f, map[int]bool{2: true}, vnTime(2026, 11, 12, 0, 0))
	// a new due date (a later amendment) is a new series
	f.Milestones[0].DueDate = "2026-11-05"
	wantDue(t, f, map[int]bool{2: true}, vnTime(2026, 11, 6, 0, 0), reminderMilestoneOverdue+"/1")
}

func TestProgressLevel_UnansweredCurrentReminders(t *testing.T) {
	plan := &entity.StartPlan{ID: uuid.New(), StartDate: "2026-10-24"}
	ms := []entity.Milestone{{Seq: 1, DueDate: "2026-10-25"}}
	at := vnTime(2026, 10, 25, 0, 0)
	r := func(kind string, level, seq int, anchor string) entity.ContractReminder {
		return entity.ContractReminder{Kind: kind, Level: level, MilestoneSeq: seq, Anchor: anchor, At: at}
	}
	before, after := at.Add(-time.Hour), at.Add(time.Hour)
	for _, tc := range []struct {
		name string
		rs   []entity.ContractReminder
		plan *entity.StartPlan
		last *time.Time
		want int
	}{
		{"nothing sent", nil, plan, nil, 0},
		{"plan missing, no plan", []entity.ContractReminder{r(reminderPlanMissing, 1, 0, anchorSigned)}, nil, nil, 1},
		{"plan missing, then a plan", []entity.ContractReminder{r(reminderPlanMissing, 1, 0, anchorSigned)}, plan, nil, 0},
		{"level 3 unanswered", []entity.ContractReminder{r(reminderStartDue, 1, 0, planAnchor(plan)), r(reminderStartFinal, 3, 0, planAnchor(plan))}, plan, &before, 3},
		{"level 3 answered", []entity.ContractReminder{r(reminderStartFinal, 3, 0, planAnchor(plan))}, plan, &after, 0},
		{"level 3 of an older plan", []entity.ContractReminder{r(reminderStartFinal, 3, 0, "plan:old")}, plan, nil, 0},
		{"milestone overdue", []entity.ContractReminder{r(reminderMilestoneOverdue, 2, 1, "due:2026-10-25")}, plan, &before, 2},
		{"milestone moved since", []entity.ContractReminder{r(reminderMilestoneOverdue, 2, 1, "due:2026-10-20")}, plan, &before, 0},
	} {
		if got := progressLevel(tc.rs, tc.plan, ms, tc.last); got != tc.want {
			t.Errorf("%s: level %d, want %d", tc.name, got, tc.want)
		}
	}
}
