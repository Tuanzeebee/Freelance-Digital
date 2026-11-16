package usecase

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func seedPortfolio(t *testing.T, fx *portfolioFixture, kind string, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		it := &entity.PortfolioItem{ID: uuid.New(), ProfileID: fx.owner.ID, Kind: kind, Title: fmt.Sprintf("%s %d", kind, i)}
		if err := fx.portfolio.Insert(context.Background(), it); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}
}

func TestListPortfolio_Kind_FiltersAndPagesWithinThatKind(t *testing.T) {
	fx := newPortfolioFixture(t)
	seedPortfolio(t, fx, entity.PortfolioAssetSold, 3)
	seedPortfolio(t, fx, entity.PortfolioNFTOwned, 5)

	page, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", uuid.Nil, entity.PortfolioNFTOwned, 2, 2)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(page.Items) != 2 {
		t.Fatalf("want 2 NFTs on the second page; got %d", len(page.Items))
	}
	for _, it := range page.Items {
		if it.Kind != entity.PortfolioNFTOwned {
			t.Fatalf("kind filter leaked %s", it.Kind)
		}
	}
	want := map[string]int{entity.PortfolioNFTOwned: 5, entity.PortfolioAssetSold: 3, entity.PortfolioAssetListed: 0, entity.PortfolioAssetRegistered: 0}
	if fmt.Sprint(page.Counts) != fmt.Sprint(want) {
		t.Fatalf("counts = %v, want %v (zero kinds included)", page.Counts, want)
	}

	all, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", uuid.Nil, "", 100, 0)
	if err != nil || len(all.Items) != 8 {
		t.Fatalf("all kinds: %d items, %v", len(all.Items), err)
	}
}

func TestListPortfolio_EmptyProfile_ReturnsEmptyItemsAndZeroCounts(t *testing.T) {
	fx := newPortfolioFixture(t)
	page, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", uuid.Nil, entity.PortfolioAssetListed, 20, 0)
	if err != nil || page.Items == nil || len(page.Items) != 0 || page.Counts[entity.PortfolioAssetListed] != 0 || len(page.Counts) != 4 {
		t.Fatalf("page = %+v, err = %v", page, err)
	}
}

func TestListPortfolio_UnknownKind_ValidationError(t *testing.T) {
	fx := newPortfolioFixture(t)
	if _, err := fx.uc.ListPortfolio(context.Background(), "nft-holder", uuid.Nil, "nft", 20, 0); !errors.Is(err, ErrValidation) {
		t.Fatalf("want ErrValidation; got %v", err)
	}
}
