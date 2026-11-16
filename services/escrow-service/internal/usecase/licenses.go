package usecase

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// LicenseTermsVersion is the license terms a buyer accepts today (ADR-050
// D7.1). The web holds the text per version; a granted license keeps the
// version it was bought under.
const LicenseTermsVersion = "2026-11"

const maxProjectName = 120

// ErrLicenseSoldOut: every Extended slot of the asset is taken (ADR-050 D3).
var ErrLicenseSoldOut = errors.New("license sold out")

// OrderInput is POST /orders.
type OrderInput struct {
	AssetID uuid.UUID
	Method  string
	// License is the tier to buy; "" = the cheapest (API callers before
	// ADR-050), which records no accepted terms.
	License     string
	ProjectName string
	AcceptTerms bool
}

// orderLicense is the license snapshot an order is created with.
type orderLicense struct {
	Tier            string
	Slots           *int
	ProjectName     string
	TermsVersion    string
	TermsAcceptedAt *time.Time
}

// pickLicense resolves which license an order buys and checks what the
// buyer must give for it: accepted terms, and a project name for Commercial
// (one end product per license) (ADR-050 D2, D7.1).
func pickLicense(offer *entity.Offer, in OrderInput, now time.Time) (orderLicense, error) {
	var out orderLicense
	explicit := in.License != ""
	if explicit && !in.AcceptTerms {
		return out, fmt.Errorf("%w: accept_terms: accept the license terms to buy", ErrValidation)
	}
	if in.AcceptTerms {
		out.TermsVersion, out.TermsAcceptedAt = LicenseTermsVersion, &now
	}
	if len(offer.Licenses) == 0 {
		// Projected before ADR-050: one legacy license at the offer price.
		// ponytail: becomes a priced license at the asset's next catalog event.
		return out, nil
	}
	out.Tier = in.License
	if !explicit {
		out.Tier = cheapestTier(offer)
	}
	l := offer.License(out.Tier)
	if l == nil {
		return out, fmt.Errorf("%w: license: this asset does not offer that license", ErrValidation)
	}
	out.Slots = l.Slots
	if !explicit {
		return out, nil
	}
	name := strings.TrimSpace(in.ProjectName)
	switch {
	case strings.IndexFunc(name, unicode.IsControl) >= 0 || utf8.RuneCountInString(name) > maxProjectName:
		return out, fmt.Errorf("%w: project_name: at most 120 characters, no control characters", ErrValidation)
	case out.Tier == entity.LicenseCommercial && name == "":
		return out, fmt.Errorf("%w: project_name: a Commercial license covers one named end product", ErrValidation)
	case out.Tier == entity.LicensePersonal && name != "":
		return out, fmt.Errorf("%w: project_name: a Personal license names no project", ErrValidation)
	}
	out.ProjectName = name
	return out, nil
}

// cheapestTier is the license with the lowest VND price (ties: first).
func cheapestTier(offer *entity.Offer) string {
	best := offer.Licenses[0]
	for _, l := range offer.Licenses[1:] {
		if l.PriceVND != nil && (best.PriceVND == nil || l.PriceVND.Cmp(best.PriceVND) < 0) {
			best = l
		}
	}
	return best.Tier
}

// priceOn is what tier costs on rail; nil when not priced there.
func priceOn(offer *entity.Offer, tier string, rail entity.Rail) *big.Int {
	vnd, wei := offer.PriceVND, offer.PriceAVAXWei
	if tier != "" {
		l := offer.License(tier)
		if l == nil {
			return nil
		}
		vnd, wei = l.PriceVND, l.PriceAVAXWei
	}
	if rail == entity.RailOnchainWallet {
		return wei
	}
	return vnd
}

