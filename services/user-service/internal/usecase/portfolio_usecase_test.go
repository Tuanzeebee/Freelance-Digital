package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type portfolioFixture struct {
	uc        *PortfolioUsecase
	profiles  *fakeProfileRepo
	portfolio *fakePortfolioRepo
	wallets   *fakeWalletRepo
	owner     *entity.Profile
	wallet    string
}

func newPortfolioFixture(t *testing.T) *portfolioFixture {
	t.Helper()
	profiles := newFakeProfileRepo()
	portfolio := &fakePortfolioRepo{}
	wallets := newFakeWalletRepo()
	fx := &portfolioFixture{profiles: profiles, portfolio: portfolio, wallets: wallets}
	fx.uc = NewPortfolioUsecase(PortfolioDeps{
		Portfolio: portfolio, Profiles: profiles, Wallets: wallets,
		Tx: fakeTx{repos: repository.Repos{Portfolio: portfolio, Profiles: profiles}},
	})

	id, _ := uuid.NewV7()
	fx.owner = &entity.Profile{ID: id, Username: "nft-holder", Visibility: entity.VisibilityPublic}
	if err := profiles.Create(context.Background(), fx.owner); err != nil {
		t.Fatalf("seed profile: %v", err)
	}
	fx.wallet = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266"
	if err := wallets.Create(context.Background(), &entity.AccountWallet{
		AccountID: id, WalletAddress: fx.wallet, ChainID: 43113,
	}); err != nil {
		t.Fatalf("seed wallet: %v", err)
	}
	return fx
}

