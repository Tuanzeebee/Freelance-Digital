package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func TestOrder_DemoListing_RealRailsRefused(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	offer := e.sandboxOffer()
	b := e.sandboxBuyer()
	for _, m := range []string{MethodVietQR, MethodFujiNative} {
		if _, _, err := e.orders.Create(ctx, b, offer.AssetID, m); !errors.Is(err, ErrRailUnavailable) {
			t.Fatalf("%s: %v", m, err)
		}
	}
	if demo, err := e.orders.DemoListing(ctx, offer.AssetID); err != nil || !demo {
		t.Fatalf("demo = %v, %v", demo, err)
	}
	if o := e.escrowOrder(b, offer); o == nil {
		t.Fatal("the contract rail still sells it")
	}
}

func TestOrder_RegularListing_NotDemo(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	offer := e.listed()
	if demo, err := e.orders.DemoListing(ctx, offer.AssetID); err != nil || demo {
		t.Fatalf("demo = %v, %v", demo, err)
	}
	if _, _, err := e.orders.Create(ctx, e.sandboxBuyer(), offer.AssetID, MethodVietQR); err != nil {
		t.Fatalf("a sandbox buyer still pays real listings by QR: %v", err)
	}
}

func TestPayoutAccount_SandboxOwnWallet_NoStepUp(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	v := Viewer{AccountID: uuid.New(), Sandbox: true, Wallet: strings.ToUpper(sellerW[:2]) + sellerW[2:]}
	a, err := p.SetAccount(ctx, v, AccountInput{Kind: entity.AccountEVM, WalletAddress: sellerW})
	if err != nil || a.WalletAddress != sellerW {
		t.Fatalf("%+v %v", a, err)
	}
}

func TestPayoutAccount_WithoutStepUp_OnlyOwnTestnetWallet(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	id := uuid.New()
	for name, c := range map[string]struct {
		v  Viewer
		in AccountInput
	}{
		"another wallet": {Viewer{AccountID: id, Sandbox: true, Wallet: buyerW}, AccountInput{Kind: entity.AccountEVM, WalletAddress: sellerW}},
		"not sandbox":    {Viewer{AccountID: id, Wallet: sellerW}, AccountInput{Kind: entity.AccountEVM, WalletAddress: sellerW}},
		"no wallet":      {Viewer{AccountID: id, Sandbox: true}, AccountInput{Kind: entity.AccountEVM}},
		"bank account":   {Viewer{AccountID: id, Sandbox: true, Wallet: sellerW}, bankIn},
	} {
		if _, err := p.SetAccount(ctx, c.v, c.in); !errors.Is(err, ErrStepUpRequired) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}
