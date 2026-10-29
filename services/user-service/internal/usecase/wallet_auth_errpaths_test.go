package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// Degraded-path coverage for the wallet flows.

func TestWalletVerify_MalformedMessage_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	_, err := fx.uc.WalletVerify(context.Background(), "not a siwe message at all", "0x00", "", SessionMeta{})
	if !errors.Is(err, ErrSIWEBadMessage) {
		t.Fatalf("want ErrSIWEBadMessage; got %v", err)
	}
}

func TestWalletVerify_EmptySignature_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)
	_, err := fx.uc.WalletVerify(context.Background(), msg, "0xdeadbeef", "", SessionMeta{})
	if !errors.Is(err, ErrSIWEBadSignature) {
		t.Fatalf("want ErrSIWEBadSignature; got %v", err)
	}
}

func TestWalletNonce_StoreDown_SurfacesError(t *testing.T) {
	fx := newAuthFixture(t)
	fx.uc.codes = &failingCodeStore{}
	if _, err := fx.uc.WalletNonce(context.Background(), addr1, 43113); err == nil {
		t.Fatal("nonce store failure must surface")
	}
}

func TestWalletLinkNonce_UnsupportedChain_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	_, err := fx.uc.WalletLinkNonce(context.Background(), uuid.New(), addr1, 999)
	if !errors.Is(err, ErrSIWEChainUnsupported) {
		t.Fatalf("want ErrSIWEChainUnsupported; got %v", err)
	}
}

func TestWalletLink_ExpiredLinkMessage_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	t0 := time.Now().UTC()
	fx.uc.now = func() time.Time { return t0 }
	msg, err := fx.uc.WalletLinkNonce(context.Background(), acct.ID, addr2, 43113)
	if err != nil {
		t.Fatalf("link nonce: %v", err)
	}
	sig := signSIWE(t, msg, key2)

	fx.uc.now = func() time.Time { return t0.Add(6 * time.Minute) } // TTL is 5m
	_, err = fx.uc.WalletLink(context.Background(), acct.ID, msg, sig, "", "", SessionMeta{})
	if !errors.Is(err, ErrSIWEExpired) {
		t.Fatalf("want ErrSIWEExpired; got %v", err)
	}
}

func TestUnlinkWallet_UnknownWallet_NotFound(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, uuid.New(), SessionMeta{}); !errors.Is(err, ErrWalletNotFound) {
		t.Fatalf("want ErrWalletNotFound; got %v", err)
	}
}

func TestUnlinkWallet_NonPrimaryWallet_NoPromotion(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	w1, err := fx.linkWallet(t, acct.ID, addr2, key2)
	if err != nil {
		t.Fatalf("link w1: %v", err)
	}
	w2, err := fx.linkWallet(t, acct.ID, addr3, key3)
	if err != nil {
		t.Fatalf("link w2: %v", err)
	}

	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, w2.ID, SessionMeta{}); err != nil {
		t.Fatalf("unlink non-primary: %v", err)
	}
	still, _ := fx.wallets.GetByID(context.Background(), w1.ID)
	if !still.IsPrimary {
		t.Fatal("primary must be untouched when removing a secondary wallet")
	}
}

func TestListWallets_EmptyAccount_OK(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	list, err := fx.uc.ListWallets(context.Background(), acct.ID)
	if err != nil || len(list) != 0 {
		t.Fatalf("want empty list; got %v err=%v", list, err)
	}
}

func TestLogSIWEConfig_WarnsOnIncomplete(t *testing.T) {
	// Constructing with empty SIWE config must not panic — just log.
	_ = NewAuthUsecase(AuthDeps{})
}

func TestWalletVerify_StatusDeleted_LooksLikeInvalidCredentials(t *testing.T) {
	fx := newAuthFixture(t)
	out := fx.walletLogin(t, addr1, key1)
	fx.accounts.accounts[out.Account.ID].Status = entity.StatusDeleted

	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)
	_, err := fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, key1), "", SessionMeta{})
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials for deleted account; got %v", err)
	}
}
