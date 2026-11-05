package usecase

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

// O11 = A (docs/escrow/01_DESIGN.md §4.8): two admins per resolution.

func newAdmin() Viewer { return Viewer{AccountID: uuid.New(), Admin: true} }

// stuckForResolution is a NEEDS_ADMIN command (a reject, so the sandbox never
// executed it) and a PayoutUsecase on the executor's fake clock with a Lookup provider.
func (e *env) stuckForResolution() (*entity.Order, *PayoutUsecase, *ExecutorUsecase, *execClock, uuid.UUID, uuid.UUID) {
	e.t.Helper()
	o, p, x, clk, pid := e.stuck()
	p.now = clk.now
	p.SetProvider(provider.NewEscrowSandbox(e.store), time.Second)
	return o, p, x, clk, pid, e.only(pid).ID
}

func (e *env) resolutionStatus(id uuid.UUID) string {
	e.t.Helper()
	var s string
	if err := e.pool.QueryRow(context.Background(), `SELECT status FROM escrow.provider_resolutions WHERE id = $1`, id).Scan(&s); err != nil {
		e.t.Fatal(err)
	}
	return s
}

const goodReason = "chuyển tay qua ngân hàng sau khi provider từ chối"

func TestResolution_ProposeBadInput_Refused(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, p, _, _, _, id := e.stuckForResolution()
	for name, in := range map[string]ProposeInput{
		"outcome":            {Outcome: "paid", Reason: goodReason, TransferRef: "FT1"},
		"short reason":       {Outcome: OutcomeFailed, Reason: "  ngắn  "},
		"paid without ref":   {Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "  "},
		"ref over 128 runes": {Outcome: OutcomeFailed, Reason: goodReason, TransferRef: strings.Repeat("x", 129)},
	} {
		if _, err := p.ProposeResolution(ctx, admin, id, in); !errors.Is(err, ErrValidation) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	ok := ProposeInput{Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "FT1"}
	if _, err := p.ProposeResolution(ctx, Viewer{AccountID: uuid.New()}, id, ok); !errors.Is(err, ErrForbidden) {
		t.Fatalf("not admin: %v", err)
	}
	if _, err := p.ProposeResolution(ctx, admin, uuid.New(), ok); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown command: %v", err)
	}
	// a command that is not stuck
	x2, _ := e.executor(nil, nil)
	o2, _, _ := e.payable()
	e.run(x2)
	if _, err := p.ProposeResolution(ctx, admin, e.only(e.payoutID(o2.ID, "main")).ID, ok); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("succeeded command: %v", err)
	}
}

// "paid": X proposes with the bank reference, nothing moves; X cannot approve;
// Y approves → paid as Y's transfer; both steps on the chain (hashes only).
func TestResolution_SucceededTwoAdmins_PaidByApproverOnChain(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p, _, _, pid, id := e.stuckForResolution()
	x, y := newAdmin(), newAdmin()
	in := ProposeInput{Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "FT2611050002"}
	r, err := p.ProposeResolution(ctx, x, id, in)
	if err != nil {
		t.Fatal(err)
	}
	if e.payoutStatus(pid) != "SCHEDULED" || e.only(pid).Status != entity.CmdNeedsAdmin {
		t.Fatal("a proposal moved money")
	}
	if _, err := p.ProposeResolution(ctx, y, id, in); !errors.Is(err, ErrProposalPending) {
		t.Fatalf("second proposal: %v", err)
	}
	if _, err := p.ApproveResolution(ctx, x, id); !errors.Is(err, ErrSameActor) {
		t.Fatalf("proposer approves: %v", err)
	}
	got, err := p.ApproveResolution(ctx, y, id)
	if err != nil || got.Status != entity.ResApproved || *got.ApprovedBy != y.AccountID {
		t.Fatalf("approve: %+v %v", got, err)
	}
	var by *uuid.UUID
	var ref string
	if err := e.pool.QueryRow(ctx, `SELECT executed_by, executed_ref FROM escrow.payouts WHERE id = $1`, pid).Scan(&by, &ref); err != nil {
		t.Fatal(err)
	}
	if e.payoutStatus(pid) != "PAID" || *by != y.AccountID || ref != in.TransferRef || e.only(pid).Status != entity.CmdSucceeded {
		t.Fatalf("payout by=%v ref=%q", by, ref)
	}
	evs, _ := e.store.Events(ctx, o.ID)
	proposed, approved := evs[len(evs)-2], evs[len(evs)-1]
	wantProposed := noteHash(struct {
		ResolutionID      string `json:"resolution_id"`
		CommandID         string `json:"command_id"`
		Step              string `json:"step"`
		Outcome           string `json:"outcome"`
		ReasonSHA256      string `json:"reason_sha256"`
		TransferRefSHA256 string `json:"transfer_ref_sha256"`
		ProposedBy        string `json:"proposed_by"`
	}{r.ID.String(), id.String(), "proposed", OutcomeSucceeded, sha(goodReason), sha(in.TransferRef), x.AccountID.String()})
	if proposed.Actor != entity.ActorAdmin || !bytes.Equal(proposed.EvidenceHash, wantProposed) || approved.Actor != entity.ActorAdmin {
		t.Fatalf("chain notes: %+v / %+v", proposed, approved)
	}
	if latest, err := p.LatestResolution(ctx, y, id); err != nil || latest.Reason != goodReason || latest.TransferRef != in.TransferRef {
		t.Fatalf("admin detail: %+v %v", latest, err)
	}
	e.assertInvariants(o.ID)
}

