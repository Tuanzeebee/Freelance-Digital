package usecase

import (
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// contract-v2, built but not switched on (ADR-062 G11-G13).

func criteriaInput() ContractInput {
	in := goodContractInput()
	for i := range in.Milestones {
		in.Milestones[i].AcceptanceCriteria = []string{"Đủ 12 màn hình", "Có bản tối"}
	}
	return in
}

func TestPaymentDueAt_Table(t *testing.T) {
	for _, c := range []struct {
		accepted time.Time
		want     string
	}{
		{vnTime(2026, 11, 24, 10, 0), "2026-12-01T17:00:00Z"},
		{vnTime(2026, 11, 24, 23, 59), "2026-12-01T17:00:00Z"},
		{vnTime(2026, 11, 25, 0, 0), "2026-12-02T17:00:00Z"},
	} {
		if got := paymentDueAt(c.accepted, 7).Format(time.RFC3339); got != c.want {
			t.Errorf("accepted %s: due %s, want %s", c.accepted.In(vnLoc).Format(time.DateTime), got, c.want)
		}
	}
}

func TestValidateContract_V2_CriteriaRequired(t *testing.T) {
	if err := validateContract(criteriaInput(), contractTemplateV2, contractNow); err != nil {
		t.Fatalf("good v2 input: %v", err)
	}
	eleven := make([]string, 11)
	for i := range eleven {
		eleven[i] = "Tiêu chí"
	}
	for _, c := range []struct {
		name     string
		template string
		criteria []string
	}{
		{"v2 without criteria", contractTemplateV2, nil},
		{"v2 with 11 criteria", contractTemplateV2, eleven},
		{"v2 with a 301-character line", contractTemplateV2, []string{strings.Repeat("a", 301)}},
		{"v2 with a blank line", contractTemplateV2, []string{"  "}},
		{"v1 with criteria", contractTemplateV1, []string{"Đủ 12 màn hình"}},
	} {
		in := criteriaInput()
		in.Milestones[1].AcceptanceCriteria = c.criteria
		if _, ok := fieldsOf(t, validateContract(in, c.template, contractNow))["milestones.1.acceptance_criteria"]; !ok {
			t.Errorf("%s: want an error on milestones.1.acceptance_criteria", c.name)
		}
	}
	if err := validateContract(goodContractInput(), contractTemplateV1, contractNow); err != nil {
		t.Fatalf("v1 without criteria: %v", err)
	}
}

func TestContractV2_Render_HasCriteriaAndPaymentClause(t *testing.T) {
	d := goldenDoc()
	d.Contract.Template = contractTemplateV2
	d.Milestones[0].AcceptanceCriteria = []string{"Đủ 12 màn hình", "Có bản tối"}
	d.Milestones[1].AcceptanceCriteria = []string{"File Figma có component"}
	text, hash, err := RenderContract(d)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"Mẫu: contract-v2", "BẢN NHÁP — CHỜ LUẬT SƯ DUYỆT", "    1. Đủ 12 màn hình", "    2. Có bản tối",
		"    1. File Figma có component", "trong vòng 7 ngày lịch kể từ ngày milestone đó được nghiệm thu trên Prova",
		"thanh toán của milestone đó đã được Bên B xác nhận trên Prova", "quy trình tranh chấp job của Prova",
		"phải nêu rõ tiêu chí nào chưa đạt"} {
		if !strings.Contains(text, want) {
			t.Errorf("v2 text lacks %q", want)
		}
	}
	// the same doc on contract-v1 ignores the criteria: its pinned text is unchanged
	d.Contract.Template = contractTemplateV1
	if _, v1, _ := RenderContract(d); hex.EncodeToString(v1) != contractV1GoldenHash || string(v1) == string(hash) {
		t.Fatalf("v1 hash %x", v1)
	}
}

