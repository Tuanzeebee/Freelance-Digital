package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// contract-v2 is off: new contracts stay contract-v1 (G11). These tests switch a draft to v2 by SQL.

// useTemplate sets a contract's template directly (tests only: there is no route or setting for it).
func useTemplate(t *testing.T, e *contractEnv, contractID uuid.UUID, template string) {
	t.Helper()
	if _, err := e.pool.Exec(context.Background(), `UPDATE job.contracts SET template = $2 WHERE id = $1`, contractID, template); err != nil {
		t.Fatal(err)
	}
}

// hiredV2 is a signed contract-v2 with one milestone (three criteria, maxRev revisions).
func (e *deliveryEnv) hiredV2(maxRev int) (c, f Viewer, jobID, id uuid.UUID) {
	e.t.Helper()
	ctx := context.Background()
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	id = cv.Contract.ID
	useTemplate(e.t, e.contractEnv, id, contractTemplateV2)
	in := termsOfView(cv)
	in.Milestones = in.Milestones[:1]
	in.Milestones[0].MaxRevisions, in.Milestones[0].ReviewDays = maxRev, 3
	in.Milestones[0].AcceptanceCriteria = []string{"Đủ 12 màn hình", "Có bản tối", "Có file Figma"}
	if _, err := e.cons.Update(ctx, c, id, in); err != nil {
		e.t.Fatalf("Update: %v", err)
	}
	if _, err := e.cons.SetParty(ctx, c, id, clientParty); err != nil {
		e.t.Fatalf("SetParty client: %v", err)
	}
	if _, err := e.cons.Send(ctx, c, id); err != nil {
		e.t.Fatalf("Send: %v", err)
	}
	cv, err := e.cons.SetParty(ctx, f, id, freelancerParty)
	if err != nil {
		e.t.Fatalf("SetParty freelancer: %v", err)
	}
	for _, v := range []Viewer{c, f} {
		if _, err := e.sign(v, cv); err != nil {
			e.t.Fatalf("sign: %v", err)
		}
	}
	return c, f, jobID, id
}

func TestCreate_DefaultTemplate_StillV1(t *testing.T) {
	if newContractTemplate != contractTemplateV1 {
		t.Fatalf("newContractTemplate = %s: contract-v2 is switched on only after the lawyer's approval (G11)", newContractTemplate)
	}
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(validInput(tagOf()))
	if cv := e.create(c, jobID, p.ID); cv.Contract.Template != contractTemplateV1 {
		t.Fatalf("template = %s", cv.Contract.Template)
	}
}

func TestContractV2_SignedTextHasCriteria_V1RefusesThem(t *testing.T) {
	e := newDeliveryEnv(t)
	c, _, _, id := e.hiredV2(1)
	cv := mustGet(t, e, c, id)
	if cv.Contract.Template != contractTemplateV2 || !slices.Equal(cv.Milestones[0].AcceptanceCriteria, []string{"Đủ 12 màn hình", "Có bản tối", "Có file Figma"}) {
		t.Fatalf("v2 contract: %s %+v", cv.Contract.Template, cv.Milestones[0])
	}
	// a v1 draft refuses criteria
	c2, _, jobID, p := e.applied(validInput(tagOf()))
	cv2 := e.create(c2, jobID, p.ID)
	in := termsOfView(cv2)
	in.Milestones[0].AcceptanceCriteria = []string{"Đủ 12 màn hình"}
	_, err := e.cons.Update(context.Background(), c2, cv2.Contract.ID, in)
	if _, ok := fieldsOf(t, err)["milestones.0.acceptance_criteria"]; !ok {
		t.Fatalf("v1 with criteria: %v", err)
	}
}

func TestContractV2Migration_CriteriaFrozenAfterSigning(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, _, id := e.hiredV2(1)
	_, err := e.pool.Exec(context.Background(), `UPDATE job.contract_milestones SET acceptance_criteria = '["Khác"]' WHERE contract_id = $1`, id)
	var pg *pgconn.PgError
	if !errors.As(err, &pg) || pg.Code != "55000" {
		t.Fatalf("criteria edit after signing: %v", err)
	}
	for _, bad := range []string{`[]`, `["a","b","c","d","e","f","g","h","i","j","k"]`, `[""]`, `[1]`, `{"a":1}`} {
		_, err := e.pool.Exec(context.Background(), `INSERT INTO job.contract_milestones
			(id, contract_id, seq, title, amount_vnd, due_date, review_days, max_revisions, acceptance_criteria)
			VALUES ($1, $2, 5, 'x', 100000, now()::date, 3, 0, $3::jsonb)`, uuid.New(), id, bad)
		if !errors.As(err, &pg) || (pg.Code != "23514" && pg.Code != "55000") {
			t.Errorf("criteria %s: %v", bad, err)
		}
	}
}

