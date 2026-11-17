package repository

import (
	"context"
	"errors"
	"math/big"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// claimOrder stores a completed QR order with a held holdback.
func claimOrder(t *testing.T, s *Store) *entity.Order {
	t.Helper()
	o := qrOrder()
	o.Status = entity.StatusCompleted
	if err := insert(t, s, o); err != nil {
		t.Fatalf("insert order: %v", err)
	}
	err := s.InTx(context.Background(), func(tx *Tx) error {
		return tx.InsertHoldback(context.Background(), &entity.Holdback{OrderID: o.ID, Currency: o.Currency,
			Amount: big.NewInt(9200), ReleaseAt: time.Now().Add(30 * 24 * time.Hour)})
	})
	if err != nil {
		t.Fatalf("insert holdback: %v", err)
	}
	return o
}

func newClaim(o *entity.Order) *entity.PostReleaseClaim {
	return &entity.PostReleaseClaim{OrderID: o.ID, Currency: o.Currency, RequestedAmount: big.NewInt(5000),
		Category: "not_working", Reason: "the API returns 500 after two days", Status: entity.ClaimOpen,
		CreatedAt: time.Now().UTC().Truncate(time.Microsecond)}
}

func TestClaimRepo_InsertTwice_ReturnsDuplicate(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	o := claimOrder(t, s)
	if err := s.InTx(ctx, func(tx *Tx) error { return tx.InsertClaim(ctx, newClaim(o)) }); err != nil {
		t.Fatalf("first claim: %v", err)
	}
	err := s.InTx(ctx, func(tx *Tx) error { return tx.InsertClaim(ctx, newClaim(o)) })
	if !errors.Is(err, ErrDuplicate) {
		t.Fatalf("second claim: want ErrDuplicate, got %v", err)
	}
	got, err := s.Claim(ctx, o.ID)
	if err != nil || got.RequestedAmount.Cmp(big.NewInt(5000)) != 0 || got.Status != entity.ClaimOpen || got.ApprovedAmount != nil {
		t.Fatalf("read back: %+v %v", got, err)
	}
}

func TestClaimRepo_OpenClaim_PinsHoldback(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	o := claimOrder(t, s)
	pinned := func() bool {
		var p bool
		if err := s.InTx(ctx, func(tx *Tx) (err error) { p, err = tx.HoldbackPinned(ctx, o.ID); return }); err != nil {
			t.Fatalf("pinned: %v", err)
		}
		return p
	}
	if pinned() {
		t.Fatal("no claim yet: holdback must not be pinned")
	}
	if err := s.InTx(ctx, func(tx *Tx) error { return tx.InsertClaim(ctx, newClaim(o)) }); err != nil {
		t.Fatalf("claim: %v", err)
	}
	if !pinned() {
		t.Fatal("open claim must pin the holdback")
	}
	err := s.InTx(ctx, func(tx *Tx) error {
		c, err := tx.LockClaim(ctx, o.ID)
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		c.Status, c.ApprovedAmount, c.ResolvedAt = entity.ClaimRejected, big.NewInt(0), &now
		return tx.SaveClaim(ctx, c)
	})
	if err != nil {
		t.Fatalf("reject: %v", err)
	}
	if pinned() {
		t.Fatal("a closed claim must not pin the holdback")
	}
	if _, err := s.Claim(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown order: want ErrNotFound, got %v", err)
	}
}
