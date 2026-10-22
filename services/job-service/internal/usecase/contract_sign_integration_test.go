package usecase

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"

	"github.com/google/uuid"
)

// Signing, declining and cancelling contracts; the job hooks, the hired freelancer's read and the
// NDA lock (spec 2026-10-21-dot2 D2, D7–D10).

// ready is a sent contract on in's job with both legal identities filled in; f is its freelancer.
func (e *contractEnv) ready(in JobInput) (c, f Viewer, jobID uuid.UUID, cv *ContractView) {
	e.t.Helper()
	ctx := context.Background()
	c, f, jobID, p := e.applied(in)
	cv = e.create(c, jobID, p.ID)
	if _, err := e.cons.SetParty(ctx, c, cv.Contract.ID, clientParty); err != nil {
		e.t.Fatalf("SetParty client: %v", err)
	}
	if _, err := e.cons.Send(ctx, c, cv.Contract.ID); err != nil {
		e.t.Fatalf("Send: %v", err)
	}
	cv, err := e.cons.SetParty(ctx, f, cv.Contract.ID, freelancerParty)
	if err != nil {
		e.t.Fatalf("SetParty freelancer: %v", err)
	}
	return c, f, jobID, cv
}

func (e *contractEnv) sign(v Viewer, cv *ContractView) (*ContractView, error) {
	return e.cons.Sign(context.Background(), v, cv.Contract.ID, cv.Contract.Version, cv.ContractHash, "test-agent")
}

func TestContractSign_BothSameVersion_SignedJobHiredAndEvents(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	other, err := e.props.Submit(ctx, freelancerViewer(), jobID, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.sign(c, cv); err != nil {
		t.Fatal(err)
	}
	got, err := e.sign(f, cv)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Status != contractSigned || got.Contract.SignedAt == nil || len(got.Signatures) != 2 {
		t.Fatalf("after both sign = %+v, %d signatures", got.Contract, len(got.Signatures))
	}
	j := e.stored(jobID)
	if j.Status != statusClosed || j.CloseReason != "hired" || j.ClosedAt == nil {
		t.Fatalf("job = %s / %q", j.Status, j.CloseReason)
	}
	signed := e.outbox(jobID, TopicContractSigned)
	if len(signed) != 1 || !slices.Equal(uuidList(t, signed[0], "recipient_ids"), sortedStrings(c.AccountID, f.AccountID)) {
		t.Fatalf("contract_signed = %+v", signed)
	}
	wantKeys(t, signed[0], contractEventKeys...)
	closed := e.outbox(jobID, TopicJobClosed)
	if len(closed) != 1 || !slices.Equal(uuidList(t, closed[0], "applicant_ids"), sortedStrings(other.FreelancerID)) {
		t.Fatalf("job.closed = %+v, want only the other applicant", closed)
	}
	var log []string
	rows, _ := e.pool.Query(ctx, `SELECT from_status || '>' || to_status FROM job.contract_status_log WHERE contract_id = $1 ORDER BY at, id`, cv.Contract.ID)
	for rows.Next() {
		var s string
		_ = rows.Scan(&s)
		log = append(log, s)
	}
	rows.Close()
	if !slices.Contains(log, ">draft") || !slices.Contains(log, "draft>sent") || !slices.Contains(log, "sent>signed") {
		t.Fatalf("status log = %v", log)
	}
}

func TestContractSign_OneParty_PartySignedEventToOther(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	got, err := e.sign(f, cv)
	if err != nil || got.Contract.Status != contractSent || len(got.Signatures) != 1 {
		t.Fatalf("one signature: %+v, %v", got, err)
	}
	rows := e.outbox(jobID, TopicContractPartySigned)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("party_signed = %+v", rows)
	}
	if _, err := e.sign(f, cv); err != nil || len(e.outbox(jobID, TopicContractPartySigned)) != 1 {
		t.Fatalf("signing twice: %v, events %d", err, len(e.outbox(jobID, TopicContractPartySigned)))
	}
}

