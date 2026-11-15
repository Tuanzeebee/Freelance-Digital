package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

var testQR = QRConfig{BankBIN: "970422", AccountNo: "0000000000", AccountName: "FDASMART SANDBOX"}

func newSubs(t *testing.T, at time.Time) (*SubscriptionUsecase, *repository.Store, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)
	return NewSubscriptionUsecase(store, fixedClock(at), testQR), store, pool
}

func checkout(t *testing.T, u *SubscriptionUsecase, acct uuid.UUID, plan, kind string) *CheckoutResult {
	t.Helper()
	res, err := u.Checkout(context.Background(), acct, CheckoutInput{Plan: plan, Kind: kind, Rail: entity.RailVietQR,
		IdempotencyKey: uuid.NewString()})
	if err != nil {
		t.Fatalf("checkout %s/%s: %v", plan, kind, err)
	}
	return res
}

// liveSub inserts a live subscription directly (Part B3 creates them from payments).
func liveSub(t *testing.T, pool *pgxpool.Pool, acct uuid.UUID, plan, status string, end time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `INSERT INTO billing.subscriptions (id, account_id, plan_code, rail, status,
		current_period_start, current_period_end) VALUES ($1,$2,$3,'vietqr',$4,$5,$6)`,
		uuid.New(), acct, plan, status, end.AddDate(0, 0, -30), end); err != nil {
		t.Fatal(err)
	}
}

func TestCheckout_PlusFirstTime_Intro26000(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	res := checkout(t, u, uuid.New(), "plus", "new")
	inv := res.Invoice
	if inv.AmountVND != 26000 || !inv.IsIntro || inv.Status != "open" || inv.Kind != "new" ||
		!inv.ExpiresAt.Equal(t0.Add(15*time.Minute)) || !ValidPaymentCode(inv.PaymentCode) ||
		!strings.HasPrefix(inv.Number, "PRV-2026-") || len(inv.Number) != len("PRV-2026-000001") {
		t.Fatalf("invoice = %+v", inv)
	}
	if res.QR == nil || res.QR.AmountVND != 26000 || res.QR.Content != inv.PaymentCode ||
		!strings.Contains(res.QR.ImageURL, "img.vietqr.io/image/970422-0000000000-") ||
		!strings.Contains(res.QR.ImageURL, "addInfo="+inv.PaymentCode) {
		t.Fatalf("qr = %+v", res.QR)
	}
}

func TestCheckout_PlusIntroUsed_130000(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	checkout(t, u, acct, "plus", "new") // creates the account
	if _, err := pool.Exec(context.Background(), `UPDATE billing.accounts SET intro_used_at=$2 WHERE account_id=$1`, acct, t0); err != nil {
		t.Fatal(err)
	}
	if inv := checkout(t, u, acct, "plus", "new").Invoice; inv.AmountVND != 130000 || inv.IsIntro {
		t.Fatalf("invoice = %+v", inv)
	}
}

func TestCheckout_ProNeverIntro_520000(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	if inv := checkout(t, u, uuid.New(), "pro", "new").Invoice; inv.AmountVND != 520000 || inv.IsIntro {
		t.Fatalf("invoice = %+v", inv)
	}
}

func TestCheckout_KindRules(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	for _, tc := range []struct {
		name, live, liveStatus, plan, kind string
		ok                                 bool
	}{
		{"new while active", "plus", "active", "plus", "new", false},
		{"renew without a plan", "", "", "plus", "renewal", false},
		{"renew plus in grace", "plus", "grace", "plus", "renewal", true},
		{"renew other plan", "plus", "active", "pro", "renewal", false},
		{"upgrade plus to pro", "plus", "active", "pro", "upgrade", true},
		{"upgrade from pro", "pro", "active", "pro", "upgrade", false},
		{"upgrade to plus", "plus", "active", "plus", "upgrade", false},
		{"free is not sold", "", "", "free", "new", false},
	} {
		acct := uuid.New()
		if _, err := u.Checkout(context.Background(), acct, CheckoutInput{Plan: "pro", Kind: "new", Rail: "vietqr",
			IdempotencyKey: uuid.NewString()}); err != nil { // creates the account
			t.Fatal(err)
		}
		if tc.live != "" {
			liveSub(t, pool, acct, tc.live, tc.liveStatus, t0.AddDate(0, 0, 10))
		}
		_, err := u.Checkout(context.Background(), acct, CheckoutInput{Plan: tc.plan, Kind: tc.kind, Rail: "vietqr",
			IdempotencyKey: uuid.NewString()})
		if tc.ok && err != nil {
			t.Errorf("%s: err=%v, want ok", tc.name, err)
		}
		if !tc.ok && !errors.Is(err, ErrKindNotAllowed) && !errors.Is(err, ErrValidation) {
			t.Errorf("%s: err=%v, want refused", tc.name, err)
		}
	}
}