func TestRenderContract_UnknownTemplate_Error(t *testing.T) {
	d := goldenDoc()
	d.Contract.Template = "contract-v9"
	if _, _, err := RenderContract(d); err == nil {
		t.Fatal("want an error for an unknown template")
	}
}

// acceptedV2 is a v2 contract whose milestone 1 was accepted at at.
func acceptedV2(at time.Time) (*entity.Contract, []entity.Milestone, *repository.DeliveryRecord) {
	c := &entity.Contract{ID: uuid.New(), Status: contractCompleted, Template: contractTemplateV2, RightsKind: rightsAssignment}
	ms := []entity.Milestone{{Seq: 1, DueDate: "2026-11-30", ReviewDays: 3, AcceptanceCriteria: []string{"Đủ màn hình"}}}
	d := entity.Delivery{ID: uuid.New(), MilestoneSeq: 1, Version: 1, At: at.Add(-time.Hour)}
	rec := &repository.DeliveryRecord{Deliveries: []entity.Delivery{d},
		Reviews: []entity.DeliveryReview{{DeliveryID: d.ID, Decision: decisionAccepted, At: at}}}
	return c, ms, rec
}

func TestMilestoneStates_V2_PaymentDueAndOverdue(t *testing.T) {
	accepted := vnTime(2026, 11, 24, 10, 0)
	due := paymentDueAt(accepted, 7)
	c, ms, rec := acceptedV2(accepted)
	m := milestoneStates(c, ms, rec, due.Add(-time.Second))[0]
	if m.PaymentDueAt == nil || !m.PaymentDueAt.Equal(due) || m.PaymentOverdue {
		t.Fatalf("before the deadline: %+v", m)
	}
	mds := milestoneStates(c, ms, rec, due)
	if !mds[0].PaymentOverdue {
		t.Fatalf("at the deadline: %+v", mds[0])
	}
	// a confirmed payment is never overdue
	applyPayments(mds, c.RightsKind, []entity.MilestonePayment{{ID: uuid.New(), MilestoneSeq: 1, Kind: paymentConfirmed, At: due}})
	if mds[0].PaymentOverdue || mds[0].PaymentDueAt == nil {
		t.Fatalf("confirmed: %+v", mds[0])
	}
	// contract-v1 has no payment deadline
	c.Template = contractTemplateV1
	if m := milestoneStates(c, ms, rec, due.Add(30*24*time.Hour))[0]; m.PaymentDueAt != nil || m.PaymentOverdue {
		t.Fatalf("v1: %+v", m)
	}
	// not accepted: no deadline
	c.Template = contractTemplateV2
	rec.Reviews = nil
	if m := milestoneStates(c, ms, rec, due)[0]; m.PaymentDueAt != nil {
		t.Fatalf("in review: %+v", m)
	}
}

func paymentFacts(template, status string, accepted time.Time) (*repository.ReminderFacts, uuid.UUID) {
	c, ms, rec := acceptedV2(accepted)
	c.Template, c.Status = template, status
	signed := accepted.Add(-30 * 24 * time.Hour)
	c.SignedAt = &signed
	now := accepted
	f := &repository.ReminderFacts{Contract: c, Milestones: ms, Deliveries: rec, LastResponse: &now,
		Plan: &entity.StartPlan{ID: uuid.New(), StartDate: "2026-01-01", At: signed}}
	return f, rec.Deliveries[0].ID
}

