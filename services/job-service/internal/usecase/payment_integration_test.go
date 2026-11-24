package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/google/uuid"
)

// Two-sided milestone payment record (ADR-062 G6-G10).

func paidToday(e *deliveryEnv) PaymentInput {
	return PaymentInput{Method: "bank_transfer", Reference: "FT26328001", PaidOn: vnToday(e.cons.now()).Format("2006-01-02"),
		Note: "Chuyển khoản Vietcombank"}
}

// acceptedMilestone is a signed one-milestone contract whose milestone 1 is delivered and accepted (so
// the contract is completed).
func (e *deliveryEnv) acceptedMilestone() (c, f Viewer, jobID, id uuid.UUID) {
	e.t.Helper()
	c, f, jobID, id = e.hiredWith(1, 0)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0]
	if _, err := e.cons.AcceptDelivery(context.Background(), c, id, d.ID); err != nil {
		e.t.Fatalf("accept: %v", err)
	}
	return c, f, jobID, id
}

func (e *deliveryEnv) declare(c Viewer, id uuid.UUID) uuid.UUID {
	e.t.Helper()
	cv, err := e.cons.DeclarePayment(context.Background(), c, id, 1, paidToday(e))
	if err != nil {
		e.t.Fatalf("DeclarePayment: %v", err)
	}
	ps := milestoneOf(cv, 1).Payments
	return ps[len(ps)-1].ID
}

func TestPayment_DeclareConfirm_RightsTransferred_EventsOnce(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.acceptedMilestone()
	if m := milestoneOf(mustGet(t, e, c, id), 1); m.Payment != paymentUnpaid || m.Rights != rightsWithFreelancer {
		t.Fatalf("before: %s %s", m.Payment, m.Rights)
	}
	did := e.declare(c, id)
	if m := milestoneOf(mustGet(t, e, f, id), 1); m.Payment != paymentDeclared || m.Payments[0].Reference != "FT26328001" || m.Payments[0].AmountVND <= 0 {
		t.Fatalf("declared: %+v", m)
	}
	cv, err := e.cons.ConfirmPayment(ctx, f, id, 1, did)
	if err != nil {
		t.Fatal(err)
	}
	m := milestoneOf(cv, 1)
	if m.Payment != paymentConfirmed || m.Rights != rightsTransferred || m.PaymentConfirmedAt == nil {
		t.Fatalf("confirmed: %+v", m)
	}
	if n := len(e.outbox(jobID, TopicPaymentDeclared)); n != 1 {
		t.Errorf("payment_declared events: %d", n)
	}
	if n := len(e.outbox(jobID, TopicPaymentConfirmed)); n != 1 {
		t.Errorf("payment_confirmed events: %d", n)
	}
}

func TestPayment_ContestThenRedeclare_FourthDeclareExhausted(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, jobID, id := e.acceptedMilestone()
	for i := range 3 {
		did := e.declare(c, id)
		if _, err := e.cons.DeclarePayment(ctx, c, id, 1, paidToday(e)); !errors.Is(err, ErrDeclarationOpen) {
			t.Fatalf("declare %d while open: %v", i+1, err)
		}
		cv, err := e.cons.ContestPayment(ctx, f, id, 1, did, "Chưa nhận được tiền trong tài khoản")
		if err != nil || milestoneOf(cv, 1).Payment != paymentContested {
			t.Fatalf("contest %d: %v", i+1, err)
		}
	}
	if _, err := e.cons.DeclarePayment(ctx, c, id, 1, paidToday(e)); !errors.Is(err, ErrDeclarationsExhausted) {
		t.Fatalf("fourth declaration: %v", err)
	}
	if n := len(e.outbox(jobID, TopicPaymentContested)); n != 3 {
		t.Errorf("payment_contested events: %d", n)
	}
}

