package usecase

import (
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// ADR-050 limits.
const (
	maxSlots         = 10
	maxPriorNoteRune = 500
)

var tierOrder = map[string]int{entity.LicensePersonal: 0, entity.LicenseCommercial: 1, entity.LicenseExtended: 2}

// LicenseInput is one license in PATCH /assets/:id {"licenses": [...]}.
type LicenseInput struct {
	Tier                string `json:"tier"`
	PriceVND            int64  `json:"price_vnd"`
	PriceAVAXWei        string `json:"price_avax_wei"`
	Slots               *int   `json:"slots"`
	AttributionRequired bool   `json:"attribution_required"`
	PriorLicenses       string `json:"prior_licenses"`
	PriorLicensesNote   string `json:"prior_licenses_note"`
}

// checkLicenses validates a full license set (ADR-050 D1–D3, D7.2) and
// returns it cheapest tier first, stamped with the seller's warranty time.
func checkLicenses(in []LicenseInput, warranty bool, now time.Time) ([]entity.AssetLicense, error) {
	if len(in) < 1 || len(in) > len(tierOrder) {
		return nil, &ValidationError{"licenses", "offer 1 to 3 licenses"}
	}
	if !warranty {
		return nil, &ValidationError{"rights_warranty", "confirm you own the asset or may license it"}
	}
	at := now.UTC()
	seen := map[string]bool{}
	out := make([]entity.AssetLicense, 0, len(in))
	for i, l := range in {
		field := func(name string) string { return fmt.Sprintf("licenses[%d].%s", i, name) }
		if _, ok := tierOrder[l.Tier]; !ok {
			return nil, &ValidationError{field("tier"), "must be personal, commercial or extended"}
		}
		if seen[l.Tier] {
			return nil, &ValidationError{field("tier"), "each license tier at most once"}
		}
		seen[l.Tier] = true
		if l.PriceVND < 1 || l.PriceVND > maxPriceVND {
			return nil, &ValidationError{field("price_vnd"), "must be a positive integer amount of VND"}
		}
		// Optional: only sandbox sellers set a testnet price (ADR-054).
		if l.PriceAVAXWei != "" && !weiRe.MatchString(l.PriceAVAXWei) {
			return nil, &ValidationError{field("price_avax_wei"), "must be empty or a positive integer amount of wei as a decimal string"}
		}
		extended := l.Tier == entity.LicenseExtended
		switch {
		case extended && (l.Slots == nil || *l.Slots < 1 || *l.Slots > maxSlots):
			return nil, &ValidationError{field("slots"), "extended needs 1 to 10 slots"}
		case !extended && l.Slots != nil:
			return nil, &ValidationError{field("slots"), "only extended has slots"}
		case l.AttributionRequired && l.Tier != entity.LicenseCommercial:
			return nil, &ValidationError{field("attribution_required"), "only commercial can require attribution"}
		}
		prior, note, err := checkPrior(l, extended && *l.Slots == 1)
		if err != nil {
			err.Field = field(err.Field)
			return nil, err
		}
		out = append(out, entity.AssetLicense{
			Tier: l.Tier, PriceVND: l.PriceVND, PriceAVAXWei: l.PriceAVAXWei, Slots: l.Slots,
			AttributionRequired: l.AttributionRequired, PriorLicenses: prior, PriorLicensesNote: note, WarrantyAt: &at,
		})
	}
	sort.Slice(out, func(i, j int) bool { return tierOrder[out[i].Tier] < tierOrder[out[j].Tier] })
	return out, nil
}

// checkPrior: an exclusive license must declare licenses granted outside
// Prova (ADR-050 D3); other licenses carry no declaration.
func checkPrior(l LicenseInput, exclusive bool) (*string, *string, *ValidationError) {
	note := strings.TrimSpace(l.PriorLicensesNote)
	if !exclusive {
		if l.PriorLicenses != "" || note != "" {
			return nil, nil, &ValidationError{"prior_licenses", "only an exclusive (1 slot) license declares prior licenses"}
		}
		return nil, nil, nil
	}
	switch l.PriorLicenses {
	case entity.PriorLicensesNone:
		if note != "" {
			return nil, nil, &ValidationError{"prior_licenses_note", "leave empty when there are no prior licenses"}
		}
		return &l.PriorLicenses, nil, nil
	case entity.PriorLicensesSome:
		if n := utf8.RuneCountInString(note); n < 1 || n > maxPriorNoteRune {
			return nil, nil, &ValidationError{"prior_licenses_note", "describe the prior licenses in 1-500 characters"}
		}
		return &l.PriorLicenses, &note, nil
	default:
		return nil, nil, &ValidationError{"prior_licenses", "an exclusive license must declare prior licenses: none or some"}
	}
}

// fromPrice is the asset's "from" price (ADR-050 D4): the lowest VND and
// lowest AVAX price ("" when none has one), and the tier of the lowest VND price.
func fromPrice(ls []entity.AssetLicense) (vnd int64, wei, tier string) {
	for i, l := range ls {
		if i == 0 || l.PriceVND < vnd {
			vnd, tier = l.PriceVND, l.Tier
		}
		if l.PriceAVAXWei != "" && (wei == "" || weiLess(l.PriceAVAXWei, wei)) {
			wei = l.PriceAVAXWei
		}
	}
	return vnd, wei, tier
}

// weiLess compares canonical decimal strings (no sign, no leading zeros).
func weiLess(a, b string) bool {
	if len(a) != len(b) {
		return len(a) < len(b)
	}
	return a < b
}

// eventLicenses is the license list in asset.listed / asset.price_changed:
// what escrow-service needs to price an order and count slots.
func eventLicenses(a *entity.Asset) []map[string]any {
	ls := a.EffectiveLicenses()
	out := make([]map[string]any, 0, len(ls))
	for _, l := range ls {
		var wei any // null when the license has no testnet price
		if l.PriceAVAXWei != "" {
			wei = l.PriceAVAXWei
		}
		out = append(out, map[string]any{
			"tier": l.Tier, "price_vnd": l.PriceVND, "price_avax_wei": wei,
			"slots": l.Slots, "attribution_required": l.AttributionRequired,
		})
	}
	return out
}