// A review row without criteria_refs (every contract-v1 review) chains the same payload as before 0028.
func TestChain_DeliveryReviewWithoutRefs_HashUnchanged(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(1, 1)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0]
	if _, err := e.cons.RequestRevision(ctx, c, id, d.ID, "Thiếu bản tối", nil); err != nil {
		t.Fatal(err)
	}
	srcs := e.unchained()
	var got string
	for _, s := range srcs {
		if s.Kind == "delivery_review" && s.SubjectID == id {
			got = string(s.Payload)
		}
	}
	var old string
	if err := e.pool.QueryRow(ctx, `SELECT jsonb_build_object('id', v.id, 'delivery_id', v.delivery_id, 'decision', v.decision,
		'reason', v.reason, 'account_id', coalesce(v.account_id::text,''),
		'at', to_char(v.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
		FROM job.delivery_reviews v WHERE v.contract_id = $1`, id).Scan(&old); err != nil {
		t.Fatal(err)
	}
	if got == "" || got != old {
		t.Fatalf("payload changed:\n got %s\nwant %s", got, old)
	}
}

func (e *deliveryEnv) unchained() []repository.ChainSource {
	e.t.Helper()
	var out []repository.ChainSource
	if err := repository.NewStore(e.pool).InTx(context.Background(), func(tx *repository.Tx) (err error) {
		out, err = tx.UnchainedSources(context.Background(), 1000)
		return err
	}); err != nil {
		e.t.Fatal(err)
	}
	return out
}

func (e *deliveryEnv) submitted(f Viewer, id uuid.UUID) uuid.UUID {
	e.t.Helper()
	return milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0].ID
}