func TestPayment_ConfirmAndContestConcurrent_OneResponse(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	did := e.declare(c, id)
	var wg sync.WaitGroup
	errs := make([]error, 2)
	wg.Add(2)
	go func() { defer wg.Done(); _, errs[0] = e.cons.ConfirmPayment(ctx, f, id, 1, did) }()
	go func() { defer wg.Done(); _, errs[1] = e.cons.ContestPayment(ctx, f, id, 1, did, "chưa nhận") }()
	wg.Wait()
	ok, answered := 0, 0
	for _, err := range errs {
		switch {
		case err == nil:
			ok++
		case errors.Is(err, ErrDeclarationAnswered), errors.Is(err, ErrPaymentClosed):
			answered++
		default:
			t.Fatalf("unexpected: %v", err)
		}
	}
	if ok != 1 || answered != 1 {
		t.Fatalf("ok %d answered %d", ok, answered)
	}
	if _, err := e.cons.ConfirmPayment(ctx, f, id, 1, did); err == nil {
		t.Fatal("second response: allowed")
	}
}

// A receipt the client never declared is the freelancer's own statement of what arrived: it needs the
// same evidence as a declaration, only the freelancer can make it, and rights still need acceptance.
func TestPayment_ReceiptWithoutDeclaration_EvidenceRequired_Confirmed(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, f, _, id := e.acceptedMilestone()
	var ve *ValidationError
	if _, err := e.cons.RecordReceipt(ctx, f, id, 1, PaymentInput{Method: "bank_transfer", PaidOn: paidToday(e).PaidOn}); !errors.As(err, &ve) || ve.Fields["reference"] == "" {
		t.Fatalf("receipt without reference: %v", err)
	}
	if m := milestoneOf(mustGet(t, e, f, id), 1); m.Payment != paymentUnpaid || m.Rights != rightsWithFreelancer {
		t.Fatalf("a refused receipt changed the state: %s %s", m.Payment, m.Rights)
	}
	cv, err := e.cons.RecordReceipt(ctx, f, id, 1, paidToday(e))
	if err != nil {
		t.Fatal(err)
	}
	m := milestoneOf(cv, 1)
	r := m.Payments[0]
	if m.Payment != paymentConfirmed || m.Rights != rightsTransferred || r.DeclarationID != nil || r.Reference != "FT26328001" || r.AmountVND <= 0 {
		t.Fatalf("%+v", m)
	}
}

func TestPayment_ReceiptOnUnacceptedMilestone_RightsStayWithFreelancer(t *testing.T) {
	e := newDeliveryEnv(t)
	_, f, _, id := e.hiredWith(1, 0) // signed, nothing delivered
	cv, err := e.cons.RecordReceipt(context.Background(), f, id, 1, paidToday(e))
	if err != nil {
		t.Fatal(err)
	}
	if m := milestoneOf(cv, 1); m.Payment != paymentConfirmed || m.State != milestoneOpen || m.Rights != rightsWithFreelancer {
		t.Fatalf("paid before acceptance: %s %s %s", m.Payment, m.State, m.Rights)
	}
}

func TestPayment_ReceiptWhileDeclarationOpen_DeclarationOpen(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	e.declare(c, id)
	if _, err := e.cons.RecordReceipt(ctx, f, id, 1, paidToday(e)); !errors.Is(err, ErrDeclarationOpen) {
		t.Fatalf("receipt next to an unanswered declaration: %v", err)
	}
	if m := milestoneOf(mustGet(t, e, c, id), 1); m.Payment != paymentDeclared || m.Rights != rightsWithFreelancer {
		t.Fatalf("state after refusal: %s %s", m.Payment, m.Rights)
	}
}

// Only the freelancer, who gives the rights up, can make a milestone confirmed.
func TestPayment_ClientOrModeratorCannotReachConfirmed(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, _, _, id := e.acceptedMilestone()
	did := e.declare(c, id)
	for _, v := range []Viewer{c, modViewer()} {
		if _, err := e.cons.RecordReceipt(ctx, v, id, 1, paidToday(e)); !errors.Is(err, ErrForbidden) {
			t.Errorf("RecordReceipt by %v: %v", v.Roles, err)
		}
		if _, err := e.cons.ConfirmPayment(ctx, v, id, 1, did); !errors.Is(err, ErrForbidden) {
			t.Errorf("ConfirmPayment by %v: %v", v.Roles, err)
		}
	}
	if m := milestoneOf(mustGet(t, e, c, id), 1); m.Payment != paymentDeclared || m.Rights != rightsWithFreelancer {
		t.Fatalf("%s %s", m.Payment, m.Rights)
	}
}

