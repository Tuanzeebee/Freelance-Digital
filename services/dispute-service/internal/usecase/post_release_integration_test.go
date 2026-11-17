package usecase

import (
	"context"
	"errors"
	"math/big"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// insertPostRelease stores a post_release case directly (repository level).
func (e *env) insertPostRelease(orderID uuid.UUID, maxAmount *big.Int) (*entity.Case, error) {
	e.t.Helper()
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)
	c := &entity.Case{ID: uuid.New(), Kind: entity.KindPostRelease, Status: entity.StatusAwaitingSeller, OrderID: &orderID,
		AssetID: uuid.New(), BuyerID: ptr(uuid.New()), SellerID: uuid.New(), Category: "not_working", Currency: "VND",
		Amount: big.NewInt(5000), MaxAmount: maxAmount, CreatedAt: now, UpdatedAt: now}
	err := e.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		if c.CaseNo, err = tx.NextCaseNo(ctx, c.Kind, now); err != nil {
			return err
		}
		if c.PolicyVersion, err = tx.CurrentPolicy(ctx, now); err != nil {
			return err
		}
		return tx.InsertCase(ctx, c)
	})
	return c, err
}

func TestCaseRepo_PostRelease_RoundTripsMaxAmount(t *testing.T) {
	e := newEnv(t)
	c, err := e.insertPostRelease(uuid.New(), big.NewInt(13800))
	if err != nil {
		t.Fatal(err)
	}
	got := e.get(c.CaseNo)
	if got.Kind != entity.KindPostRelease || got.MaxAmount == nil || got.MaxAmount.Int64() != 13800 || got.Amount.Int64() != 5000 {
		t.Fatalf("case %+v", got)
	}
}

func TestCaseRepo_PostReleaseWithoutMax_Rejected(t *testing.T) {
	e := newEnv(t)
	if _, err := e.insertPostRelease(uuid.New(), nil); err == nil {
		t.Fatal("a post_release case needs its max_amount")
	}
	if _, err := e.insertPostRelease(uuid.New(), big.NewInt(4999)); err == nil {
		t.Fatal("the requested amount cannot exceed max_amount")
	}
}

func TestCaseRepo_TwoOpenCasesSameOrder_Rejected(t *testing.T) {
	e := newEnv(t)
	d := e.open()
	if _, err := e.insertPostRelease(d.orderID, big.NewInt(13800)); !errors.Is(err, repository.ErrDuplicate) {
		t.Fatalf("an order has at most one open dispute of any kind: %v", err)
	}
}
