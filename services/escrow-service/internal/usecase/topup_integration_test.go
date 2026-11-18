package usecase

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func (e *sandboxEnv) topups() *TopupUsecase {
	return NewTopupUsecase(e.store, TopupSettings{DailyMax: 3, PublicURL: "https://prova.test",
		Sandbox: SandboxSettings{Enabled: true, ChainID: 43113, Contract: escrowContract}})
}

// topupBuyer is a sandbox account known to the projection.
func (e *sandboxEnv) topupBuyer() Viewer {
	v := e.sandboxBuyer()
	e.setSandbox(v.AccountID, true, time.Now().UTC())
	return v
}

func (e *sandboxEnv) newTopup(u *TopupUsecase, v Viewer) (*entity.WalletTopup, string) {
	e.t.Helper()
	out, err := u.Create(context.Background(), v, 43113, "small")
	if err != nil {
		e.t.Fatal(err)
	}
	_, token, ok := strings.Cut(out.URL, "#")
	if !ok || !strings.HasPrefix(out.URL, "https://prova.test/sandbox/topup/"+out.Topup.ID.String()) {
		e.t.Fatalf("url = %s", out.URL)
	}
	return out.Topup, token
}

func TestTopup_Create_NonSandbox_403(t *testing.T) {
	e := newSandboxEnv(t)
	if _, err := e.topups().Create(context.Background(), Viewer{AccountID: uuid.New(), Wallet: buyerW}, 43113, "small"); !errors.Is(err, ErrSandboxRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestTopup_Create_NoPrimaryWallet_WalletRequired(t *testing.T) {
	e := newSandboxEnv(t)
	if _, err := e.topups().Create(context.Background(), Viewer{AccountID: uuid.New(), Sandbox: true}, 43113, "small"); !errors.Is(err, ErrWalletRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestTopup_Create_BadChainOrPack_Validation(t *testing.T) {
	e := newSandboxEnv(t)
	u, v := e.topups(), e.sandboxBuyer()
	if _, err := u.Create(context.Background(), v, 43114, "small"); !errors.Is(err, ErrValidation) {
		t.Fatalf("chain: %v", err)
	}
	if _, err := u.Create(context.Background(), v, 43113, "huge"); !errors.Is(err, ErrValidation) {
		t.Fatalf("pack: %v", err)
	}
}

func TestTopup_Create_SwitchOff_RailUnavailable(t *testing.T) {
	e := newSandboxEnv(t)
	u := NewTopupUsecase(e.store, TopupSettings{DailyMax: 3})
	if _, err := u.Create(context.Background(), e.sandboxBuyer(), 43113, "small"); !errors.Is(err, ErrRailUnavailable) {
		t.Fatalf("err = %v", err)
	}
}

func TestTopup_Create_FourthToday_Quota(t *testing.T) {
	e := newSandboxEnv(t)
	u, v := e.topups(), e.topupBuyer()
	for i := 0; i < 3; i++ {
		e.newTopup(u, v)
	}
	if _, err := u.Create(context.Background(), v, 43113, "small"); !errors.Is(err, ErrTopupQuota) {
		t.Fatalf("err = %v", err)
	}
}

func TestTopup_FailedDoesNotUseQuota(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	u, v := e.topups(), e.topupBuyer()
	for i := 0; i < 4; i++ {
		w, token := e.newTopup(u, v)
		if _, err := u.Confirm(ctx, w.ID, token); err != nil {
			t.Fatal(err)
		}
		if err := u.ApplyResult(ctx, chainCommandResult{CommandID: w.ID, Kind: KindFaucetSend, Status: "FAILED", Reason: "FAUCET_LOW"}); err != nil {
			t.Fatal(err)
		}
	}
}

func TestTopup_Create_ConcurrentRespectsQuota(t *testing.T) {
	e := newSandboxEnv(t)
	u, v := e.topups(), e.topupBuyer()
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = u.Create(context.Background(), v, 43113, "large") }()
	}
	wg.Wait()
	if n := e.count(`SELECT count(*) FROM escrow.wallet_topups WHERE account_id = $1`, v.AccountID); n != 3 {
		t.Fatalf("created = %d", n)
	}
}

func TestTopup_Confirm_SendsFaucetCommand(t *testing.T) {
	e := newSandboxEnv(t)
	u, v := e.topups(), e.topupBuyer()
	w, token := e.newTopup(u, v)
	got, err := u.Confirm(context.Background(), w.ID, token)
	if err != nil || got.Status != entity.TopupConfirmed {
		t.Fatalf("%+v %v", got, err)
	}
	c := e.commands(w.ID)
	if len(c) != 1 || c[0]["kind"] != KindFaucetSend || c[0]["to"] != buyerW || c[0]["amount_wei"] != "50000000000000000" {
		t.Fatalf("commands = %+v", c)
	}
}

func TestTopup_Confirm_WrongToken_TopupInvalid(t *testing.T) {
	e := newSandboxEnv(t)
	u := e.topups()
	w, _ := e.newTopup(u, e.topupBuyer())
	if _, err := u.Confirm(context.Background(), w.ID, "nope"); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("err = %v", err)
	}
	if _, err := u.Confirm(context.Background(), uuid.New(), "nope"); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("unknown id: %v", err)
	}
}

func TestTopup_Confirm_Expired_TopupInvalid(t *testing.T) {
	e := newSandboxEnv(t)
	u := e.topups()
	w, token := e.newTopup(u, e.topupBuyer())
	u.now = func() time.Time { return w.ExpiresAt.Add(time.Second) }
	if _, err := u.Confirm(context.Background(), w.ID, token); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("err = %v", err)
	}
	if _, err := u.ExpireDue(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got, _ := e.store.GetTopup(context.Background(), w.ID); got.Status != entity.TopupExpired {
		t.Fatalf("status = %s", got.Status)
	}
}