func TestContractSign_StaleVersionOrHash_ContractChanged(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, cv := e.ready(validInput(tagOf()))
	if _, err := e.cons.Sign(ctx, c, cv.Contract.ID, cv.Contract.Version-1, cv.ContractHash, "ua"); !errors.Is(err, ErrContractChanged) {
		t.Fatalf("old version: %v", err)
	}
	other := "00" + cv.ContractHash[2:]
	if _, err := e.cons.Sign(ctx, c, cv.Contract.ID, cv.Contract.Version, other, "ua"); !errors.Is(err, ErrContractChanged) {
		t.Fatalf("other hash: %v", err)
	}
	if _, err := e.cons.Sign(ctx, c, cv.Contract.ID, cv.Contract.Version, "zz", "ua"); !errors.Is(err, ErrValidation) {
		t.Fatalf("malformed hash: %v", err)
	}
}

func TestContractSign_MissingPartyInfo_PartyInfoRequired(t *testing.T) {
	e := newContractEnv(t)
	c, _, _, cv := e.sent() // the freelancer has not filled in theirs
	if _, err := e.sign(c, cv); !errors.Is(err, ErrPartyInfoRequired) {
		t.Fatalf("sign without the freelancer's identity: %v", err)
	}
}

func TestContractSign_NDAJobFreelancerWithoutCurrentNDA_NDARequired(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.ready(templateInput("general-v2"))
	// the client edits the terms (back to draft), publishes NDA v2 and sends again: the freelancer
	// signed only v1
	in := termsOfView(cv)
	in.Field = "Ứng dụng di động"
	if _, err := e.cons.Update(context.Background(), c, cv.Contract.ID, in); err != nil {
		t.Fatal(err)
	}
	e.newVersion(c, jobID, edited("v2"))
	cv, err := e.cons.Send(context.Background(), c, cv.Contract.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.sign(f, cv); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("freelancer without the current NDA: %v", err)
	}
	e.sign0(jobID, f.AccountID)
	if _, err := e.sign(f, cv); err != nil {
		t.Fatalf("after signing NDA v2: %v", err)
	}
}

// sign0 makes account accept the job's current NDA.
func (e *contractEnv) sign0(jobID, account uuid.UUID) { e.env.sign(jobID, account, e.stored(jobID).NDAHash) }

func TestContractSign_Draft_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	if _, err := e.sign(c, cv); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("sign a draft: %v", err)
	}
}

func TestContractSign_SignaturesOnDifferentVersions_StaysSent(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.ready(validInput(tagOf()))
	if _, err := e.sign(c, cv); err != nil {
		t.Fatal(err)
	}
	moved := freelancerParty
	moved.Address = "3 Nguyễn Huệ, Đà Nẵng"
	cv2, err := e.cons.SetParty(ctx, f, cv.Contract.ID, moved)
	if err != nil {
		t.Fatal(err)
	}
	got, err := e.sign(f, cv2)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Status != contractSent || len(got.Signatures) != 1 || got.Signatures[0].Role != partyFreelancer {
		t.Fatalf("signatures on two versions: %+v %+v", got.Contract, got.Signatures)
	}
	if _, err := e.sign(c, cv); !errors.Is(err, ErrContractChanged) {
		t.Fatalf("client re-signs the old version: %v", err)
	}
	if got, err = e.sign(c, cv2); err != nil || got.Contract.Status != contractSigned {
		t.Fatalf("client signs the new version: %+v, %v", got, err)
	}
}

func TestContractSign_BothPartiesConcurrently_SignedOnce(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i, v := range []Viewer{c, f} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = e.sign(v, cv)
		}()
	}
	wg.Wait()
	if errs[0] != nil || errs[1] != nil {
		t.Fatalf("concurrent signs: %v", errs)
	}
	if n := len(e.outbox(jobID, TopicContractSigned)); n != 1 {
		t.Fatalf("contract_signed events = %d, want 1", n)
	}
	if e.stored(jobID).CloseReason != "hired" {
		t.Fatal("job not closed as hired")
	}
}

