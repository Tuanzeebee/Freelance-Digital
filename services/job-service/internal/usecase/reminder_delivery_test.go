package usecase

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Review reminders (delivery Phase 2; D3, D24, X1-A).

// inReview is a signed contract with one milestone due on dueDate whose version 1 was submitted at at.
func inReview(template, dueDate string, at time.Time) (*repository.ReminderFacts, uuid.UUID) {
	signed := at.Add(-30 * 24 * time.Hour)
	f := signedFacts(signed, dueDate)
	f.Contract.Status, f.Contract.Template = contractSigned, template
	f.Milestones[0].ReviewDays = 3
	f.Plan = &entity.StartPlan{ID: uuid.New(), StartDate: "2026-01-01", At: signed}
	now := at
	f.LastResponse = &now // no start-plan reminders in the way
	d := entity.Delivery{ID: uuid.New(), MilestoneSeq: 1, Version: 1, At: at}
	f.Deliveries = &repository.DeliveryRecord{Deliveries: []entity.Delivery{d}}
	return f, d.ID
}

func TestDueReminders_ReviewContractV1_SoonThenOverdueTwice(t *testing.T) {
	at := vnTime(2026, 11, 2, 15, 0)
	due := reviewDueAt(at, 3) // 00:00 VN on 6 Nov
	f, did := inReview(contractTemplateV1, "2026-11-01", at)
	// the milestone is past its due date but in review: no milestone reminder
	wantDue(t, f, nil, due.Add(-24*time.Hour-time.Minute))
	d := wantDue(t, f, nil, due.Add(-24*time.Hour), reminderReviewDueSoon+"/1")
	if d[0].Level != 1 || d[0].Anchor != "delivery:"+did.String() {
		t.Fatalf("due soon = %+v", d[0])
	}
	sent(f, d[0], due.Add(-24*time.Hour))
	wantDue(t, f, nil, due.Add(-time.Minute))
	d = wantDue(t, f, nil, due, reminderReviewOverdue+"/1")
	if d[0].Level != 2 {
		t.Fatalf("overdue = %+v", d[0])
	}
	sent(f, d[0], due.Add(time.Hour)) // a late round: the next one counts from here
	wantDue(t, f, nil, due.Add(time.Hour+reviewOverdueRepeat-time.Minute))
	d = wantDue(t, f, nil, due.Add(time.Hour+reviewOverdueRepeat), reminderReviewOverdue+"/1")
	if d[0].Level != 3 || d[0].Anchor != "delivery:"+did.String()+":7d" {
		t.Fatalf("second overdue = %+v", d[0])
	}
	sent(f, d[0], due.Add(time.Hour+reviewOverdueRepeat))
	wantDue(t, f, nil, due.Add(60*24*time.Hour)) // D24: twice, then never again
}

func TestDueReminders_ReviewWithClause_SoonOnly_RoundAcceptsAfter(t *testing.T) {
	templateCaps["unit-auto"] = templateCap{AutoAccept: true}
	defer delete(templateCaps, "unit-auto")
	at := vnTime(2026, 11, 2, 15, 0)
	due := reviewDueAt(at, 3)
	f, _ := inReview("unit-auto", "2026-12-31", at)
	wantDue(t, f, nil, due.Add(-time.Hour), reminderReviewDueSoon+"/1")
	wantDue(t, f, nil, due) // late round: no due-soon after the deadline, no overdue warning
	wantDue(t, f, nil, due.Add(30*24*time.Hour))
}

func TestDueReminders_RevisionRequested_MilestoneRemindersBack_AcceptedNone(t *testing.T) {
	at := vnTime(2026, 11, 2, 15, 0)
	f, did := inReview(contractTemplateV1, "2026-11-01", at)
	f.Deliveries.Reviews = []entity.DeliveryReview{{DeliveryID: did, Decision: decisionRevision, At: at.Add(time.Hour)}}
	wantDue(t, f, nil, at.Add(2*time.Hour), reminderMilestoneOverdue+"/1") // the freelancer owes a new version
	f.Deliveries.Reviews[0].Decision = decisionAccepted
	wantDue(t, f, nil, at.Add(30*24*time.Hour))
}

func TestDueReminders_NewVersion_NewSeries(t *testing.T) {
	at := vnTime(2026, 11, 2, 15, 0)
	f, did := inReview(contractTemplateV1, "2026-12-31", at)
	due := reviewDueAt(at, 3)
	d := wantDue(t, f, nil, due, reminderReviewOverdue+"/1")
	sent(f, d[0], due)
	f.Deliveries.Reviews = []entity.DeliveryReview{{DeliveryID: did, Decision: decisionRevision, At: due.Add(time.Hour)}}
	v2 := entity.Delivery{ID: uuid.New(), MilestoneSeq: 1, Version: 2, At: due.Add(2 * time.Hour)}
	f.Deliveries.Deliveries = append(f.Deliveries.Deliveries, v2)
	d = wantDue(t, f, nil, reviewDueAt(v2.At, 3), reminderReviewOverdue+"/1")
	if d[0].Anchor != "delivery:"+v2.ID.String() || d[0].Level != 2 {
		t.Fatalf("v2 overdue = %+v", d[0])
	}
}
