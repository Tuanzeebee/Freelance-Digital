package usecase

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

var codeRe = regexp.MustCompile(`^PRV-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]$`)

func TestNewLicenseCode_FormatAndChecksum(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 500; i++ {
		c, err := NewLicenseCode()
		if err != nil || !codeRe.MatchString(c) || seen[c] {
			t.Fatalf("code %q err %v dup %v", c, err, seen[c])
		}
		seen[c] = true
		if got, ok := NormalizeLicenseCode(c); !ok || got != c {
			t.Fatalf("round trip %q -> %q %v", c, got, ok)
		}
	}
}

func TestNormalizeLicenseCode_TypedFormsAndTypos(t *testing.T) {
	c, _ := NewLicenseCode()
	body := strings.ReplaceAll(strings.TrimPrefix(c, "PRV-"), "-", "")
	typed := strings.ToLower(body[:4] + " " + body[4:])
	if got, ok := NormalizeLicenseCode("prv" + typed); !ok || got != c {
		t.Fatalf("lower case, spaces, no dashes: %q %v", got, ok)
	}
	if got, ok := NormalizeLicenseCode("PRV-O000-0000-" + string(checkSymbol([]byte("00000000")))); !ok || !strings.HasPrefix(got, "PRV-0000") {
		t.Fatalf("O read as 0: %q %v", got, ok)
	}
	// Change one symbol: the check symbol no longer matches.
	sym := body[0]
	other := crockford[(strings.IndexByte(crockford, sym)+1)%32]
	if _, ok := NormalizeLicenseCode("PRV-" + string(other) + body[1:]); ok {
		t.Fatal("one mistyped symbol must be caught")
	}
	for _, bad := range []string{"", "PRV-", "PRV-AAAA-AAAA", "PRV-AAAA-AAAA-AA", "PRV-UUUU-UUUU-U", "'; DROP TABLE"} {
		if _, ok := NormalizeLicenseCode(bad); ok {
			t.Fatalf("accepted %q", bad)
		}
	}
}

// licensedListed is a sealed, listed asset selling three licenses.
func licensedListed(t *testing.T, slots int, prior string) (*CommerceUsecase, *pipeline, *entity.Asset) {
	t.Helper()
	c, p, a, _ := sealedListed(t)
	now := time.Now()
	ext := entity.AssetLicense{Tier: "extended", PriceVND: 9_000_000, PriceAVAXWei: "9", Slots: &slots, WarrantyAt: &now}
	if slots == 1 {
		ext.PriorLicenses = &prior
		if prior == "some" {
			note := "2 Personal on another market"
			ext.PriorLicensesNote = &note
		}
	}
	a.UpdatedAt = time.UnixMicro(now.UnixMicro()) // ETag precision, as the database stores it
	a.Licenses = []entity.AssetLicense{
		{Tier: "personal", PriceVND: 100_000, PriceAVAXWei: "1", WarrantyAt: &now},
		{Tier: "commercial", PriceVND: 250_000, PriceAVAXWei: "2", AttributionRequired: true, WarrantyAt: &now},
		ext,
	}
	return c, p, a
}

func licensedPayment(t *testing.T, a *entity.Asset, buyer, order uuid.UUID, tier string, slots *int, project string) []byte {
	m := map[string]any{"event_id": uuid.NewString(), "schema_version": 1, "order_id": order.String(),
		"buyer_id": buyer.String(), "seller_id": a.OwnerID.String(), "asset_id": a.ID.String(), "asset_version": 1,
		"payment_rail": "FIAT_QR", "amount_vnd": 250000, "paid_at": "2026-11-16T10:00:00Z",
		"license_tier": tier, "license_slots": slots, "project_name": project,
		"terms_version": "2026-11", "terms_accepted_at": "2026-11-16T09:59:00Z"}
	return event(t, m)
}

func TestGrantFromPayment_License_IssuedWithSnapshot(t *testing.T) {
	c, p, a := licensedListed(t, 3, "")
	buyer, order := uuid.New(), uuid.New()
	if err := c.GrantFromPayment(context.Background(), licensedPayment(t, a, buyer, order, "commercial", nil, "Shop A")); err != nil {
		t.Fatal(err)
	}
	l := p.repo.grants[order].License
	if l == nil || !codeRe.MatchString(l.Code) || l.Tier != "commercial" || *l.ProjectName != "Shop A" ||
		!l.AttributionRequired || *l.TermsVersion != "2026-11" || l.TermsAcceptedAt == nil || l.SellerID != a.OwnerID ||
		l.ContentHash != a.ContentHash || l.Exclusive || a.SaleStatus != entity.SaleListed {
		t.Fatalf("license snapshot: %+v", l)
	}
	v, err := c.VerifyLicense(context.Background(), strings.ToLower(l.Code))
	if err != nil || v.Status != entity.LicenseActive || v.Tier != "commercial" || *v.ProjectName != "Shop A" {
		t.Fatalf("verify: %v %+v", err, v)
	}
}

func TestGrantFromPayment_LegacyOrder_GetsAssetLicenseWithoutTerms(t *testing.T) {
	c, p, a, _ := sealedListed(t)
	a.License = "commercial"
	order := uuid.New()
	if err := c.GrantFromPayment(context.Background(), payment(t, a, uuid.New(), order, "FIAT_QR")); err != nil {
		t.Fatal(err)
	}
	l := p.repo.grants[order].License
	if l == nil || l.Tier != "commercial" || l.TermsVersion != nil || l.ProjectName != nil || l.Slots != nil {
		t.Fatalf("legacy grant: %+v", l)
	}
}

