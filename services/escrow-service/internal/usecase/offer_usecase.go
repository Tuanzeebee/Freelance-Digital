package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math/big"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
)

// Catalog routing keys published by asset-service on fdasmart.events.
const (
	TopicAssetListed       = "asset.listed"
	TopicAssetPriceChanged = "asset.price_changed"
	TopicAssetDelisted     = "asset.delisted"
)

// OfferStore persists the offer projection. Upsert applies only when the
// event is newer than the stored row, so redelivery and reordering are safe.
type OfferStore interface {
	UpsertOffer(ctx context.Context, o entity.Offer) (applied bool, err error)
}

// OfferUsecase keeps the local price snapshot source (ADR-004 P2): orders
// read prices from here, never from asset-service over the network.
type OfferUsecase struct {
	store OfferStore
}

// NewOfferUsecase returns an OfferUsecase.
func NewOfferUsecase(store OfferStore) *OfferUsecase {
	return &OfferUsecase{store: store}
}

// catalogEvent is the asset-service payload (market_usecase.go listedPayload
// / delisted). price_vnd is a JSON number, price_avax_wei a decimal string.
type catalogEvent struct {
	AssetID           string  `json:"asset_id"`
	SellerID          string  `json:"seller_id"`
	AssetVersion      int     `json:"asset_version"`
	Title             string  `json:"title"`
	PriceVND          *int64  `json:"price_vnd"`
	PriceAVAXWei      *string `json:"price_avax_wei"`
	VerificationLevel string  `json:"verification_level"`
	OccurredAt        string  `json:"occurred_at"`
	// Licenses (ADR-050): each tier's price and Extended slots. Absent from
	// asset.delisted and from events published before ADR-050.
	Licenses []struct {
		Tier                string  `json:"tier"`
		PriceVND            *int64  `json:"price_vnd"`
		PriceAVAXWei        *string `json:"price_avax_wei"`
		Slots               *int    `json:"slots"`
		AttributionRequired bool    `json:"attribution_required"`
	} `json:"licenses"`
}

var catalogTiers = map[string]bool{entity.LicensePersonal: true, entity.LicenseCommercial: true, entity.LicenseExtended: true}

// ApplyListed handles asset.listed and asset.price_changed (same payload).
func (u *OfferUsecase) ApplyListed(ctx context.Context, payload []byte) error {
	return u.apply(ctx, payload, true)
}

// ApplyDelisted handles asset.delisted: the offer stops accepting new orders.
func (u *OfferUsecase) ApplyDelisted(ctx context.Context, payload []byte) error {
	return u.apply(ctx, payload, false)
}

func (u *OfferUsecase) apply(ctx context.Context, payload []byte, listed bool) error {
	o, err := parseCatalogEvent(payload, listed)
	if err != nil {
		return fmt.Errorf("OfferUsecase.apply: %w: %w", queue.ErrPermanent, err)
	}
	applied, err := u.store.UpsertOffer(ctx, o)
	if err != nil {
		return fmt.Errorf("OfferUsecase.apply: %w", err)
	}
	if !applied {
		log.Printf("offer %s: stale catalog event ignored", o.AssetID)
	}
	return nil
}

func parseCatalogEvent(payload []byte, listed bool) (entity.Offer, error) {
	var e catalogEvent
	if err := json.Unmarshal(payload, &e); err != nil {
		return entity.Offer{}, fmt.Errorf("decode: %w", err)
	}
	assetID, err1 := uuid.Parse(e.AssetID)
	sellerID, err2 := uuid.Parse(e.SellerID)
	at, err3 := time.Parse(time.RFC3339Nano, e.OccurredAt)
	if err1 != nil || err2 != nil || err3 != nil {
		return entity.Offer{}, fmt.Errorf("asset_id, seller_id and occurred_at are required")
	}
	o := entity.Offer{AssetID: assetID, SellerID: sellerID, AssetVersion: e.AssetVersion,
		Title: e.Title, VerificationLevel: e.VerificationLevel, Listed: listed, OccurredAt: at}
	if o.VerificationLevel == "" {
		o.VerificationLevel = "none"
	}
	if e.PriceVND != nil {
		if *e.PriceVND <= 0 {
			return entity.Offer{}, fmt.Errorf("price_vnd must be positive")
		}
		o.PriceVND = big.NewInt(*e.PriceVND)
	}
	if e.PriceAVAXWei != nil {
		wei, err := ParseAmount(*e.PriceAVAXWei)
		if err != nil {
			return entity.Offer{}, err
		}
		o.PriceAVAXWei = wei
	}
	if listed && o.PriceVND == nil && o.PriceAVAXWei == nil {
		return entity.Offer{}, fmt.Errorf("listed offer without any price")
	}
	seen := map[string]bool{}
	for _, l := range e.Licenses {
		if !catalogTiers[l.Tier] || seen[l.Tier] || l.PriceVND == nil || *l.PriceVND <= 0 ||
			(l.Slots != nil && (*l.Slots < 1 || *l.Slots > 10 || l.Tier != entity.LicenseExtended)) {
			return entity.Offer{}, fmt.Errorf("invalid license %q", l.Tier)
		}
		seen[l.Tier] = true
		ol := entity.OfferLicense{Tier: l.Tier, PriceVND: big.NewInt(*l.PriceVND), Slots: l.Slots,
			AttributionRequired: l.AttributionRequired}
		if l.PriceAVAXWei != nil {
			wei, err := ParseAmount(*l.PriceAVAXWei)
			if err != nil {
				return entity.Offer{}, err
			}
			ol.PriceAVAXWei = wei
		}
		o.Licenses = append(o.Licenses, ol)
	}
	return o, nil
}