func TestPayment_TerminatedContractAcceptedMilestone_Allowed(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.hiredWith(2, 0)
	d := milestoneOf(e.deliver(f, id, 1, e.file(f, id, 1, "a.pdf", ndaPDF)), 1).Deliveries[0]
	if _, err := e.cons.AcceptDelivery(ctx, c, id, d.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Terminate(ctx, c, id, "quality", "Bản giao milestone 2 không đạt yêu cầu."); err != nil {
		t.Fatalf("Terminate: %v", err)
	}
	did := e.declare(c, id)
	cv, err := e.cons.ConfirmPayment(ctx, f, id, 1, did)
	if err != nil || milestoneOf(cv, 1).Rights != rightsTransferred {
		t.Fatalf("after termination: %v", err)
	}
}

func TestPayment_AfterConfirmed_PaymentClosed(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	if _, err := e.cons.RecordReceipt(ctx, f, id, 1, paidToday(e)); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.DeclarePayment(ctx, c, id, 1, paidToday(e)); !errors.Is(err, ErrPaymentClosed) {
		t.Errorf("declare after confirmed: %v", err)
	}
	if _, err := e.cons.RecordReceipt(ctx, f, id, 1, paidToday(e)); !errors.Is(err, ErrPaymentClosed) {
		t.Errorf("receipt twice: %v", err)
	}
}

func TestPayment_DraftContract_PaymentClosed(t *testing.T) {
	e := newDeliveryEnv(t)
	c, _, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	if _, err := e.cons.DeclarePayment(context.Background(), c, cv.Contract.ID, 1, paidToday(e)); !errors.Is(err, ErrPaymentClosed) {
		t.Fatalf("draft: %v", err)
	}
}

func TestPayment_WrongRole_Forbidden_Stranger404(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	c, f, _, id := e.acceptedMilestone()
	did := e.declare(c, id)
	if _, err := e.cons.DeclarePayment(ctx, f, id, 1, paidToday(e)); !errors.Is(err, ErrForbidden) {
		t.Errorf("freelancer declares: %v", err)
	}
	if _, err := e.cons.ConfirmPayment(ctx, c, id, 1, did); !errors.Is(err, ErrForbidden) {
		t.Errorf("client confirms: %v", err)
	}
	if _, err := e.cons.ContestPayment(ctx, modViewer(), id, 1, did, "x"); !errors.Is(err, ErrForbidden) {
		t.Errorf("moderator contests: %v", err)
	}
	for _, call := range []func() error{
		func() error { _, err := e.cons.DeclarePayment(ctx, clientViewer(), id, 1, paidToday(e)); return err },
		func() error { _, err := e.cons.ConfirmPayment(ctx, clientViewer(), id, 1, did); return err },
		func() error { _, err := e.cons.ContestPayment(ctx, clientViewer(), id, 1, did, "x"); return err },
	} {
		if err := call(); !errors.Is(err, ErrNotFound) {
			t.Errorf("stranger: %v", err)
		}
	}
	if _, err := e.cons.ConfirmPayment(ctx, f, id, 1, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown declaration: %v", err)
	}
	if _, err := e.cons.DeclarePayment(ctx, c, id, 2, paidToday(e)); !errors.Is(err, ErrNotFound) {
		t.Errorf("milestone 2 of 1: %v", err)
	}
	var ve *ValidationError
	if _, err := e.cons.ContestPayment(ctx, f, id, 1, did, " "); !errors.As(err, &ve) || ve.Fields["reason"] == "" {
		t.Errorf("contest without reason: %v", err)
	}
}
