package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
)

const listedPayload = `{"event_id":"e1","schema_version":1,"asset_id":"6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c",
	"seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","title":"Landing","thumbnail_url":null,"asset_version":2,
	"price_vnd":150000,"price_avax_wei":"10000000000000000","occurred_at":"2026-09-28T10:00:00.123456Z"}`

func TestOfferUsecase_ApplyListed_StoresPricesExactly(t *testing.T) {
	store := &fakeOffers{}
	if err := NewOfferUsecase(store).ApplyListed(context.Background(), []byte(listedPayload)); err != nil {
		t.Fatal(err)
	}
	o := store.got[0]
	if !o.Listed || o.PriceVND.Int64() != 150000 || o.PriceAVAXWei.String() != "10000000000000000" ||
		o.AssetVersion != 2 || o.VerificationLevel != "none" || o.OccurredAt.Nanosecond() != 123456000 {
		t.Fatalf("offer = %+v", o)
	}
}

func TestOfferUsecase_ApplyDelisted_NoPricesMarksUnlisted(t *testing.T) {
	store := &fakeOffers{}
	payload := `{"event_id":"e2","asset_id":"6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c",
		"seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","asset_version":2,"occurred_at":"2026-09-28T11:00:00Z"}`
	if err := NewOfferUsecase(store).ApplyDelisted(context.Background(), []byte(payload)); err != nil {
		t.Fatal(err)
	}
	if store.got[0].Listed || store.got[0].PriceVND != nil {
		t.Fatalf("offer = %+v", store.got[0])
	}
}

func TestOfferUsecase_StaleEvent_AckedWithoutError(t *testing.T) {
	if err := NewOfferUsecase(&fakeOffers{stale: true}).ApplyListed(context.Background(), []byte(listedPayload)); err != nil {
		t.Fatalf("stale event must be acked, got %v", err)
	}
}

func TestOfferUsecase_BadPayload_IsPermanent(t *testing.T) {
	bad := []string{
		`not json`,
		`{"asset_id":"x","seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","occurred_at":"2026-09-28T10:00:00Z","price_vnd":1}`,
		`{"asset_id":"6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c","seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","occurred_at":"2026-09-28T10:00:00Z"}`,
		`{"asset_id":"6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c","seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","occurred_at":"2026-09-28T10:00:00Z","price_vnd":-5}`,
		`{"asset_id":"6f1c1f5e-0b0a-4c1e-9a53-0b1d2f3a4b5c","seller_id":"0e5c7b8a-1d2e-4f3a-8b9c-1a2b3c4d5e6f","occurred_at":"2026-09-28T10:00:00Z","price_vnd":1,"price_avax_wei":"1.5"}`,
	}
	for _, p := range bad {
		err := NewOfferUsecase(&fakeOffers{}).ApplyListed(context.Background(), []byte(p))
		if !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("payload %s: err = %v, want ErrPermanent", p, err)
		}
	}
}

func TestOfferUsecase_StoreFailure_IsRetryable(t *testing.T) {
	err := NewOfferUsecase(&fakeOffers{err: errFake}).ApplyListed(context.Background(), []byte(listedPayload))
	if err == nil || errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("store failure must be retryable, got %v", err)
	}
}
