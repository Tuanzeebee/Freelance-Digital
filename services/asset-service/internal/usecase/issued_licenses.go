package usecase

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// ErrExclusiveSold: the asset's exclusive license is sold, so it never goes
// back on sale and its licenses no longer change (ADR-050 D3).
var ErrExclusiveSold = errors.New("exclusive license sold")

// crockford is Crockford base32: no I, L, O, U, so codes read aloud cleanly.
const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

// NewLicenseCode returns PRV-XXXX-XXXX-C: 40 random bits and a check symbol
// (weighted sum mod 32) that catches one mistyped or swapped symbol.
func NewLicenseCode() (string, error) {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("NewLicenseCode: %w", err)
	}
	var body [8]byte
	for i, v := range b {
		body[i] = crockford[v&31]
	}
	return "PRV-" + string(body[:4]) + "-" + string(body[4:]) + "-" + string(checkSymbol(body[:])), nil
}

func checkSymbol(body []byte) byte {
	sum := 0
	for i, c := range body {
		sum += (i + 1) * strings.IndexByte(crockford, c)
	}
	return crockford[sum%32]
}

// NormalizeLicenseCode reads a code as people type it (lower case, spaces,
// missing dashes, O for 0, I/L for 1) and returns its canonical form, or
// false when it cannot be a license code. Checked before any database read.
func NormalizeLicenseCode(in string) (string, bool) {
	s := strings.ToUpper(strings.NewReplacer("-", "", " ", "", "O", "0", "I", "1", "L", "1").Replace(strings.TrimSpace(in)))
	s = strings.TrimPrefix(s, "PRV")
	if len(s) != 9 {
		return "", false
	}
	for i := 0; i < 9; i++ {
		if strings.IndexByte(crockford, s[i]) < 0 {
			return "", false
		}
	}
	if checkSymbol([]byte(s[:8])) != s[8] {
		return "", false
	}
	return "PRV-" + s[:4] + "-" + s[4:8] + "-" + s[8:], true
}

// grantLicense builds the license a paid order grants (ADR-050 D5). Tier,
// slots, project and terms come from escrow's order snapshot; attribution
// and the exclusive declaration from the asset as it is now. An order from
// before ADR-050 (no tier) gets the asset's legacy license.
func grantLicense(a *entity.Asset, evt paymentCompleted) (*entity.IssuedLicense, error) {
	code, err := NewLicenseCode()
	if err != nil {
		return nil, err
	}
	tier := evt.LicenseTier
	if tier == "" {
		tier = a.License
	}
	l := &entity.IssuedLicense{Code: code, AssetID: a.ID, AssetVersion: evt.AssetVersion, ContentHash: a.ContentHash,
		SellerID: a.OwnerID, Tier: tier, Slots: evt.LicenseSlots, ProjectName: nonEmpty(evt.ProjectName),
		TermsVersion: nonEmpty(evt.TermsVersion), TermsAcceptedAt: evt.TermsAcceptedAt}
	if l.TermsVersion == nil || l.TermsAcceptedAt == nil {
		l.TermsVersion, l.TermsAcceptedAt = nil, nil
	}
	if tier != entity.LicenseExtended {
		l.Slots = nil
	}
	l.Exclusive = l.Slots != nil && *l.Slots == 1
	if offered := a.LicenseFor(tier); offered != nil {
		l.AttributionRequired = offered.AttributionRequired && tier == entity.LicenseCommercial
		if l.Exclusive {
			l.PriorDeclared, l.PriorNote = offered.PriorLicenses, offered.PriorLicensesNote
		}
	}
	// An exclusive license the seller stopped offering between order and
	// payment keeps PriorDeclared nil: the certificate shows "not declared"
	// rather than an invented declaration.
	return l, nil
}

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// VerifyLicense is GET /licenses/:code: anyone holding the code sees what
// it grants, never who holds it (ADR-050 D5).
func (u *CommerceUsecase) VerifyLicense(ctx context.Context, code string) (*entity.LicenseVerification, error) {
	canon, ok := NormalizeLicenseCode(code)
	if !ok {
		return nil, fmt.Errorf("CommerceUsecase.VerifyLicense: %w", repository.ErrNotFound)
	}
	l, err := u.assets.GetIssuedLicense(ctx, canon)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.VerifyLicense: %w", err)
	}
	v := l.Verification()
	return &v, nil
}

// MyLicenses lists the licenses the account bought, or as seller granted.
func (u *CommerceUsecase) MyLicenses(ctx context.Context, accountID uuid.UUID, asSeller bool) ([]entity.IssuedLicense, error) {
	ls, err := u.assets.ListIssuedLicenses(ctx, accountID, asSeller)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.MyLicenses: %w", err)
	}
	return ls, nil
}

// checkSoldLicenses keeps the promises sold Extended licenses made (ADR-050
// D3): nothing changes once an exclusive one is sold; otherwise Extended
// slots stay between the number sold and the fewest any buyer was told.
func checkSoldLicenses(sum repository.IssuedSummary, ls []entity.AssetLicense) error {
	if sum.ExclusiveSold {
		return ErrExclusiveSold
	}
	if sum.ExtendedSold == 0 {
		return nil
	}
	for i, l := range ls {
		if l.Tier != entity.LicenseExtended || l.Slots == nil {
			continue
		}
		if *l.Slots < sum.ExtendedSold || *l.Slots > sum.MinSlots {
			return &ValidationError{fmt.Sprintf("licenses[%d].slots", i),
				fmt.Sprintf("%d sold: keep between %d and %d slots", sum.ExtendedSold, sum.ExtendedSold, sum.MinSlots)}
		}
	}
	return nil
}

// exclusiveDelisted is asset.delisted for an asset an exclusive sale took off sale.
func exclusiveDelisted(a *entity.Asset, now time.Time) repository.OutboxEvent {
	return platformEvent(TopicAssetDelisted, map[string]any{"event_id": uuid.NewString(), "schema_version": 1,
		"asset_id": a.ID, "seller_id": a.OwnerID, "asset_version": a.Version, "reason": "EXCLUSIVE_SOLD",
		"occurred_at": now.UTC(), "at": now.UTC()})
}