func nftEvent(t *testing.T, from, to string) []byte {
	t.Helper()
	body, err := json.Marshal(NFTTransferredEvent{
		FromAddress: from, ToAddress: to,
		NFTContract: "0xAbCd000000000000000000000000000000000001", TokenID: "7",
		ChainID: 43113, TxHash: "0xdead", OccurredAt: time.Now().UTC(), Title: "Prova Asset #7",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return body
}

// ---- spec test 16: same token delivered twice → exactly one row ----

func TestHandleNFTTransferred_Twice_OneRow(t *testing.T) {
	fx := newPortfolioFixture(t)
	evt := nftEvent(t, "0x0000000000000000000000000000000000000000", fx.wallet)

	for i := 0; i < 2; i++ {
		if err := fx.uc.HandleNFTTransferred(context.Background(), evt); err != nil {
			t.Fatalf("delivery %d: %v", i+1, err)
		}
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 1 {
		t.Fatalf("rows = %d, want 1 (idempotent UNIQUE — spec test 16)", len(items))
	}
	if items[0].Kind != entity.PortfolioNFTOwned || items[0].TokenID != "7" {
		t.Errorf("row = %+v", items[0])
	}
	if items[0].NFTContract != "0xabcd000000000000000000000000000000000001" {
		t.Errorf("contract must be lowercased: %q", items[0].NFTContract)
	}
}

// ---- transfer OUT removes ownership ----

func TestHandleNFTTransferred_Out_RemovesRow(t *testing.T) {
	fx := newPortfolioFixture(t)
	if err := fx.uc.HandleNFTTransferred(context.Background(),
		nftEvent(t, "0x0000000000000000000000000000000000000000", fx.wallet)); err != nil {
		t.Fatalf("in: %v", err)
	}
	if err := fx.uc.HandleNFTTransferred(context.Background(),
		nftEvent(t, fx.wallet, "0x9999999999999999999999999999999999999999")); err != nil {
		t.Fatalf("out: %v", err)
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 0 {
		t.Fatalf("rows = %d, want 0 after the token left the wallet", len(items))
	}
}

// ---- transfer between two wallets of the SAME account (M01 multi-wallet)
// must keep the nft_owned row, not delete what it just inserted ----

func TestHandleNFTTransferred_BetweenOwnWallets_KeepsRow(t *testing.T) {
	fx := newPortfolioFixture(t)
	secondWallet := "0x00000000000000000000000000000000000abc"
	if err := fx.wallets.Create(context.Background(), &entity.AccountWallet{
		AccountID: fx.owner.ID, WalletAddress: secondWallet, ChainID: 43113,
	}); err != nil {
		t.Fatalf("seed second wallet: %v", err)
	}

	if err := fx.uc.HandleNFTTransferred(context.Background(),
		nftEvent(t, "0x0000000000000000000000000000000000000000", fx.wallet)); err != nil {
		t.Fatalf("in: %v", err)
	}
	if err := fx.uc.HandleNFTTransferred(context.Background(),
		nftEvent(t, fx.wallet, secondWallet)); err != nil {
		t.Fatalf("self-transfer: %v", err)
	}

	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 1 {
		t.Fatalf("rows = %d, want 1 (self-transfer between own wallets must not drop ownership)", len(items))
	}
}

// ---- unknown wallets are ignored, not errors ----

func TestHandleNFTTransferred_UnlinkedWallets_Noop(t *testing.T) {
	fx := newPortfolioFixture(t)
	evt := nftEvent(t, "0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222")
	if err := fx.uc.HandleNFTTransferred(context.Background(), evt); err != nil {
		t.Fatalf("must ack unknown wallets: %v", err)
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 0 {
		t.Fatalf("rows = %d, want 0", len(items))
	}
}

// ---- asset.listed / asset.delisted ----

func TestHandleAssetListedThenDelisted(t *testing.T) {
	fx := newPortfolioFixture(t)
	assetID, _ := uuid.NewV7()
	body, _ := json.Marshal(AssetListedEvent{AssetID: assetID, SellerID: fx.owner.ID, Title: "Logo pack"})

	// listed twice → one row (idempotent)
	for i := 0; i < 2; i++ {
		if err := fx.uc.HandleAssetListed(context.Background(), body); err != nil {
			t.Fatalf("listed %d: %v", i+1, err)
		}
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 1 || items[0].Kind != entity.PortfolioAssetListed {
		t.Fatalf("after listed: %+v, want one asset_listed row", items)
	}

	if err := fx.uc.HandleAssetDelisted(context.Background(), body); err != nil {
		t.Fatalf("delisted: %v", err)
	}
	items, _ = fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 0 {
		t.Fatalf("after delisted: %d rows, want 0", len(items))
	}
}

// ---- asset.registered ----

func TestHandleAssetRegistered_Twice_OneRowCounted(t *testing.T) {
	fx := newPortfolioFixture(t)
	assetID, _ := uuid.NewV7()
	body, _ := json.Marshal(AssetRegisteredEvent{AssetID: assetID, SellerID: fx.owner.ID, Title: "Logo pack", TxHash: "0xabc", ChainID: 43113})
	for i := 0; i < 2; i++ {
		if err := fx.uc.HandleAssetRegistered(context.Background(), body); err != nil {
			t.Fatalf("registered %d: %v", i+1, err)
		}
	}
	page, err := fx.uc.ListPortfolio(context.Background(), fx.owner.Username, fx.owner.ID, entity.PortfolioAssetRegistered, 10, 0)
	if err != nil {
		t.Fatalf("ListPortfolio: %v", err)
	}
	if len(page.Items) != 1 || page.Counts[entity.PortfolioAssetRegistered] != 1 {
		t.Fatalf("page = %+v, want one asset_registered row", page)
	}
	if it := page.Items[0]; it.TxHash != "0xabc" || it.ChainID != 43113 || it.Title != "Logo pack" {
		t.Fatalf("row = %+v", it)
	}
}

func TestHandleAssetRegistered_MissingSeller_Error(t *testing.T) {
	fx := newPortfolioFixture(t)
	assetID, _ := uuid.NewV7()
	body, _ := json.Marshal(AssetRegisteredEvent{AssetID: assetID})
	if err := fx.uc.HandleAssetRegistered(context.Background(), body); err == nil {
		t.Fatal("want an error for a missing seller_id")
	}
}

// ---- read path visibility ----

func TestListPortfolio_PrivateProfile_404ForOthers(t *testing.T) {
	fx := newPortfolioFixture(t)
	fx.owner.Visibility = entity.VisibilityPrivate
	if err := fx.profiles.Update(context.Background(), fx.owner); err != nil {
		t.Fatalf("set private: %v", err)
	}
	stranger, _ := uuid.NewV7()

	if _, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", stranger, "", 20, 0); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("stranger err = %v, want ErrProfileNotFound", err)
	}
	if _, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", fx.owner.ID, "", 20, 0); err != nil {
		t.Fatalf("owner err = %v, want nil", err)
	}
}

func TestUpsertOwnedNFT_FallbackIdempotent(t *testing.T) {
	fx := newPortfolioFixture(t)
	for i := 0; i < 3; i++ {
		if err := fx.uc.UpsertOwnedNFT(context.Background(), fx.owner.ID,
			"0xCONTRACT", "42", 43113, "Sync item", ""); err != nil {
			t.Fatalf("upsert %d: %v", i+1, err)
		}
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.owner.ID, 10, 0)
	if len(items) != 1 {
		t.Fatalf("rows = %d, want 1 (cron fallback must be idempotent)", len(items))
	}
}