// "not paid" is approved only after a Lookup made after the proposal, at most
// 10 minutes old, answering "not found"; then the retry command carries both
// admins, who may not resolve it again.
func TestResolution_FailedNeedsFreshNotFoundLookup_RetryExcludesBothAdmins(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p, x, clk, pid, id := e.stuckForResolution()
	a, b := newAdmin(), newAdmin()
	if _, err := p.LookupForResolution(ctx, b, id); !errors.Is(err, ErrNoProposal) {
		t.Fatalf("lookup before a proposal: %v", err)
	}
	if _, err := p.ProposeResolution(ctx, a, id, ProposeInput{Outcome: OutcomeFailed, Reason: "ngân hàng xác nhận chưa chuyển"}); err != nil {
		t.Fatal(err)
	}
	if _, err := p.ApproveResolution(ctx, b, id); !errors.Is(err, ErrLookupRequired) {
		t.Fatalf("approve without lookup: %v", err)
	}
	clk.add(time.Second)
	r, err := p.LookupForResolution(ctx, b, id)
	if err != nil || r.LookupFound == nil || *r.LookupFound || r.LookupStatus != "not_found" {
		t.Fatalf("lookup: %+v %v", r, err)
	}
	clk.add(LookupFreshFor + time.Second)
	if _, err := p.ApproveResolution(ctx, b, id); !errors.Is(err, ErrLookupRequired) {
		t.Fatalf("approve with a stale lookup: %v", err)
	}
	if _, err := p.LookupForResolution(ctx, b, id); err != nil {
		t.Fatal(err)
	}
	if _, err := p.ApproveResolution(ctx, b, id); err != nil {
		t.Fatal(err)
	}
	if c := e.only(pid); c.Status != entity.CmdFailed || e.payoutStatus(pid) != "SCHEDULED" {
		t.Fatalf("after failed: %+v", c)
	}

	e.setFault(provider.OpPayout, provider.FaultReject4xx, 1)
	clk.add(time.Second)
	e.run(x)
	cs := e.commands(pid)
	retry := cs[len(cs)-1]
	if len(cs) != 2 || retry.Status != entity.CmdNeedsAdmin || !slices.Contains(retry.CausedBy, a.AccountID.String()) ||
		!slices.Contains(retry.CausedBy, b.AccountID.String()) {
		t.Fatalf("retry command: %+v", cs)
	}
	in := ProposeInput{Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "FT2611050003"}
	for _, v := range []Viewer{a, b} {
		if _, err := p.ProposeResolution(ctx, v, retry.ID, in); !errors.Is(err, ErrSameActor) {
			t.Fatalf("an admin who caused the retry proposes: %v", err)
		}
	}
	c, d := newAdmin(), newAdmin()
	if _, err := p.ProposeResolution(ctx, c, retry.ID, in); err != nil {
		t.Fatal(err)
	}
	if _, err := p.ApproveResolution(ctx, a, retry.ID); !errors.Is(err, ErrSameActor) {
		t.Fatalf("an admin who caused the retry approves: %v", err)
	}
	if _, err := p.ApproveResolution(ctx, d, retry.ID); err != nil || e.payoutStatus(pid) != "PAID" {
		t.Fatalf("approve retry: %v", err)
	}
	e.assertInvariants(o.ID)
}