func TestTopup_Confirm_Twice_SecondInvalid(t *testing.T) {
	e := newSandboxEnv(t)
	u := e.topups()
	w, token := e.newTopup(u, e.topupBuyer())
	if _, err := u.Confirm(context.Background(), w.ID, token); err != nil {
		t.Fatal(err)
	}
	if _, err := u.Confirm(context.Background(), w.ID, token); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("err = %v", err)
	}
}

func TestTopup_Confirm_ConcurrentTwice_OneCommand(t *testing.T) {
	e := newSandboxEnv(t)
	u := e.topups()
	w, token := e.newTopup(u, e.topupBuyer())
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = u.Confirm(context.Background(), w.ID, token) }()
	}
	wg.Wait()
	if n := len(e.commands(w.ID)); n != 1 {
		t.Fatalf("commands = %d", n)
	}
}

func TestTopup_ConfirmAfterSandboxRevoked_Invalid(t *testing.T) {
	e := newSandboxEnv(t)
	u, v := e.topups(), e.topupBuyer()
	w, token := e.newTopup(u, v)
	e.setSandbox(v.AccountID, false, time.Now().UTC().Add(time.Second))
	if _, err := u.Preview(context.Background(), w.ID, token); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("preview: %v", err)
	}
	if _, err := u.Confirm(context.Background(), w.ID, token); !errors.Is(err, ErrTopupInvalid) {
		t.Fatalf("confirm: %v", err)
	}
}

func TestTopup_Result_Sent_StoresTxAndNotifiesOnce(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	u, v := e.topups(), e.topupBuyer()
	w, token := e.newTopup(u, v)
	if _, err := u.Confirm(ctx, w.ID, token); err != nil {
		t.Fatal(err)
	}
	e.settle.OnFaucetResult = u.ApplyResult
	for i := 0; i < 2; i++ {
		if err := e.result(w.ID, KindFaucetSend, "SUCCEEDED", tx64("f"), ""); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := u.Get(ctx, v, w.ID)
	if got.Status != entity.TopupSent || got.TxHash != tx64("f") {
		t.Fatalf("topup = %+v", got)
	}
	if n := len(e.outboxBy(TopicTopupSent, "topup_id", w.ID)); n != 1 {
		t.Fatalf("notifications = %d", n)
	}
}

func TestTopup_Result_FaucetLow_FailedWithReason(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	u, v := e.topups(), e.topupBuyer()
	w, token := e.newTopup(u, v)
	if _, err := u.Confirm(ctx, w.ID, token); err != nil {
		t.Fatal(err)
	}
	if err := u.ApplyResult(ctx, chainCommandResult{CommandID: w.ID, Kind: KindFaucetSend, Status: "FAILED", Reason: "FAUCET_LOW"}); err != nil {
		t.Fatal(err)
	}
	got, _ := u.Get(ctx, v, w.ID)
	if got.Status != entity.TopupFailed || got.Reason != "FAUCET_LOW" {
		t.Fatalf("topup = %+v", got)
	}
	if m := e.outboxBy(TopicTopupFailed, "topup_id", w.ID); len(m) != 1 || m[0]["reason"] != "FAUCET_LOW" {
		t.Fatalf("events = %+v", m)
	}
}

func TestTopup_Get_OtherAccount_NotFound(t *testing.T) {
	e := newSandboxEnv(t)
	u := e.topups()
	w, _ := e.newTopup(u, e.topupBuyer())
	if _, err := u.Get(context.Background(), Viewer{AccountID: uuid.New()}, w.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v", err)
	}
}

func TestActivity_MixesTopupsPaymentsReleases_NewestFirst(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	o, b := e.completedDeal()
	e.setSandbox(b.AccountID, true, time.Now().UTC())
	u := e.topups()
	e.run()
	if err := e.result(e.payoutID(o.ID, entity.PayoutMain), "release", "SUCCEEDED", tx64("a"), ""); err != nil {
		t.Fatal(err)
	}
	e.newTopup(u, b)
	items, err := u.Activity(ctx, b)
	if err != nil {
		t.Fatal(err)
	}
	kinds := map[string]entity.WalletActivity{}
	for i, a := range items {
		kinds[a.Kind] = a
		if i > 0 && a.At.After(items[i-1].At) {
			t.Fatal("not newest first")
		}
	}
	if len(items) != 3 || kinds["topup"].Status != entity.TopupCreated || kinds["payment"].OrderID == nil ||
		kinds["release"].TxHash != tx64("a") || kinds["release"].Address != sellerW {
		t.Fatalf("items = %+v", items)
	}
	// The seller sees the release of their sale.
	seller, err := u.Activity(ctx, Viewer{AccountID: o.SellerID, Sandbox: true})
	if err != nil || len(seller) != 1 || seller[0].Kind != "release" {
		t.Fatalf("seller items = %+v %v", seller, err)
	}
}

func TestActivity_OtherAccountsHidden(t *testing.T) {
	e := newSandboxEnv(t)
	e.completedDeal()
	items, err := e.topups().Activity(context.Background(), Viewer{AccountID: uuid.New(), Sandbox: true})
	if err != nil || len(items) != 0 {
		t.Fatalf("items = %+v %v", items, err)
	}
}

func TestActivity_NonSandbox_403(t *testing.T) {
	e := newSandboxEnv(t)
	if _, err := e.topups().Activity(context.Background(), Viewer{AccountID: uuid.New()}); !errors.Is(err, ErrSandboxRequired) {
		t.Fatalf("err = %v", err)
	}
}