func TestGrantFromPayment_Exclusive_PausesAssetWithDeclaration(t *testing.T) {
	c, p, a := licensedListed(t, 1, "some")
	cache := &memCache{data: map[string][]byte{"k": nil}}
	c.Cache = cache
	order, one := uuid.New(), 1
	if err := c.GrantFromPayment(context.Background(), licensedPayment(t, a, uuid.New(), order, "extended", &one, "")); err != nil {
		t.Fatal(err)
	}
	l := p.repo.grants[order].License
	if !l.Exclusive || *l.PriorDeclared != "some" || *l.PriorNote != "2 Personal on another market" {
		t.Fatalf("exclusive snapshot: %+v", l)
	}
	if a.SaleStatus != entity.SalePaused {
		t.Fatalf("asset off sale, got %s", a.SaleStatus)
	}
	var delisted bool
	for _, e := range p.repo.outbox {
		if e.RoutingKey == TopicAssetDelisted && e.Payload.(map[string]any)["reason"] == "EXCLUSIVE_SOLD" {
			delisted = true
		}
	}
	if !delisted || cache.ver != 1 {
		t.Fatalf("asset.delisted + cache cleared: %v %v", delisted, cache.ver)
	}

	m := NewMarketUsecase(p.repo, &fakeSearch{}, nil)
	if _, err := m.List(context.Background(), a.OwnerID, a.ID); !errors.Is(err, ErrExclusiveSold) {
		t.Fatalf("never back on sale: %v", err)
	}
	in := threeLicenses()
	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), Patch{Licenses: &in, RightsWarranty: true}); !errors.Is(err, ErrExclusiveSold) {
		t.Fatalf("licenses frozen after an exclusive sale: %v", err)
	}
}

func TestUpdate_SoldExtended_SlotsStayBetweenSoldAndPromised(t *testing.T) {
	c, p, a := licensedListed(t, 3, "")
	three := 3
	for i := 0; i < 2; i++ {
		if err := c.GrantFromPayment(context.Background(), licensedPayment(t, a, uuid.New(), uuid.New(), "extended", &three, "")); err != nil {
			t.Fatal(err)
		}
	}
	m := NewMarketUsecase(p.repo, &fakeSearch{}, nil)
	with := func(slots int) *[]LicenseInput {
		in := threeLicenses()
		in[0].Slots = &slots
		if slots == 1 {
			in[0].PriorLicenses = "none"
		}
		return &in
	}
	for _, bad := range []int{1, 4, 10} {
		_, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), Patch{Licenses: with(bad), RightsWarranty: true})
		var ve *ValidationError
		if !errors.As(err, &ve) || !strings.HasSuffix(ve.Field, ".slots") {
			t.Fatalf("%d slots after 2 sold of 3: want ValidationError, got %v", bad, err)
		}
	}
	got, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), Patch{Licenses: with(2), RightsWarranty: true})
	if err != nil {
		t.Fatalf("2 slots (= sold) is fine: %v", err)
	}
	noExt := threeLicenses()[1:]
	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(got), Patch{Licenses: &noExt, RightsWarranty: true}); err != nil {
		t.Fatalf("stopping Extended sales is fine: %v", err)
	}
}

func TestRevokeFromRefund_RevokesLicense(t *testing.T) {
	c, p, a := licensedListed(t, 3, "")
	order := uuid.New()
	if err := c.GrantFromPayment(context.Background(), licensedPayment(t, a, uuid.New(), order, "personal", nil, "")); err != nil {
		t.Fatal(err)
	}
	if err := c.RevokeFromRefund(context.Background(), event(t, map[string]any{"order_id": order.String(), "revokes_purchase": true})); err != nil {
		t.Fatal(err)
	}
	v, err := c.VerifyLicense(context.Background(), p.repo.grants[order].License.Code)
	if err != nil || v.Status != entity.LicenseRevoked {
		t.Fatalf("revoked: %v %+v", err, v)
	}
}

func TestVerifyLicense_MalformedOrUnknown_NotFound(t *testing.T) {
	c, _, _ := licensedListed(t, 3, "")
	unknown, _ := NewLicenseCode()
	for _, code := range []string{"nope", "PRV-AAAA-AAAA-A", unknown} {
		if _, err := c.VerifyLicense(context.Background(), code); !errors.Is(err, repository.ErrNotFound) {
			t.Fatalf("%q: want ErrNotFound, got %v", code, err)
		}
	}
}

func TestCartUsecase_Add_OwnedLicense_OnlyCommercialRebuyable(t *testing.T) {
	c, p, a := licensedListed(t, 3, "")
	buyer := uuid.New()
	for _, tier := range []string{"personal", "commercial"} {
		project := map[string]string{"commercial": "App one"}[tier]
		if err := c.GrantFromPayment(context.Background(), licensedPayment(t, a, buyer, uuid.New(), tier, nil, project)); err != nil {
			t.Fatal(err)
		}
	}
	cart := NewCartUsecase(p.repo, newFakeCart())
	if _, err := cart.Add(context.Background(), buyer, a.ID, "personal"); !errors.Is(err, ErrAlreadyOwned) {
		t.Fatalf("Personal again: %v", err)
	}
	if _, err := cart.Add(context.Background(), buyer, a.ID, "commercial"); err != nil {
		t.Fatalf("Commercial for another product: %v", err)
	}
	if _, err := cart.Add(context.Background(), buyer, a.ID, "extended"); err != nil {
		t.Fatalf("upgrading to Extended: %v", err)
	}
	ls, err := c.MyLicenses(context.Background(), buyer, false)
	if err != nil || len(ls) != 2 {
		t.Fatalf("my licenses: %v %d", err, len(ls))
	}
	if ls, _ := c.MyLicenses(context.Background(), a.OwnerID, true); len(ls) != 2 {
		t.Fatalf("seller sees what it granted: %d", len(ls))
	}
}
