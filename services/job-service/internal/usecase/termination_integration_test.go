package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// Terminating a signed contract (plan 2026-10-22-dot3-phan-b, Q1-Q8).

const terminationText = "Tôi bị ốm dài ngày, không thể tiếp tục công việc."

// terminate has v terminate the contract with code and the standard text, failing the test on error.
func (e *contractEnv) terminate(v Viewer, id uuid.UUID, code string) *ContractView {
	e.t.Helper()
	cv, err := e.cons.Terminate(context.Background(), v, id, code, terminationText)
	if err != nil {
		e.t.Fatalf("Terminate: %v", err)
	}
	return cv
}

// statusLog lists a contract's status changes as "from>to:reason".
func (e *contractEnv) statusLog(id uuid.UUID) []string {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT from_status || '>' || to_status || ':' || reason
		FROM job.contract_status_log WHERE contract_id = $1 ORDER BY at, id`, id)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, s)
	}
	return out
}

func (e *contractEnv) noteCount(id uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.contract_termination_notes WHERE contract_id = $1`, id).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestContractTerminate_Freelancer_TerminatedProposalWithdrawnClientTold(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	got := e.terminate(f, cv.Contract.ID, "personal")
	k := got.Contract
	if k.Status != contractTerminated || k.TerminatedBy != partyFreelancer || k.TerminationReason != "personal" || k.ClosedAt == nil {
		t.Fatalf("terminated contract = %+v", k)
	}
	if tv := got.Termination; tv == nil || tv.ByRole != partyFreelancer || tv.ReasonCode != "personal" || tv.Explanation != terminationText || tv.Response != nil {
		t.Fatalf("termination view = %+v", got.Termination)
	}
	if log := e.statusLog(k.ID); log[len(log)-1] != "signed>terminated:personal" {
		t.Fatalf("status log = %v", log)
	}
	var status string
	var withdrawn bool
	if err := e.pool.QueryRow(ctx, `SELECT status, withdrawn_at IS NOT NULL FROM job.proposals WHERE id = $1`, k.ProposalID).
		Scan(&status, &withdrawn); err != nil || status != proposalWithdrawn || !withdrawn {
		t.Fatalf("the freelancer's proposal after termination: %s %v, %v", status, withdrawn, err)
	}
	if n := len(e.outbox(jobID, TopicProposalWithdrawn)); n != 0 {
		t.Fatalf("termination announced a withdrawal too (%d)", n)
	}
	rows := e.outbox(jobID, TopicContractTerminated)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("terminated events = %+v", rows)
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], contractEventKeys...)
	if strings.Contains(rows[0].Raw, "personal") || strings.Contains(rows[0].Raw, "ốm") {
		t.Fatalf("the event carries the reason: %s", rows[0].Raw)
	}
	j := e.stored(jobID)
	if j.Status != statusClosed || j.CloseReason != closeReasonHired {
		t.Fatalf("job after termination: %s / %s, want closed / hired", j.Status, j.CloseReason)
	}
}

func TestContractTerminate_Client_FreelancerToldWithClientReason(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	got := e.terminate(c, cv.Contract.ID, "late")
	if got.Contract.TerminatedBy != partyClient || got.Termination.ReasonCode != "late" {
		t.Fatalf("client termination = %+v %+v", got.Contract, got.Termination)
	}
	rows := e.outbox(jobID, TopicContractTerminated)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(f.AccountID)) {
		t.Fatalf("terminated events = %+v", rows)
	}
}

func TestContractTerminate_Twice_OneNoteOneEvent(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	id := cv.Contract.ID
	e.terminate(f, id, "personal")
	for _, v := range []Viewer{f, c} {
		got, err := e.cons.Terminate(ctx, v, id, "other", "lần hai")
		if err != nil || got.Contract.TerminatedBy != partyFreelancer || got.Termination.ReasonCode != "personal" {
			t.Fatalf("second termination by %v: %+v, %v", v.AccountID, got, err)
		}
	}
	if n := e.noteCount(id); n != 1 {
		t.Fatalf("%d notes after three calls, want 1", n)
	}
	if n := len(e.outbox(jobID, TopicContractTerminated)); n != 1 {
		t.Fatalf("%d terminated events, want 1", n)
	}
}

func TestContractTerminate_NotSigned_InvalidState_ModeratorForbidden_StrangerNotFound(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, cv := e.sent()
	if _, err := e.cons.Terminate(ctx, c, cv.Contract.ID, "personal", terminationText); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("terminate a sent contract: %v, want ErrInvalidState", err)
	}
	_, _, _, hired := e.hired(validInput(tagOf()))
	mod, stranger := modViewer(), freelancerViewer()
	if _, err := e.cons.Terminate(ctx, mod, hired.Contract.ID, "personal", terminationText); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator: %v, want ErrForbidden", err)
	}
	if _, err := e.cons.Terminate(ctx, stranger, hired.Contract.ID, "personal", terminationText); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v, want ErrNotFound", err)
	}
}

func TestContractTerminate_BadReason_ValidationAndNothingWritten(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	var ve *ValidationError
	if _, err := e.cons.Terminate(ctx, f, cv.Contract.ID, "late", terminationText); !errors.As(err, &ve) || ve.Fields["reason_code"] == "" {
		t.Fatalf("freelancer with the client's reason late: %v", err)
	}
	if _, err := e.cons.Terminate(ctx, f, cv.Contract.ID, "personal", " "); !errors.As(err, &ve) || ve.Fields["explanation"] == "" {
		t.Fatalf("blank explanation: %v", err)
	}
	if e.noteCount(cv.Contract.ID) != 0 || len(e.outbox(jobID, TopicContractTerminated)) != 0 {
		t.Fatal("a refused termination wrote something")
	}
}