func TestDueReminders_PaymentV2_SoonThenOverdueTwice_StopsWhenConfirmed(t *testing.T) {
	accepted := vnTime(2026, 11, 24, 10, 0)
	due := paymentDueAt(accepted, 7)
	f, did := paymentFacts(contractTemplateV2, contractCompleted, accepted)
	wantDue(t, f, nil, due.Add(-24*time.Hour-time.Minute))
	d := wantDue(t, f, nil, due.Add(-24*time.Hour), reminderPaymentDueSoon+"/1")
	if d[0].Level != 1 || d[0].Anchor != "payment:"+did.String() {
		t.Fatalf("due soon = %+v", d[0])
	}
	sent(f, d[0], due.Add(-24*time.Hour))
	wantDue(t, f, nil, due.Add(-time.Minute))
	d = wantDue(t, f, nil, due, reminderPaymentOverdue+"/1")
	if d[0].Level != 2 {
		t.Fatalf("overdue = %+v", d[0])
	}
	sent(f, d[0], due.Add(time.Hour))
	wantDue(t, f, nil, due.Add(time.Hour+paymentOverdueRepeat-time.Minute))
	d = wantDue(t, f, nil, due.Add(time.Hour+paymentOverdueRepeat), reminderPaymentOverdue+"/1")
	if d[0].Level != 3 || d[0].Anchor != "payment:"+did.String()+":7d" {
		t.Fatalf("second overdue = %+v", d[0])
	}
	sent(f, d[0], due.Add(time.Hour+paymentOverdueRepeat))
	wantDue(t, f, nil, due.Add(90*24*time.Hour)) // exactly twice
	// confirmed before the deadline: nothing at all
	f, _ = paymentFacts(contractTemplateV2, contractSigned, accepted)
	f.Payments = []entity.MilestonePayment{{ID: uuid.New(), MilestoneSeq: 1, Kind: paymentConfirmed, At: accepted}}
	wantDue(t, f, nil, due.Add(-24*time.Hour))
	wantDue(t, f, nil, due.Add(8*24*time.Hour))
	// a declaration not yet confirmed still counts as unpaid
	f, _ = paymentFacts(contractTemplateV2, contractTerminated, accepted)
	f.Payments = []entity.MilestonePayment{{ID: uuid.New(), MilestoneSeq: 1, Kind: paymentDeclared, At: accepted}}
	wantDue(t, f, nil, due, reminderPaymentOverdue+"/1")
}

func TestDueReminders_PaymentV1_Never(t *testing.T) {
	accepted := vnTime(2026, 11, 24, 10, 0)
	f, _ := paymentFacts(contractTemplateV1, contractCompleted, accepted)
	wantDue(t, f, nil, paymentDueAt(accepted, 7).Add(-24*time.Hour))
	wantDue(t, f, nil, paymentDueAt(accepted, 7).Add(30*24*time.Hour))
}

// An ended contract gets payment reminders only: no start or milestone series.
func TestDueReminders_EndedContract_OnlyPayment(t *testing.T) {
	accepted := vnTime(2026, 11, 24, 10, 0)
	f, _ := paymentFacts(contractTemplateV2, contractTerminated, accepted)
	f.Plan, f.LastResponse = nil, nil
	f.Milestones = append(f.Milestones, entity.Milestone{Seq: 2, DueDate: "2026-11-01", ReviewDays: 3})
	wantDue(t, f, nil, paymentDueAt(accepted, 7), reminderPaymentOverdue+"/1")
}

func TestValidateCriteriaRefs(t *testing.T) {
	m := entity.Milestone{AcceptanceCriteria: []string{"a", "b", "c"}}
	for _, c := range []struct {
		template string
		refs     []int
		ok       bool
	}{
		{contractTemplateV2, []int{1, 3}, true},
		{contractTemplateV2, nil, false},
		{contractTemplateV2, []int{0}, false},
		{contractTemplateV2, []int{4}, false},
		{contractTemplateV2, []int{2, 2}, false},
		{contractTemplateV1, nil, true},
		{contractTemplateV1, []int{1}, false},
	} {
		err := validateCriteriaRefs(c.template, m, c.refs)
		if (err == nil) != c.ok {
			t.Errorf("%s %v: err = %v", c.template, c.refs, err)
		}
		if err != nil {
			if _, ok := fieldsOf(t, err)["criteria_refs"]; !ok {
				t.Errorf("%s %v: want criteria_refs, got %v", c.template, c.refs, err)
			}
		}
	}
}