func (e *deliveryEnv) reviewCount(id uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.delivery_reviews WHERE contract_id = $1`, id).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestRequestRevision_V2_RefsOutOfRangeOrEmpty_400_NothingWritten(t *testing.T) {
	e := newDeliveryEnv(t)
	c, f, _, id := e.hiredV2(1)
	did := e.submitted(f, id)
	for _, refs := range [][]int{nil, {}, {0}, {4}, {1, 1}} {
		_, err := e.cons.RequestRevision(context.Background(), c, id, did, "Thiếu bản tối", refs)
		if _, ok := fieldsOf(t, err)["criteria_refs"]; !ok {
			t.Errorf("refs %v: %v", refs, err)
		}
	}
	if n := e.reviewCount(id); n != 0 {
		t.Fatalf("%d reviews written", n)
	}
}

func TestRequestRevision_V1_RefsGiven_400(t *testing.T) {
	e := newDeliveryEnv(t)
	c, f, _, id := e.hiredWith(1, 1)
	did := e.submitted(f, id)
	_, err := e.cons.RequestRevision(context.Background(), c, id, did, "Thiếu bản tối", []int{1})
	if _, ok := fieldsOf(t, err)["criteria_refs"]; !ok {
		t.Fatalf("v1 with refs: %v", err)
	}
	if n := e.reviewCount(id); n != 0 {
		t.Fatalf("%d reviews written", n)
	}
}

func TestRequestRevision_V2_ValidRefs_StoredAndChained(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredV2(1)
	did := e.submitted(f, id)
	cv, err := e.cons.RequestRevision(ctx, c, id, did, "Thiếu bản tối", []int{3, 2})
	if err != nil {
		t.Fatal(err)
	}
	if r := milestoneOf(cv, 1).Deliveries[0].Review; r == nil || !slices.Equal(r.CriteriaRefs, []int{2, 3}) {
		t.Fatalf("review = %+v", r)
	}
	srcs := e.unchained()
	found := false
	for _, s := range srcs {
		if s.Kind == "delivery_review" && s.SubjectID == id {
			found = strings.Contains(string(s.Payload), `"criteria_refs": [2, 3]`)
		}
	}
	if !found {
		t.Fatal("chained payload lacks criteria_refs")
	}
	// an acceptance names no criteria
	did2 := e.submitted(f, id)
	if _, err := e.cons.AcceptDelivery(ctx, c, id, did2); err != nil {
		t.Fatal(err)
	}
	m := milestoneOf(mustGet(t, e, c, id), 1)
	if m.Deliveries[0].Review.CriteriaRefs != nil || m.PaymentDueAt == nil || m.PaymentOverdue {
		t.Fatalf("accepted: %+v", m)
	}
	if want := paymentDueAt(m.Deliveries[0].Review.At, 7); !m.PaymentDueAt.Equal(want) {
		t.Fatalf("payment_due_at %s, want %s", m.PaymentDueAt, want)
	}
}

// Payment reminders on a v2 contract completed by its only acceptance: concurrent rounds send each
// reminder once; due_soon to the client, overdue to both, twice; nothing after confirmation.
func TestPaymentReminder_DueSoonOnce_OverdueTwice_StopsWhenConfirmed(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.hiredV2(0)
	did := e.submitted(f, id)
	cv, err := e.cons.AcceptDelivery(ctx, c, id, did)
	if err != nil {
		t.Fatal(err)
	}
	if cv.Contract.Status != contractCompleted {
		t.Fatalf("status %s", cv.Contract.Status)
	}
	due := *milestoneOf(cv, 1).PaymentDueAt
	concurrent := func(at time.Time) {
		var wg sync.WaitGroup
		for range 4 {
			wg.Add(1)
			go func() { defer wg.Done(); _, _ = e.reminderAt(at).Run(ctx) }()
		}
		wg.Wait()
	}
	concurrent(due.Add(-time.Hour))
	concurrent(due.Add(time.Minute))
	concurrent(due.Add(time.Minute + paymentOverdueRepeat))
	e.round(due.Add(60 * 24 * time.Hour))
	got := slices.DeleteFunc(e.reminderKinds(id), func(k string) bool { return !strings.HasPrefix(k, "payment_") })
	if !slices.Equal(got, []string{"payment_due_soon/1", "payment_overdue/2", "payment_overdue/3"}) {
		t.Fatalf("payment reminders: %v", got)
	}
	soon := reminderEvents(e.outbox(jobID, TopicContractReminder), reminderPaymentDueSoon)
	if len(soon) != 1 || !slices.Equal(soon[0].Fields["recipient_ids"].([]any), []any{c.AccountID.String()}) {
		t.Fatalf("payment_due_soon events = %+v", soon)
	}
	if over := reminderEvents(e.outbox(jobID, TopicContractOverdue), reminderPaymentOverdue); len(over) != 2 || len(over[0].Fields["recipient_ids"].([]any)) != 2 {
		t.Fatalf("payment_overdue events = %+v", over)
	}

	// confirmed before the deadline: no payment reminder at all
	c2, f2, _, id2 := e.hiredV2(0)
	cv2, err := e.cons.AcceptDelivery(ctx, c2, id2, e.submitted(f2, id2))
	if err != nil {
		t.Fatal(err)
	}
	due2 := *milestoneOf(cv2, 1).PaymentDueAt
	if _, err := e.cons.RecordReceipt(ctx, f2, id2, 1, paidToday(e)); err != nil {
		t.Fatal(err)
	}
	e.round(due2.Add(-time.Hour))
	e.round(due2.Add(time.Hour))
	if got := slices.DeleteFunc(e.reminderKinds(id2), func(k string) bool { return !strings.HasPrefix(k, "payment_") }); len(got) != 0 {
		t.Fatalf("after confirmation: %v", got)
	}
}

func TestPaymentReminder_V1_Never(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, _, id := e.acceptedMilestone()
	e.round(time.Now().Add(30 * 24 * time.Hour))
	if got := slices.DeleteFunc(e.reminderKinds(id), func(k string) bool { return !strings.HasPrefix(k, "payment_") }); len(got) != 0 {
		t.Fatalf("v1 payment reminders: %v", got)
	}
}

func TestContractV2Migration_DownRefusedWithCriteria(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	for _, step := range []string{"down", "up"} { // no v2 data yet: down and up again work
		if err := runMigration(pool, 28, step); err != nil {
			t.Fatalf("0028 %s: %v", step, err)
		}
	}
	e := newDeliveryEnv(t)
	e.hiredV2(0)
	if err := runMigration(e.pool, 28, "down"); err == nil {
		t.Fatal("0028 down with acceptance criteria: allowed")
	}
}