// The provider did execute it after all: Lookup finds it, "not paid" is refused.
func TestResolution_FailedWhenProviderFoundIt_Refused(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, p, _, clk, _, id := e.stuckForResolution()
	cmd, err := e.store.Command(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.store.RecordExecution(ctx, toCommand(cmd), "SBX-late"+uuid.NewString()[:6]); err != nil {
		t.Fatal(err)
	}
	if _, err := p.ProposeResolution(ctx, newAdmin(), id, ProposeInput{Outcome: OutcomeFailed, Reason: "nghĩ là chưa chuyển"}); err != nil {
		t.Fatal(err)
	}
	approver := newAdmin()
	clk.add(time.Second)
	r, err := p.LookupForResolution(ctx, approver, id)
	if err != nil || r.LookupFound == nil || !*r.LookupFound || r.LookupStatus != string(provider.StatusSucceeded) {
		t.Fatalf("lookup: %+v %v", r, err)
	}
	if _, err := p.ApproveResolution(ctx, approver, id); !errors.Is(err, ErrLookupRequired) {
		t.Fatalf("approve not-paid while the provider has it: %v", err)
	}
}

// A proposal not approved within 24 h lapses; a new one can then be made.
func TestResolution_NotApprovedIn24h_Expires(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, p, _, clk, pid, id := e.stuckForResolution()
	in := ProposeInput{Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "FT-EXP-1"}
	r, err := p.ProposeResolution(ctx, newAdmin(), id, in)
	if err != nil {
		t.Fatal(err)
	}
	clk.add(ResolutionTTL + time.Second)
	if _, err := p.ApproveResolution(ctx, newAdmin(), id); !errors.Is(err, ErrProposalExpired) {
		t.Fatalf("late approval: %v", err)
	}
	if s := e.resolutionStatus(r.ID); s != entity.ResExpired || e.payoutStatus(pid) != "SCHEDULED" {
		t.Fatalf("after lapse: %s %s", s, e.payoutStatus(pid))
	}
	if _, err := p.ProposeResolution(ctx, newAdmin(), id, in); err != nil {
		t.Fatalf("new proposal after lapse: %v", err)
	}
}

func TestResolution_LookupWithoutProvider_Refused(t *testing.T) {
	e := newEnv(t)
	_, _, _, _, _, id := e.stuckForResolution()
	manual := NewPayoutUsecase(e.store, make([]byte, 32))
	if _, err := manual.LookupForResolution(context.Background(), admin, id); !errors.Is(err, ErrNoProvider) {
		t.Fatalf("manual mode lookup: %v", err)
	}
}

// The DB refuses what the code refuses: a causing admin as proposer, an edited
// proposal, a deleted one; the admin audit view shows reason and reference.
func TestResolution_DBGuardsAndAuditView(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, p, _, _, _, id := e.stuckForResolution()
	r, err := p.ProposeResolution(ctx, newAdmin(), id, ProposeInput{Outcome: OutcomeSucceeded, Reason: goodReason, TransferRef: "FT-DB-1"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.provider_resolutions SET reason = 'sửa lý do sau khi đề xuất' WHERE id = $1`, r.ID); err == nil {
		t.Fatal("proposal edited")
	}
	if _, err := e.pool.Exec(ctx, `DELETE FROM escrow.provider_resolutions WHERE id = $1`, r.ID); err == nil {
		t.Fatal("proposal deleted")
	}
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.provider_resolutions SET approved_by = proposed_by, approved_at = now(), status = 'APPROVED'
		WHERE id = $1`, r.ID); err == nil {
		t.Fatal("self-approval accepted by the DB")
	}
	causer := uuid.New()
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.provider_commands SET caused_by = ARRAY[$2::uuid] WHERE command_id = $1`, id, causer); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.provider_resolutions SET status = 'EXPIRED' WHERE id = $1`, r.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `INSERT INTO escrow.provider_resolutions (id, command_id, outcome, reason, transfer_ref, proposed_by,
		proposed_at, expires_at, status) VALUES (gen_random_uuid(), $1, 'succeeded', $2, 'FT-DB-2', $3, now(), now() + interval '1 day', 'PROPOSED')`,
		id, goodReason, causer); err == nil {
		t.Fatal("proposal by the admin who caused the command accepted by the DB")
	}
	var reason, ref string
	if err := e.pool.QueryRow(ctx, `SELECT reason, transfer_ref FROM admin_read.provider_resolutions WHERE id = $1`, r.ID).Scan(&reason, &ref); err != nil ||
		reason != goodReason || ref != "FT-DB-1" {
		t.Fatalf("audit view: %q %q %v", reason, ref, err)
	}
}