func TestContractCancel_Signed_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.hired(validInput(tagOf()))
	for _, v := range []Viewer{c, f} {
		if _, err := e.cons.Cancel(ctx, v, cv.Contract.ID, "Bên A không gửi tài liệu"); !errors.Is(err, ErrInvalidState) {
			t.Fatalf("cancel a signed contract: %v, want ErrInvalidState (it is terminated now)", err)
		}
	}
}

func TestTerminationResponse_OtherPartyOnce_TerminatorToldAndRefused(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	id := cv.Contract.ID
	if _, err := e.cons.RespondToTermination(ctx, f, id, "chưa chấm dứt"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("respond before a termination: %v, want ErrInvalidState", err)
	}
	e.terminate(c, id, "quality")
	if _, err := e.cons.RespondToTermination(ctx, c, id, "tôi tự trả lời"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("the terminating party replies: %v, want ErrForbidden", err)
	}
	var ve *ValidationError
	if _, err := e.cons.RespondToTermination(ctx, f, id, strings.Repeat("a", 501)); !errors.As(err, &ve) || ve.Fields["text"] == "" {
		t.Fatalf("501 characters: %v", err)
	}
	got, err := e.cons.RespondToTermination(ctx, f, id, "Sản phẩm đã đạt tiêu chí ở milestone 1.")
	if err != nil || got.Termination.Response == nil || got.Termination.Response.Role != partyFreelancer ||
		got.Termination.Response.Text != "Sản phẩm đã đạt tiêu chí ở milestone 1." {
		t.Fatalf("reply: %+v, %v", got, err)
	}
	if _, err := e.cons.RespondToTermination(ctx, f, id, "lần hai"); !errors.Is(err, ErrAlreadyResponded) {
		t.Fatalf("second reply: %v, want ErrAlreadyResponded", err)
	}
	rows := e.outbox(jobID, TopicContractTerminationResponse)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID)) {
		t.Fatalf("response events = %+v", rows)
	}
	wantKeys(t, rows[0], contractEventKeys...)
	if strings.Contains(rows[0].Raw, "milestone 1") {
		t.Fatalf("the event carries the reply: %s", rows[0].Raw)
	}
}

func TestContractGet_TerminationVisibleToBothAndModerator(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.hired(validInput(tagOf()))
	e.terminate(f, cv.Contract.ID, "unreachable")
	mod := modViewer()
	for _, v := range []Viewer{c, f, mod} {
		got, err := e.cons.Get(ctx, &v, cv.Contract.ID)
		if err != nil || got.Termination == nil || got.Termination.ReasonCode != "unreachable" || got.Termination.Explanation != terminationText {
			t.Fatalf("Get by %v: %+v, %v", v.Roles, got, err)
		}
	}
	if _, err := e.cons.RespondToTermination(ctx, mod, cv.Contract.ID, "x"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator reply: %v, want ErrForbidden", err)
	}
}

func TestProposalSubmit_FormerContractor_TerminatedOnJob(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, jobID, cv := e.hired(validInput(tagOf()))
	e.terminate(f, cv.Contract.ID, "personal")
	if _, err := e.props.Submit(ctx, f, jobID, goodProposal()); !errors.Is(err, ErrTerminatedOnJob) {
		t.Fatalf("former contractor applies again: %v, want ErrTerminatedOnJob", err)
	}
}

// Review fix: the other party's open board hears that it is locked now (job.board_changed, ids only).
func TestContractTerminate_BoardSignalToBoth(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, cv := e.hired(validInput(tagOf()))
	e.terminate(c, cv.Contract.ID, "quality")
	rows := e.outbox(jobID, TopicBoardChanged)
	if len(rows) != 1 || !slices.Equal(uuidList(t, rows[0], "recipient_ids"), sortedStrings(c.AccountID, f.AccountID)) {
		t.Fatalf("board_changed after termination = %+v", rows)
	}
}

// A freelancer's own list tells a proposal that ended with a terminated contract from one they withdrew
// themselves: both are withdrawn, only the first is ended_by_termination (ADR-019, owner decision 2, A).
func TestProposalListMine_TerminatedContract_EndedByTermination(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, live, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	mine := func(v Viewer) ProposalWithJob {
		t.Helper()
		rows, err := e.props.ListMine(ctx, v)
		if err != nil || len(rows) != 1 || rows[0].Proposal.JobID != jobID {
			t.Fatalf("ListMine = %+v, %v", rows, err)
		}
		return rows[0]
	}
	if x := mine(f); x.Proposal.Status != "withdrawn" || !x.EndedByTermination {
		t.Fatalf("former contractor's proposal = %+v ended_by_termination=%v", x.Proposal, x.EndedByTermination)
	}
	if x := mine(live); x.EndedByTermination {
		t.Fatal("a live applicant's proposal is ended_by_termination")
	}
	if _, err := e.props.Withdraw(ctx, live, mine(live).Proposal.ID); err != nil {
		t.Fatal(err)
	}
	if x := mine(live); x.Proposal.Status != "withdrawn" || x.EndedByTermination {
		t.Fatalf("a proposal withdrawn by its freelancer = %+v ended_by_termination=%v", x.Proposal, x.EndedByTermination)
	}
}
