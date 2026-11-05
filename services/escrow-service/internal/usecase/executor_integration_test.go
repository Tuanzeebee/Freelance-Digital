package usecase

import (
	"bytes"
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
)

// Verified-escrow P4 (docs/escrow/01_DESIGN.md §4.4–4.8): the payout executor
// over the sandbox provider and the real DB. The executor sees every
// scheduled payout of the shared test DB and sandbox faults are global, so
// each test first drains the queue with no fault, then works on its own order.

type execClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *execClock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *execClock) add(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

func (e *env) setFault(kind provider.OpKind, mode string, n int) {
	e.t.Helper()
	if err := e.store.SetFault(context.Background(), kind, provider.Fault{Mode: mode}, n); err != nil {
		e.t.Fatal(err)
	}
}

// executor builds a sandbox executor on a fake clock, drains every payout
// already due in the shared DB, and clears faults afterwards.
func (e *env) executor(p provider.EscrowProvider, mod func(*ExecutorSettings)) (*ExecutorUsecase, *execClock) {
	e.t.Helper()
	e.setFault(provider.OpPayout, provider.FaultOK, 0)
	e.t.Cleanup(func() {
		_ = e.store.SetFault(context.Background(), provider.OpPayout, provider.Fault{Mode: provider.FaultOK}, 0)
	})
	clk := &execClock{t: time.Now().UTC()}
	cfg := ExecutorSettings{Provider: "sandbox", CallTimeout: 150 * time.Millisecond, Lease: 2 * time.Second, MaxSends: 5, MaxLookups: 10}
	drain := NewExecutorUsecase(e.store, provider.NewEscrowSandbox(e.store), cfg)
	drain.now = clk.now
	for i := 0; i < 20; i++ {
		if n, err := drain.Run(context.Background()); err != nil {
			e.t.Fatal(err)
		} else if n == 0 {
			break
		}
	}
	if mod != nil {
		mod(&cfg)
	}
	if p == nil {
		p = provider.NewEscrowSandbox(e.store)
	}
	x := NewExecutorUsecase(e.store, p, cfg)
	x.now = clk.now
	return x, clk
}

func (e *env) run(x *ExecutorUsecase) {
	e.t.Helper()
	if _, err := x.Run(context.Background()); err != nil {
		e.t.Fatal(err)
	}
}

// payable is a COMPLETED order whose seller has a bank payout account.
func (e *env) payable() (*entity.Order, *PayoutUsecase, uuid.UUID) {
	e.t.Helper()
	o, p := e.completed()
	a, err := p.SetAccount(context.Background(), stepUp(o.SellerID), bankIn)
	if err != nil {
		e.t.Fatal(err)
	}
	return o, p, a.ID
}

type cmdRow struct {
	ID              uuid.UUID
	Status, LastErr string
	Sends, Lookups  int
	CreatedBy       *uuid.UUID
}

func (e *env) commands(payoutID uuid.UUID) []cmdRow {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT command_id, status, coalesce(last_error,''), sends, lookups, created_by
		FROM escrow.provider_commands WHERE payout_id = $1 ORDER BY created_at, command_id`, payoutID)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []cmdRow
	for rows.Next() {
		var c cmdRow
		if err := rows.Scan(&c.ID, &c.Status, &c.LastErr, &c.Sends, &c.Lookups, &c.CreatedBy); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}

func (e *env) only(payoutID uuid.UUID) cmdRow {
	e.t.Helper()
	cs := e.commands(payoutID)
	if len(cs) != 1 {
		e.t.Fatalf("payout %s: %d commands, want 1: %+v", payoutID, len(cs), cs)
	}
	return cs[0]
}

func (e *env) payoutStatus(id uuid.UUID) string {
	e.t.Helper()
	var s string
	if err := e.pool.QueryRow(context.Background(), `SELECT status FROM escrow.payouts WHERE id = $1`, id).Scan(&s); err != nil {
		e.t.Fatal(err)
	}
	return s
}

func (e *env) sandboxOps(commandID uuid.UUID) int {
	return e.count(`SELECT count(*) FROM escrow.sandbox_operations WHERE command_id = $1`, commandID)
}

// S1 backend: a completed order's payout is executed by the sandbox once,
// paid to the account fixed in the command, by nobody (system), and stamped on
// the order's hash chain.
func TestExecutor_S1ScheduledPayout_PaidOnceAndOnChain(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	x, _ := e.executor(nil, nil)
	o, _, account := e.payable()
	pid := e.payoutID(o.ID, "main")
	e.run(x)
	e.run(x)

	c := e.only(pid)
	if c.Status != entity.CmdSucceeded || c.Sends != 1 || c.CreatedBy != nil || e.sandboxOps(c.ID) != 1 {
		t.Fatalf("command: %+v ops=%d", c, e.sandboxOps(c.ID))
	}
	var status, ref string
	var by, acct *uuid.UUID
	if err := e.pool.QueryRow(ctx, `SELECT status, executed_ref, executed_by, account_id FROM escrow.payouts WHERE id = $1`, pid).
		Scan(&status, &ref, &by, &acct); err != nil {
		t.Fatal(err)
	}
	if status != "PAID" || by != nil || acct == nil || *acct != account || len(ref) < 5 || ref[:4] != "SBX-" {
		t.Fatalf("payout: %s ref=%q by=%v account=%v", status, ref, by, acct)
	}
	if n := len(e.outbox(o.ID, TopicPayoutPaid)); n != 1 {
		t.Fatalf("payout_paid events = %d", n)
	}
	evs, _ := e.store.Events(ctx, o.ID)
	last := evs[len(evs)-1]
	want := noteHash(struct {
		CommandID   string `json:"command_id"`
		Kind        string `json:"kind"`
		PayoutID    string `json:"payout_id"`
		ProviderRef string `json:"provider_ref"`
	}{c.ID.String(), "payout", pid.String(), ref})
	if last.FromStatus != entity.StatusCompleted || last.ToStatus != entity.StatusCompleted ||
		last.Actor != entity.ActorSystem || !bytes.Equal(last.EvidenceHash, want) {
		t.Fatalf("chain note: %+v", last)
	}
	e.assertInvariants(o.ID)
}

// S5: two workers racing over the same payout pay it once.
func TestExecutor_S5TwoWorkersConcurrently_PayOnce(t *testing.T) {
	e := newEnv(t)
	x1, clk := e.executor(nil, nil)
	x2 := NewExecutorUsecase(e.store, provider.NewEscrowSandbox(e.store), x1.cfg)
	x2.now = clk.now
	o, _, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	var wg sync.WaitGroup
	for _, x := range []*ExecutorUsecase{x1, x2, x1, x2} {
		wg.Add(1)
		go func(x *ExecutorUsecase) {
			defer wg.Done()
			for i := 0; i < 5; i++ {
				if _, err := x.Run(context.Background()); err != nil {
					t.Error(err)
				}
			}
		}(x)
	}
	wg.Wait()
	c := e.only(pid)
	if c.Status != entity.CmdSucceeded || c.Sends != 1 || e.sandboxOps(c.ID) != 1 || e.payoutStatus(pid) != "PAID" ||
		len(e.outbox(o.ID, TopicPayoutPaid)) != 1 {
		t.Fatalf("racing workers: %+v ops=%d payout=%s", c, e.sandboxOps(c.ID), e.payoutStatus(pid))
	}
	e.assertInvariants(o.ID)
}

// A worker dies after the provider executed the payout: the lease runs out,
// the command goes UNKNOWN and reconcile finds it. It is never sent again.
func TestExecutor_LeaseExpiredAfterProviderActed_ReconciledWithoutResend(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	x, clk := e.executor(nil, nil)
	o, _, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	if _, err := e.store.CreatePayoutCommands(ctx, "sandbox", clk.now()); err != nil {
		t.Fatal(err)
	}
	claimed, err := e.store.ClaimPending(ctx, clk.now(), clk.now().Add(x.cfg.Lease), 20)
	if err != nil || len(claimed) != 1 || claimed[0].PayoutID != pid {
		t.Fatalf("claim: %v %v", claimed, err)
	}
	if _, err := provider.NewEscrowSandbox(e.store).Execute(ctx, toCommand(claimed[0])); err != nil {
		t.Fatal(err) // the provider acted; the worker then "dies" before recording
	}
	e.run(x) // lease still valid: nothing happens
	if c := e.only(pid); c.Status != entity.CmdInFlight {
		t.Fatalf("within the lease: %+v", c)
	}
	clk.add(x.cfg.Lease + time.Second)
	e.run(x)
	c := e.only(pid)
	if c.ID != claimed[0].ID || c.Status != entity.CmdSucceeded || c.Sends != 1 || c.Lookups != 1 || e.sandboxOps(c.ID) != 1 ||
		e.payoutStatus(pid) != "PAID" {
		t.Fatalf("after the lease: %+v ops=%d payout=%s", c, e.sandboxOps(c.ID), e.payoutStatus(pid))
	}
	e.assertInvariants(o.ID)
}

// A worker dies before the provider got the command: Lookup says "never
// received", so the same command_id is sent again.
func TestExecutor_LeaseExpiredBeforeProviderActed_ResentWithSameCommandID(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	x, clk := e.executor(nil, nil)
	o, _, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	if _, err := e.store.CreatePayoutCommands(ctx, "sandbox", clk.now()); err != nil {
		t.Fatal(err)
	}
	claimed, err := e.store.ClaimPending(ctx, clk.now(), clk.now().Add(x.cfg.Lease), 20)
	if err != nil || len(claimed) != 1 {
		t.Fatalf("claim: %v %v", claimed, err)
	}
	clk.add(x.cfg.Lease + time.Second)
	e.run(x) // reclaim → UNKNOWN → Lookup: not found → PENDING
	e.run(x) // sent again
	c := e.only(pid)
	if c.ID != claimed[0].ID || c.Status != entity.CmdSucceeded || c.Sends != 2 || e.sandboxOps(c.ID) != 1 {
		t.Fatalf("resend: %+v ops=%d", c, e.sandboxOps(c.ID))
	}
	e.assertInvariants(o.ID)
}

// The two "done but the answer was lost" modes (F2) end in one payment.
func TestExecutor_DoneButResponseLost_LookupPaysOnce(t *testing.T) {
	for _, mode := range []string{provider.FaultTimeoutThenSuccess, provider.FaultResponseLost} {
		t.Run(mode, func(t *testing.T) {
			e := newEnv(t)
			x, _ := e.executor(nil, nil)
			o, _, _ := e.payable()
			pid := e.payoutID(o.ID, "main")
			e.setFault(provider.OpPayout, mode, 1)
			e.run(x) // execute → UNKNOWN; reconcile in the same round → found → paid
			c := e.only(pid)
			if c.Status != entity.CmdSucceeded || c.Sends != 1 || c.Lookups != 1 || e.sandboxOps(c.ID) != 1 || e.payoutStatus(pid) != "PAID" {
				t.Fatalf("%+v ops=%d", c, e.sandboxOps(c.ID))
			}
			e.assertInvariants(o.ID)
		})
	}
}

// 5xx: the same command is resent after 10 s, then 30 s.
func TestExecutor_Error5xxTwice_BackoffThenPaidSameCommand(t *testing.T) {
	e := newEnv(t)
	x, clk := e.executor(nil, nil)
	o, _, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	e.setFault(provider.OpPayout, provider.FaultError5xx, 2)
	e.run(x)
	if c := e.only(pid); c.Status != entity.CmdPending || c.Sends != 1 {
		t.Fatalf("after one 5xx: %+v", c)
	}
	clk.add(9 * time.Second)
	e.run(x)
	if c := e.only(pid); c.Sends != 1 {
		t.Fatalf("resent before the 10 s backoff: %+v", c)
	}
	clk.add(time.Second)
	e.run(x)
	clk.add(30 * time.Second)
	e.run(x)
	if c := e.only(pid); c.Status != entity.CmdSucceeded || c.Sends != 3 || e.sandboxOps(c.ID) != 1 {
		t.Fatalf("after backoff: %+v", c)
	}
	e.assertInvariants(o.ID)
}

// Dead ends stop for an admin: nothing paid, no retry, no new command.
func TestExecutor_RejectedOrRetriesExhausted_NeedsAdminNoRetry(t *testing.T) {
	cases := []struct {
		name, mode string
		faults     int
		wantErr    string
		sends      int
	}{
		{"rejected", provider.FaultReject4xx, 1, errRejected, 1},
		{"retries exhausted", provider.FaultError5xx, 10, errRetryExhausted, 2},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			x, clk := e.executor(nil, func(s *ExecutorSettings) { s.MaxSends = 2 })
			o, _, _ := e.payable()
			pid := e.payoutID(o.ID, "main")
			e.setFault(provider.OpPayout, tc.mode, tc.faults)
			for i := 0; i < 4; i++ {
				e.run(x)
				clk.add(time.Minute)
			}
			c := e.only(pid)
			if c.Status != entity.CmdNeedsAdmin || c.LastErr != tc.wantErr || c.Sends != tc.sends || e.sandboxOps(c.ID) != 0 ||
				e.payoutStatus(pid) != "SCHEDULED" {
				t.Fatalf("%+v payout=%s", c, e.payoutStatus(pid))
			}
			e.assertInvariants(o.ID)
		})
	}
}

// P4a: the licensed stub is "not configured": stop, admin, no retry, not paid.
func TestExecutor_LicensedNotConfigured_StopsForAdmin(t *testing.T) {
	e := newEnv(t)
	x, clk := e.executor(provider.EscrowLicensed{}, func(s *ExecutorSettings) { s.Provider = "licensed" })
	o, _, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	ledger := e.count(`SELECT count(*) FROM escrow.ledger_entries WHERE order_id = $1`, o.ID)
	for i := 0; i < 3; i++ {
		e.run(x)
		clk.add(time.Hour)
	}
	c := e.only(pid)
	if c.Status != entity.CmdNeedsAdmin || c.LastErr != errNotConfigured || c.Sends != 1 || e.payoutStatus(pid) != "SCHEDULED" {
		t.Fatalf("%+v payout=%s", c, e.payoutStatus(pid))
	}
	if n := e.count(`SELECT count(*) FROM escrow.ledger_entries WHERE order_id = $1`, o.ID); n != ledger {
		t.Fatalf("ledger entries %d → %d: something was booked", ledger, n)
	}
	e.assertInvariants(o.ID)
}

// stuck puts the order's main payout into NEEDS_ADMIN (a reject).
func (e *env) stuck() (*entity.Order, *PayoutUsecase, *ExecutorUsecase, *execClock, uuid.UUID) {
	e.t.Helper()
	x, clk := e.executor(nil, nil)
	o, p, _ := e.payable()
	pid := e.payoutID(o.ID, "main")
	e.setFault(provider.OpPayout, provider.FaultReject4xx, 1)
	e.run(x)
	if c := e.only(pid); c.Status != entity.CmdNeedsAdmin {
		e.t.Fatalf("not stuck: %+v", c)
	}
	return o, p, x, clk, pid
}

// P4b: reason and reference required, admin only, NEEDS_ADMIN only.
func TestResolve_BadInput_Refused(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	_, p, _, _, pid := e.stuck()
	id := e.only(pid).ID
	ok := ResolveInput{Outcome: OutcomeSucceeded, Reason: "chuyển tay qua ngân hàng", TransferRef: "FT2611050001"}
	for name, in := range map[string]ResolveInput{
		"outcome":      {Outcome: "paid", Reason: ok.Reason, TransferRef: ok.TransferRef},
		"short reason": {Outcome: ok.Outcome, Reason: "  ngắn  ", TransferRef: ok.TransferRef},
		"no ref":       {Outcome: ok.Outcome, Reason: ok.Reason, TransferRef: "   "},
	} {
		if _, err := p.ResolveCommand(ctx, admin, id, in); !errors.Is(err, ErrValidation) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	if _, err := p.ResolveCommand(ctx, Viewer{AccountID: uuid.New()}, id, ok); !errors.Is(err, ErrForbidden) {
		t.Fatalf("not admin: %v", err)
	}
	if _, err := p.ResolveCommand(ctx, admin, uuid.New(), ok); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id: %v", err)
	}
	if _, err := p.ResolveCommand(ctx, admin, id, ok); err != nil {
		t.Fatal(err)
	}
	if _, err := p.ResolveCommand(ctx, admin, id, ok); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("resolved twice: %v", err)
	}
}

// P4b: "succeeded" pays the payout as the admin's transfer and stamps the chain
// with hashes only.
func TestResolve_Succeeded_PaidByAdminOnChain(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p, _, _, pid := e.stuck()
	id := e.only(pid).ID
	in := ResolveInput{Outcome: OutcomeSucceeded, Reason: "đã chuyển tay, provider từ chối nhầm", TransferRef: "FT2611050002"}
	if _, err := p.ResolveCommand(ctx, admin, id, in); err != nil {
		t.Fatal(err)
	}
	var by *uuid.UUID
	var ref string
	if err := e.pool.QueryRow(ctx, `SELECT executed_by, executed_ref FROM escrow.payouts WHERE id = $1`, pid).Scan(&by, &ref); err != nil {
		t.Fatal(err)
	}
	if e.payoutStatus(pid) != "PAID" || by == nil || *by != admin.AccountID || ref != in.TransferRef || e.only(pid).Status != entity.CmdSucceeded {
		t.Fatalf("payout by=%v ref=%q command=%+v", by, ref, e.only(pid))
	}
	evs, _ := e.store.Events(ctx, o.ID)
	last := evs[len(evs)-1]
	want := noteHash(struct {
		CommandID         string `json:"command_id"`
		Outcome           string `json:"outcome"`
		ReasonSHA256      string `json:"reason_sha256"`
		TransferRefSHA256 string `json:"transfer_ref_sha256"`
		ResolvedBy        string `json:"resolved_by"`
	}{id.String(), OutcomeSucceeded, sha(in.Reason), sha(in.TransferRef), admin.AccountID.String()})
	if last.Actor != entity.ActorAdmin || last.FromStatus != last.ToStatus || !bytes.Equal(last.EvidenceHash, want) {
		t.Fatalf("chain note: %+v", last)
	}
	e.assertInvariants(o.ID)
}

// P4b: "failed" lets the executor make a new command, which carries the
// resolver; that admin cannot resolve it, another admin can.
func TestResolve_FailedThenNewCommand_ResolverMustDiffer(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p, x, clk, pid := e.stuck()
	first := e.only(pid).ID
	adminA, adminB := admin, Viewer{AccountID: uuid.New(), Admin: true}
	if _, err := p.ResolveCommand(ctx, adminA, first, ResolveInput{Outcome: OutcomeFailed,
		Reason: "ngân hàng xác nhận chưa chuyển", TransferRef: "TRA-SOAT-01"}); err != nil {
		t.Fatal(err)
	}
	e.setFault(provider.OpPayout, provider.FaultReject4xx, 1)
	clk.add(time.Second) // the new command is created after the first one
	e.run(x)
	cs := e.commands(pid)
	if len(cs) != 2 || cs[0].Status != entity.CmdFailed || cs[1].ID == first || cs[1].Status != entity.CmdNeedsAdmin ||
		cs[1].CreatedBy == nil || *cs[1].CreatedBy != adminA.AccountID {
		t.Fatalf("commands after failed: %+v", cs)
	}
	in := ResolveInput{Outcome: OutcomeSucceeded, Reason: "chuyển tay lần hai thành công", TransferRef: "FT2611050003"}
	if _, err := p.ResolveCommand(ctx, adminA, cs[1].ID, in); !errors.Is(err, ErrSameActor) {
		t.Fatalf("same admin: %v", err)
	}
	if _, err := p.ResolveCommand(ctx, adminB, cs[1].ID, in); err != nil {
		t.Fatal(err)
	}
	if e.payoutStatus(pid) != "PAID" {
		t.Fatal("not paid")
	}
	// the DB refuses it too, whatever the code does
	if _, err := e.pool.Exec(ctx, `UPDATE escrow.provider_commands SET resolved_by = created_by WHERE command_id = $1`, cs[1].ID); err == nil {
		t.Fatal("DB accepted resolved_by = created_by")
	}
	e.assertInvariants(o.ID)
}

// With a provider, VND payouts are not marked by hand; refunds still are (P4c).
func TestPayout_MarkExecutedWhenProviderManaged_Conflict(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p, _ := e.payable()
	p.SetProviderManaged(true)
	if _, err := p.MarkPayoutPaid(ctx, admin, e.payoutID(o.ID, "main"), "FT1"); !errors.Is(err, ErrProviderManaged) {
		t.Fatalf("payout: %v", err)
	}
	unpaid := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if res := e.webhook("P4R"+uuid.NewString()[:8], 1000, unpaid.OrderCode); res.Match != entity.MatchAmountMismatch {
		t.Fatalf("mismatch: %+v", res)
	}
	rs, err := p.Refunds(ctx, admin, "REQUESTED")
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rs {
		if r.OrderID != nil && *r.OrderID == unpaid.ID {
			if _, err := p.MarkRefundExecuted(ctx, admin, r.ID, "FT-REFUND-1"); err != nil {
				t.Fatalf("refund stays manual: %v", err)
			}
			return
		}
	}
	t.Fatal("no refund for the order")
}

// The demo clock only moves forward, and a usecase on it sees the jump
// within a second (escrow-service and escrow-worker share it through the DB).
func TestDevClock_Advance_ForwardOnlyAndSeenByAutoComplete(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	t.Cleanup(func() { _, _ = e.pool.Exec(context.Background(), `DELETE FROM escrow.dev_clock`) })
	dev := NewDevUsecase(e.store)
	for _, bad := range []int64{0, -60, maxClockStep + 1} {
		if _, err := dev.AdvanceClock(ctx, admin, bad); !errors.Is(err, ErrValidation) {
			t.Fatalf("advance %d: %v", bad, err)
		}
	}
	if _, err := dev.AdvanceClock(ctx, Viewer{AccountID: uuid.New()}, 60); !errors.Is(err, ErrForbidden) {
		t.Fatalf("not admin: %v", err)
	}
	o, s := e.funded()
	before, _ := dev.ClockOffset(ctx, admin)
	off, err := dev.AdvanceClock(ctx, admin, 8*24*3600)
	if err != nil || off != before+8*24*time.Hour {
		t.Fatalf("advance: %v %v", off, err)
	}
	clk := NewDevClock(e.store)
	if got := clk.Now(); got.Before(time.Now().Add(8*24*time.Hour - time.Minute)) {
		t.Fatalf("dev clock %v did not move", got)
	}
	s.now = clk.Now
	e.autoCompleteAll(s)
	if got := e.order(o.ID); got.Status != entity.StatusCompleted {
		t.Fatalf("order %s after +8 days: %s", o.ID, got.Status)
	}
	e.assertInvariants(o.ID)
}
