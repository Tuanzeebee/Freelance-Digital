package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ADR-028: wallet_type is the reported wallet software, shown as the wallet's icon.

func (fx *authFixture) walletLoginAs(t *testing.T, address, privKey, walletType string) (*AuthOutput, error) {
	t.Helper()
	msg, err := fx.uc.WalletNonce(context.Background(), address, 43113)
	if err != nil {
		t.Fatalf("nonce: %v", err)
	}
	return fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, privKey), walletType, SessionMeta{})
}

func (fx *authFixture) walletTypeOf(t *testing.T, address string) string {
	t.Helper()
	w, err := fx.wallets.GetByAddress(context.Background(), address)
	if err != nil {
		t.Fatalf("wallet row: %v", err)
	}
	return w.WalletType
}

func TestWalletVerify_ReportedType_StoredThenFollowsLatestLogin(t *testing.T) {
	fx := newAuthFixture(t)
	if _, err := fx.walletLoginAs(t, addr1, key1, entity.WalletTypeOKX); err != nil {
		t.Fatalf("register: %v", err)
	}
	if got := fx.walletTypeOf(t, addr1); got != entity.WalletTypeOKX {
		t.Fatalf("new wallet: want okx; got %q", got)
	}
	if _, err := fx.walletLoginAs(t, addr1, key1, entity.WalletTypeCore); err != nil {
		t.Fatalf("login: %v", err)
	}
	if got := fx.walletTypeOf(t, addr1); got != entity.WalletTypeCore {
		t.Fatalf("same key opened in Core: want core; got %q", got)
	}
	if _, err := fx.walletLoginAs(t, addr1, key1, ""); err != nil {
		t.Fatalf("login: %v", err)
	}
	if got := fx.walletTypeOf(t, addr1); got != entity.WalletTypeCore {
		t.Fatalf("unknown type must keep the stored one; got %q", got)
	}
}

func TestWalletVerify_UnknownType_StoredEmpty(t *testing.T) {
	fx := newAuthFixture(t)
	fx.walletLogin(t, addr1, key1)
	if got := fx.walletTypeOf(t, addr1); got != "" {
		t.Fatalf("no reported type must not default to metamask; got %q", got)
	}
}

func TestWalletVerify_InvalidType_RejectedWithoutConsumingNonce(t *testing.T) {
	fx := newAuthFixture(t)
	for _, walletType := range []string{"phantom", entity.WalletTypeEmbedded, "MetaMask"} {
		msg, err := fx.uc.WalletNonce(context.Background(), addr1, 43113)
		if err != nil {
			t.Fatalf("nonce: %v", err)
		}
		sig := signSIWE(t, msg, key1)
		if _, err := fx.uc.WalletVerify(context.Background(), msg, sig, walletType, SessionMeta{}); !errors.Is(err, ErrWalletTypeInvalid) {
			t.Fatalf("%q: want ErrWalletTypeInvalid; got %v", walletType, err)
		}
		if _, err := fx.uc.WalletVerify(context.Background(), msg, sig, "", SessionMeta{}); err != nil {
			t.Fatalf("%q: the nonce must still be usable: %v", walletType, err)
		}
	}
}

func TestWalletLink_ReportedType_Stored(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	msg, err := fx.uc.WalletLinkNonce(context.Background(), acct.ID, addr2, 43113)
	if err != nil {
		t.Fatalf("link nonce: %v", err)
	}
	w, err := fx.uc.WalletLink(context.Background(), acct.ID, msg, signSIWE(t, msg, key2), "", entity.WalletTypeCore, SessionMeta{})
	if err != nil {
		t.Fatalf("link: %v", err)
	}
	if w.WalletType != entity.WalletTypeCore || fx.walletTypeOf(t, addr2) != entity.WalletTypeCore {
		t.Fatalf("want core; got %q", w.WalletType)
	}
	if _, err := fx.uc.WalletLink(context.Background(), acct.ID, msg, "0x00", "", "trust", SessionMeta{}); !errors.Is(err, ErrWalletTypeInvalid) {
		t.Fatalf("want ErrWalletTypeInvalid; got %v", err)
	}
}

func TestSetWalletType_OwnWalletOnly_ExpectedResult(t *testing.T) {
	fx := newAuthFixture(t)
	owner := fx.walletLogin(t, addr1, key1).Account.ID
	other := fx.walletLogin(t, addr2, key2).Account.ID
	w, err := fx.wallets.GetByAddress(context.Background(), addr1)
	if err != nil {
		t.Fatalf("wallet row: %v", err)
	}

	got, err := fx.uc.SetWalletType(context.Background(), owner, w.ID, entity.WalletTypeOKX)
	if err != nil || got.WalletType != entity.WalletTypeOKX || fx.walletTypeOf(t, addr1) != entity.WalletTypeOKX {
		t.Fatalf("owner update: got=%+v err=%v", got, err)
	}
	if _, err := fx.uc.SetWalletType(context.Background(), other, w.ID, entity.WalletTypeCore); !errors.Is(err, ErrWalletNotFound) {
		t.Fatalf("another account's wallet must look missing; got %v", err)
	}
	if fx.walletTypeOf(t, addr1) != entity.WalletTypeOKX {
		t.Fatal("another account must not change the type")
	}
	if _, err := fx.uc.SetWalletType(context.Background(), owner, uuid.New(), entity.WalletTypeCore); !errors.Is(err, ErrWalletNotFound) {
		t.Fatalf("unknown wallet: want ErrWalletNotFound; got %v", err)
	}
	for _, walletType := range []string{"", entity.WalletTypeEmbedded, "phantom"} {
		if _, err := fx.uc.SetWalletType(context.Background(), owner, w.ID, walletType); !errors.Is(err, ErrWalletTypeInvalid) {
			t.Fatalf("%q: want ErrWalletTypeInvalid; got %v", walletType, err)
		}
	}
}

func TestSetWalletType_EmbeddedWallet_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	owner := fx.registerAndVerify(t, "alice@example.com").ID
	embedded := &entity.AccountWallet{AccountID: owner, WalletAddress: addr2, WalletType: entity.WalletTypeEmbedded}
	if err := fx.wallets.Create(context.Background(), embedded); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if _, err := fx.uc.SetWalletType(context.Background(), owner, embedded.ID, entity.WalletTypeMetaMask); !errors.Is(err, ErrWalletTypeInvalid) {
		t.Fatalf("want ErrWalletTypeInvalid; got %v", err)
	}
	if got := fx.walletTypeOf(t, addr2); got != entity.WalletTypeEmbedded {
		t.Fatalf("embedded type must stay; got %q", got)
	}
}