func TestContractDecline_Sent_DeclinedEventToClient_ThenNewContractAllowed(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.sent()
	if _, err := e.cons.Decline(ctx, c, cv.Contract.ID, "đổi ý"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client declines: %v", err)
	}
	if _, err := e.cons.Decline(ctx, f, cv.Contract.ID, " "); !errors.Is(err, ErrValidation) {
		t.Fatalf("empty reason: %v", err)
	}
	got, err := e.cons.Decline(ctx, f, cv.Contract.ID, "Lịch không kịp")
	if err != nil || got.Contract.Status != contractDeclined || got.Contract.DeclineReason != "Lịch không kịp" || got.Contract.ClosedAt == nil {
		t.Fatalf("decline: %+v, %v", got, err)
	}
	rows := e.outbox(jobID, TopicContractDeclined)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("declined events = %+v", rows)
	}
	other, err := e.props.Submit(ctx, freelancerViewer(), jobID, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Create(ctx, c, jobID, other.ID); err != nil {
		t.Fatalf("new contract after a decline: %v", err)
	}
}

func TestContractCancel_ClientBeforeSign_CancelledEventOnlyIfSeen(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(validInput(tagOf()))
	draft := e.create(c, jobID, p.ID)
	if got, err := e.cons.Cancel(ctx, c, draft.Contract.ID, "nhầm người"); err != nil || got.Contract.Status != contractCancelled {
		t.Fatalf("cancel a draft: %+v, %v", got, err)
	}
	if n := len(e.outbox(jobID, TopicContractCancelled)); n != 0 {
		t.Fatalf("a never-sent contract announced its cancellation (%d)", n)
	}
	c2, f2, job2, cv := e.sent()
	if _, err := e.cons.Cancel(ctx, c2, cv.Contract.ID, "đổi kế hoạch"); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job2, TopicContractCancelled)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(f2.AccountID)) {
		t.Fatalf("cancelled events = %+v", rows)
	}
	if _, err := e.cons.Cancel(ctx, c2, cv.Contract.ID, "again"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("cancel twice: %v", err)
	}
}

func TestContractCancel_FreelancerBeforeSign_Forbidden(t *testing.T) {
	e := newContractEnv(t)
	_, f, _, cv := e.sent()
	if _, err := e.cons.Cancel(context.Background(), f, cv.Contract.ID, "x"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer cancels before signing: %v", err)
	}
}

func TestContractCancel_EitherAfterSign_Cancelled(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	if _, err := e.sign(c, cv); err != nil {
		t.Fatal(err)
	}
	if _, err := e.sign(f, cv); err != nil {
		t.Fatal(err)
	}
	got, err := e.cons.Cancel(ctx, f, cv.Contract.ID, "Bên A không gửi tài liệu")
	if err != nil || got.Contract.Status != contractCancelled {
		t.Fatalf("freelancer cancels a signed contract: %+v, %v", got, err)
	}
	rows := e.outbox(jobID, TopicContractCancelled)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("cancelled events = %+v", rows)
	}
}

func TestJobClose_LiveContract_CancelledAndAnnounced(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.ready(validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, jobID, "tạm dừng dự án"); err != nil {
		t.Fatal(err)
	}
	got, err := e.cons.Get(ctx, &c, cv.Contract.ID)
	if err != nil || got.Contract.Status != contractCancelled || got.Contract.CancelReason != "job_closed" {
		t.Fatalf("contract after the job closed: %+v, %v", got, err)
	}
	rows := e.outbox(jobID, TopicContractCancelled)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(f.AccountID)) {
		t.Fatalf("cancelled events = %+v", rows)
	}
	if _, err := e.sign(f, cv); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("sign after the job closed: %v", err)
	}
}

func TestJobDelete_DraftContract_Cancelled_NoEvent(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	if err := e.jobs.Delete(ctx, c, jobID); err != nil {
		t.Fatal(err)
	}
	got, err := e.cons.Get(ctx, &c, cv.Contract.ID)
	if err != nil || got.Contract.Status != contractCancelled {
		t.Fatalf("contract after delete: %+v, %v", got, err)
	}
	if n := len(e.outbox(jobID, TopicContractCancelled)); n != 0 {
		t.Fatalf("draft cancellation announced (%d)", n)
	}
}