func TestCheckout_SameIdempotencyKey_SameInvoice(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	acct, key := uuid.New(), uuid.NewString()
	in := CheckoutInput{Plan: "plus", Kind: "new", Rail: "vietqr", IdempotencyKey: key}
	a, err := u.Checkout(context.Background(), acct, in)
	if err != nil {
		t.Fatal(err)
	}
	b, err := u.Checkout(context.Background(), acct, in)
	if err != nil {
		t.Fatal(err)
	}
	if a.Invoice.ID != b.Invoice.ID || b.QR == nil || b.QR.Content != a.Invoice.PaymentCode {
		t.Fatalf("a=%+v b=%+v", a.Invoice, b.Invoice)
	}
}

func TestCheckout_SecondCheckout_VoidsFirst(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	acct := uuid.New()
	first := checkout(t, u, acct, "plus", "new").Invoice
	second := checkout(t, u, acct, "pro", "new").Invoice
	got, err := u.Invoice(context.Background(), acct, first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "void" || second.Status != "open" {
		t.Fatalf("first=%s second=%s", got.Status, second.Status)
	}
}

func TestCheckout_StripeRailOff_RailUnavailable(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	_, err := u.Checkout(context.Background(), uuid.New(), CheckoutInput{Plan: "plus", Kind: "new", Rail: "stripe", IdempotencyKey: "k"})
	if !errors.Is(err, ErrRailUnavailable) {
		t.Fatalf("err=%v", err)
	}
}

func TestCheckout_BuyerFields_Validated(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	for name, in := range map[string]CheckoutInput{
		"tax code letters": {BuyerTaxCode: "ABC"},
		"name too long":    {BuyerName: strings.Repeat("a", 201)},
		"no key":           {IdempotencyKey: " "},
		"key too long":     {IdempotencyKey: strings.Repeat("k", 101)},
	} {
		in.Plan, in.Kind, in.Rail = "plus", "new", "vietqr"
		if in.IdempotencyKey == "" {
			in.IdempotencyKey = uuid.NewString()
		}
		if _, err := u.Checkout(context.Background(), uuid.New(), in); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: err=%v, want ErrValidation", name, err)
		}
	}
	res, err := u.Checkout(context.Background(), uuid.New(), CheckoutInput{Plan: "plus", Kind: "new", Rail: "vietqr",
		IdempotencyKey: uuid.NewString(), BuyerName: "Công ty TNHH Minh Phát", BuyerTaxCode: "0312345678-001", BuyerAddress: "Q1, TP.HCM"})
	if err != nil || res.Invoice.BuyerTaxCode != "0312345678-001" {
		t.Fatalf("valid buyer: %v %+v", err, res)
	}
}

func TestInvoices_OtherAccount_NotFound(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	inv := checkout(t, u, uuid.New(), "plus", "new").Invoice
	if _, err := u.Invoice(context.Background(), uuid.New(), inv.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("err=%v, want not found", err)
	}
}

func TestInvoices_List_NewestFirst(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	acct := uuid.New()
	checkout(t, u, acct, "plus", "new")
	checkout(t, u, acct, "pro", "new")
	list, total, err := u.Invoices(context.Background(), acct, entity.PageQuery{Page: 1, Size: 20})
	if err != nil || total != 2 || len(list) != 2 || list[0].PlanCode != "pro" || list[1].Status != "void" {
		t.Fatalf("list=%+v total=%d err=%v", list, total, err)
	}
	// one per page, oldest first
	list, total, err = u.Invoices(context.Background(), acct, entity.PageQuery{Page: 2, Size: 1, Asc: true})
	if err != nil || total != 2 || len(list) != 1 || list[0].PlanCode != "pro" {
		t.Fatalf("page 2 asc list=%+v total=%d err=%v", list, total, err)
	}
	// a range that ends before they were made
	before := t0.Add(-time.Hour)
	if list, total, err = u.Invoices(context.Background(), acct, entity.PageQuery{Page: 1, Size: 20, To: &before}); err != nil || total != 0 || len(list) != 0 {
		t.Fatalf("range list=%+v total=%d err=%v", list, total, err)
	}
	if _, _, err := u.Invoices(context.Background(), acct, entity.PageQuery{Page: 0, Size: 20}); !errors.Is(err, ErrValidation) {
		t.Fatalf("page 0 err=%v, want ErrValidation", err)
	}
}

func TestRefresh_ExpiredInvoice_NewOpenInvoice(t *testing.T) {
	u, store, _ := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	later := NewSubscriptionUsecase(store, fixedClock(t0.Add(20*time.Minute)), testQR)
	res, err := later.Refresh(context.Background(), acct, inv.ID)
	if err != nil {
		t.Fatal(err)
	}
	if res.Invoice.ID == inv.ID || res.Invoice.Status != "open" || res.Invoice.PaymentCode == inv.PaymentCode ||
		res.Invoice.AmountVND != inv.AmountVND {
		t.Fatalf("refreshed = %+v", res.Invoice)
	}
	again, err := later.Refresh(context.Background(), acct, inv.ID)
	if err != nil || again.Invoice.ID != res.Invoice.ID {
		t.Fatalf("second refresh must return the same invoice: %v %+v", err, again)
	}
}

func TestRefresh_StillOpen_Conflict(t *testing.T) {
	u, _, _ := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	if _, err := u.Refresh(context.Background(), acct, inv.ID); !errors.Is(err, ErrInvoiceNotExpired) {
		t.Fatalf("err=%v", err)
	}
}