// checkLicenseFree runs inside the creating transaction: with the offer
// locked, a sold exclusive license closes the asset and Extended orders need
// a free slot (an unpaid, unexpired order holds one).
func (u *OrderUsecase) checkLicenseFree(ctx context.Context, tx *repository.Tx, o *entity.Order, now time.Time) error {
	if _, err := tx.LockOffer(ctx, o.AssetID); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return ErrOfferUnavailable
		}
		return err
	}
	st, err := tx.LicenseState(ctx, o.AssetID, uuid.Nil, now)
	if err != nil {
		return err
	}
	switch {
	case st.ExclusiveSold:
		return ErrOfferUnavailable
	case o.LicenseTier == entity.LicenseExtended && o.LicenseSlots != nil && st.ExtendedHeld >= *o.LicenseSlots:
		return ErrLicenseSoldOut
	}
	return nil
}

// licenseStillGrantable runs when a payment for o arrives: under the offer
// lock (taken after o's own row lock, the same order as cancelOthers), the
// asset's exclusive license must not be sold to someone else, and a late
// Extended payment needs a slot that nobody took meanwhile.
func licenseStillGrantable(ctx context.Context, tx *repository.Tx, o *entity.Order, now time.Time) (bool, error) {
	if _, err := tx.LockOffer(ctx, o.AssetID); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return true, nil // no projection: nothing licensed to protect
		}
		return false, err
	}
	st, err := tx.LicenseState(ctx, o.AssetID, o.ID, now)
	if err != nil {
		return false, err
	}
	if st.ExclusiveSold {
		return false, nil
	}
	late := o.Status == entity.StatusExpired
	if late && o.LicenseTier == entity.LicenseExtended && o.LicenseSlots != nil && st.ExtendedHeld >= *o.LicenseSlots {
		return false, nil
	}
	return true, nil
}

// cancelOthers closes the asset's other unpaid orders once its exclusive
// license is paid (ADR-050 D3). Rows another transaction holds (a payment
// arriving for them right now) are skipped: that payment then finds the
// exclusive license sold and is refunded.
func cancelOthers(ctx context.Context, tx *repository.Tx, o *entity.Order, now time.Time) error {
	others, err := tx.LockAwaitingForAsset(ctx, o.AssetID, o.ID)
	if err != nil {
		return err
	}
	for _, other := range others {
		if err := transition(ctx, tx, other, entity.StatusCancelled, entity.ActorSystem, nil, now); err != nil {
			return err
		}
		if err := enqueue(ctx, tx, TopicEscrowCancelled, newOrderEvent(other, now)); err != nil {
			return err
		}
	}
	return nil
}

// LicenseAvailability is GET /offers/:asset_id/licenses (public): what can
// still be bought, without any buyer data.
type LicenseAvailability struct {
	AssetID       uuid.UUID          `json:"asset_id"`
	Listed        bool               `json:"listed"`
	ExclusiveSold bool               `json:"exclusive_sold"`
	Licenses      []TierAvailability `json:"licenses"`
}

// TierAvailability is one license of an offer.
type TierAvailability struct {
	Tier      string `json:"tier"`
	Slots     *int   `json:"slots"`     // extended only
	Remaining *int   `json:"remaining"` // extended only: slots not held by a paid or unexpired unpaid order
	Available bool   `json:"available"`
}

// Availability reports an offer's licenses and remaining Extended slots.
func (u *OrderUsecase) Availability(ctx context.Context, assetID uuid.UUID) (*LicenseAvailability, error) {
	offer, err := u.store.GetOffer(ctx, assetID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Availability: %w", err)
	}
	st, err := u.store.LicenseState(ctx, assetID, u.now().UTC())
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Availability: %w", err)
	}
	out := &LicenseAvailability{AssetID: assetID, Listed: offer.Listed, ExclusiveSold: st.ExclusiveSold,
		Licenses: []TierAvailability{}}
	open := offer.Listed && !st.ExclusiveSold
	for _, l := range offer.Licenses {
		t := TierAvailability{Tier: l.Tier, Slots: l.Slots, Available: open}
		if l.Slots != nil {
			left := max(*l.Slots-st.ExtendedHeld, 0)
			t.Remaining, t.Available = &left, open && left > 0
		}
		out.Licenses = append(out.Licenses, t)
	}
	return out, nil
}