func (e *contractEnv) hired(in JobInput) (c, f Viewer, jobID uuid.UUID, cv *ContractView) {
	e.t.Helper()
	c, f, jobID, cv = e.ready(in)
	if _, err := e.sign(c, cv); err != nil {
		e.t.Fatal(err)
	}
	cv, err := e.sign(f, cv)
	if err != nil {
		e.t.Fatal(err)
	}
	return c, f, jobID, cv
}

func TestReadAccess_HiredFreelancerClosedJob_Full(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, jobID, _ := e.hired(validInput(tagOf()))
	got, err := e.jobs.Get(ctx, &f, jobID)
	if err != nil || got.Access != viewFull || got.Job.Description == "" {
		t.Fatalf("hired freelancer reads the closed job: %+v, %v", got, err)
	}
	stranger := freelancerViewer()
	if _, err := e.jobs.Get(ctx, &stranger, jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger on the closed job: %v", err)
	}
}

func TestReadAccess_DeclinedFreelancerClosedJob_None(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.sent()
	if _, err := e.cons.Decline(ctx, f, cv.Contract.ID, "không kịp"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Close(ctx, c, jobID, "xong"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Get(ctx, &f, jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("declined freelancer on the closed job: %v", err)
	}
}

func TestJob_Get_HiredFreelancerNDAJob_Logged(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, jobID, _ := e.hired(templateInput("general-v2"))
	if _, err := e.jobs.Get(ctx, &f, jobID); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := e.pool.QueryRow(ctx, `SELECT count(*) FROM job.access_log WHERE job_id = $1 AND account_id = $2 AND action = 'view_details'`,
		jobID, f.AccountID).Scan(&n); err != nil || n < 1 {
		t.Fatalf("hired read of an nda job not logged: %d, %v", n, err)
	}
}

func TestCreateNDAVersion_ContractSent_LockedByContract(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(templateInput("general-v2"))
	cv := e.create(c, jobID, p.ID)
	if _, err := e.jobs.PreviewNDAVersion(ctx, c, jobID, edited("nháp")); err != nil {
		t.Fatalf("preview while the contract is a draft: %v", err)
	}
	if _, err := e.cons.Send(ctx, c, cv.Contract.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.PreviewNDAVersion(ctx, c, jobID, edited("đã gửi")); !errors.Is(err, ErrNDALockedByContract) {
		t.Fatalf("preview while sent: %v", err)
	}
	if _, err := e.jobs.CreateNDAVersion(ctx, c, jobID, edited("đã gửi"), 1, cv.ContractHash, true, "ua"); !errors.Is(err, ErrNDALockedByContract) {
		t.Fatalf("create while sent: %v", err)
	}
}

func TestCreateNDAVersion_ContractDraft_Allowed(t *testing.T) {
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(templateInput("general-v2"))
	e.create(c, jobID, p.ID)
	if v := e.newVersion(c, jobID, edited("nháp")); v.Version != 2 {
		t.Fatalf("new NDA version = %d", v.Version)
	}
}


// Final review: a freelancer withdrawing the proposal of a sent contract must not leave it stuck in sent
// (unsignable, and blocking every other hire on the job): it is cancelled and the client told.
func TestProposalWithdraw_SentContract_CancelledAndClientTold(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.sent()
	if _, err := e.props.Withdraw(ctx, f, cv.Contract.ProposalID); err != nil {
		t.Fatal(err)
	}
	got, err := e.cons.Get(ctx, &c, cv.Contract.ID)
	if err != nil || got.Contract.Status != contractCancelled || got.Contract.CancelReason != "proposal_withdrawn" {
		t.Fatalf("contract after the withdrawal: %+v, %v", got, err)
	}
	rows := e.outbox(jobID, TopicContractCancelled)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("cancelled events = %+v", rows)
	}
}

// Another applicant withdrawing leaves the job's contract alone.
func TestProposalWithdraw_OtherProposal_ContractUntouched(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, cv := e.sent()
	f2 := freelancerViewer()
	p2, err := e.props.Submit(ctx, f2, jobID, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.props.Withdraw(ctx, f2, p2.ID); err != nil {
		t.Fatal(err)
	}
	if got, err := e.cons.Get(ctx, &c, cv.Contract.ID); err != nil || got.Contract.Status != contractSent {
		t.Fatalf("contract after another withdrawal: %+v, %v", got, err)
	}
}
