package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// reviewPool connects to a disposable migrated DB with a fresh buyer and seller.
func reviewPool(t *testing.T) (*pgxpool.Pool, uuid.UUID, uuid.UUID) {
	t.Helper()
	pool, buyer := onboardingPool(t)
	seller := uuid.New()
	ctx := context.Background()
	if err := NewAccountRepository(pool).Create(ctx, &entity.Account{ID: seller, Username: "s" + seller.String()[:8], Email: seller.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM review_eligibility WHERE buyer_id=$1`, buyer)
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, seller)
	})
	return pool, buyer, seller
}

func TestReviewRepository_InsertEligibility_WithAmounts_Stored(t *testing.T) {
	pool, buyer, seller := reviewPool(t)
	ctx := context.Background()
	reviews := NewReviewRepository(pool)
	now := time.Now().UTC().Truncate(time.Second)
	e := &entity.ReviewEligibility{EscrowID: uuid.New(), BuyerID: buyer, SellerID: seller, CompletedAt: now,
		ReviewDeadline: now.Add(14 * 24 * time.Hour), Currency: "VND", Amount: "300000", SellerNet: "276000"}
	if err := reviews.InsertEligibility(ctx, e); err != nil {
		t.Fatalf("InsertEligibility: %v", err)
	}
	if err := reviews.InsertEligibility(ctx, e); err != nil {
		t.Fatalf("redelivery must be a no-op: %v", err)
	}
	got, err := reviews.GetEligibilityForUpdate(ctx, e.EscrowID)
	if err != nil {
		t.Fatalf("GetEligibilityForUpdate: %v", err)
	}
	if got.BuyerID != buyer || got.SellerID != seller || got.Currency != "VND" || got.Amount != "300000" || got.SellerNet != "276000" {
		t.Fatalf("stored %+v", got)
	}
}

func TestReviewRepository_InsertEligibility_WithoutAmounts_StoredAsNull(t *testing.T) {
	pool, buyer, seller := reviewPool(t)
	ctx := context.Background()
	reviews := NewReviewRepository(pool)
	now := time.Now().UTC()
	e := &entity.ReviewEligibility{EscrowID: uuid.New(), BuyerID: buyer, SellerID: seller, CompletedAt: now,
		ReviewDeadline: now.Add(time.Hour)} // pre-amount escrow.completed event
	if err := reviews.InsertEligibility(ctx, e); err != nil {
		t.Fatalf("InsertEligibility: %v", err)
	}
	var nulls bool
	if err := pool.QueryRow(ctx, `SELECT currency IS NULL AND amount IS NULL AND seller_net IS NULL FROM review_eligibility WHERE escrow_id=$1`,
		e.EscrowID).Scan(&nulls); err != nil || !nulls {
		t.Fatalf("money columns must be NULL: %v %v", nulls, err)
	}
}
