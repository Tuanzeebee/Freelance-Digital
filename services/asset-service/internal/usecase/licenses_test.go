package usecase

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func threeLicenses() []LicenseInput {
	return []LicenseInput{
		{Tier: entity.LicenseExtended, PriceVND: 2_500_000, PriceAVAXWei: "90000", Slots: ptr(3)},
		{Tier: entity.LicensePersonal, PriceVND: 250_000, PriceAVAXWei: "9000"},
		{Tier: entity.LicenseCommercial, PriceVND: 625_000, PriceAVAXWei: "22000", AttributionRequired: true},
	}
}

func wantField(t *testing.T, err error, field string) {
	t.Helper()
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Field != field {
		t.Fatalf("want ValidationError on %s, got %v", field, err)
	}
}

func TestCheckLicenses_ThreeTiers_SortedAndWarranted(t *testing.T) {
	now := time.Date(2026, 11, 16, 9, 0, 0, 0, time.FixedZone("ICT", 7*3600))
	ls, err := checkLicenses(threeLicenses(), true, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(ls) != 3 || ls[0].Tier != "personal" || ls[1].Tier != "commercial" || ls[2].Tier != "extended" {
		t.Fatalf("want cheapest rights first: %+v", ls)
	}
	for _, l := range ls {
		if l.WarrantyAt == nil || !l.WarrantyAt.Equal(now) || l.WarrantyAt.Location() != time.UTC {
			t.Fatalf("warranty stamped in UTC: %+v", l)
		}
	}
	if *ls[2].Slots != 3 || !ls[1].AttributionRequired || ls[2].PriorLicenses != nil {
		t.Fatalf("fields kept, no declaration below exclusive: %+v", ls)
	}
}

func TestCheckLicenses_InvalidSets_ValidationError(t *testing.T) {
	with := func(f func([]LicenseInput) []LicenseInput) []LicenseInput { return f(threeLicenses()) }
	for name, tc := range map[string]struct {
		in    []LicenseInput
		field string
	}{
		"none":              {[]LicenseInput{}, "licenses"},
		"four":              {append(threeLicenses(), LicenseInput{Tier: "personal"}), "licenses"},
		"bad tier":          {with(func(l []LicenseInput) []LicenseInput { l[1].Tier = "free"; return l }), "licenses[1].tier"},
		"duplicate tier":    {with(func(l []LicenseInput) []LicenseInput { l[2].Tier = "personal"; return l }), "licenses[2].tier"},
		"zero vnd":          {with(func(l []LicenseInput) []LicenseInput { l[1].PriceVND = 0; return l }), "licenses[1].price_vnd"},
		"float wei":         {with(func(l []LicenseInput) []LicenseInput { l[1].PriceAVAXWei = "1.5"; return l }), "licenses[1].price_avax_wei"},
		"extended no slots": {with(func(l []LicenseInput) []LicenseInput { l[0].Slots = nil; return l }), "licenses[0].slots"},
		"11 slots":          {with(func(l []LicenseInput) []LicenseInput { l[0].Slots = ptr(11); return l }), "licenses[0].slots"},
		"0 slots":           {with(func(l []LicenseInput) []LicenseInput { l[0].Slots = ptr(0); return l }), "licenses[0].slots"},
		"personal slots":    {with(func(l []LicenseInput) []LicenseInput { l[1].Slots = ptr(2); return l }), "licenses[1].slots"},
		"attribution on extended": {with(func(l []LicenseInput) []LicenseInput {
			l[0].AttributionRequired = true
			return l
		}), "licenses[0].attribution_required"},
		"declaration on limited": {with(func(l []LicenseInput) []LicenseInput {
			l[0].PriorLicenses = "none"
			return l
		}), "licenses[0].prior_licenses"},
	} {
		_, err := checkLicenses(tc.in, true, time.Now())
		t.Run(name, func(t *testing.T) { wantField(t, err, tc.field) })
	}
}

func TestCheckLicenses_NoWarranty_ValidationError(t *testing.T) {
	_, err := checkLicenses(threeLicenses(), false, time.Now())
	wantField(t, err, "rights_warranty")
}

func TestCheckLicenses_Exclusive_RequiresPriorDeclaration(t *testing.T) {
	exclusive := func(prior, note string) []LicenseInput {
		return []LicenseInput{{Tier: "extended", PriceVND: 9_000_000, PriceAVAXWei: "1", Slots: ptr(1),
			PriorLicenses: prior, PriorLicensesNote: note}}
	}
	_, err := checkLicenses(exclusive("", ""), true, time.Now())
	wantField(t, err, "licenses[0].prior_licenses")
	_, err = checkLicenses(exclusive("none", "sold on X"), true, time.Now())
	wantField(t, err, "licenses[0].prior_licenses_note")
	_, err = checkLicenses(exclusive("some", "   "), true, time.Now())
	wantField(t, err, "licenses[0].prior_licenses_note")
	_, err = checkLicenses(exclusive("some", strings.Repeat("đ", 501)), true, time.Now())
	wantField(t, err, "licenses[0].prior_licenses_note")

	ls, err := checkLicenses(exclusive("some", "  2 personal licenses on another market, active  "), true, time.Now())
	if err != nil || *ls[0].PriorLicenses != "some" || *ls[0].PriorLicensesNote != "2 personal licenses on another market, active" {
		t.Fatalf("declared, trimmed note: %v %+v", err, ls)
	}
	ls, err = checkLicenses(exclusive("none", ""), true, time.Now())
	if err != nil || *ls[0].PriorLicenses != "none" || ls[0].PriorLicensesNote != nil {
		t.Fatalf("none, no note: %v %+v", err, ls)
	}
}

func TestFromPrice_LowestPerCurrency(t *testing.T) {
	ls := []entity.AssetLicense{
		{Tier: "personal", PriceVND: 300, PriceAVAXWei: "1000"},
		{Tier: "commercial", PriceVND: 200, PriceAVAXWei: "999"},
		{Tier: "extended", PriceVND: 900, PriceAVAXWei: "10000"},
	}
	vnd, wei, tier := fromPrice(ls)
	if vnd != 200 || wei != "999" || tier != "commercial" {
		t.Fatalf("got %d %s %s", vnd, wei, tier)
	}
	if !weiLess("999", "1000") || weiLess("1000", "999") || weiLess("5", "5") {
		t.Fatal("wei compares by length, then digits")
	}
}

func TestEffectiveLicenses_Legacy_OneLicenseFromColumns(t *testing.T) {
	vnd, wei := int64(500), "77"
	a := &entity.Asset{License: "commercial", PriceVND: &vnd, PriceAVAXWei: &wei}
	ls := a.EffectiveLicenses()
	if len(ls) != 1 || ls[0].Tier != "commercial" || ls[0].PriceVND != 500 || ls[0].PriceAVAXWei != "77" ||
		ls[0].Slots != nil || ls[0].WarrantyAt != nil {
		t.Fatalf("legacy license: %+v", ls)
	}
	if a.LicenseFor("personal") != nil || a.LicenseFor("commercial") == nil {
		t.Fatal("legacy asset offers only its license")
	}
	if got := (&entity.Asset{License: "personal"}).EffectiveLicenses(); got == nil || len(got) != 0 {
		t.Fatalf("unpriced asset sells nothing: %#v", got)
	}
	if p := a.Public(); len(p.Licenses) != 1 {
		t.Fatalf("public projection carries the licenses: %+v", p.Licenses)
	}
}

func TestUpdate_Licenses_FromPriceAndPriceChangedEvent(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := registered(repo, owner)
	vnd, wei := int64(100_000), "5000"
	a.PriceVND, a.PriceAVAXWei, a.License, a.SaleStatus = &vnd, &wei, "personal", entity.SaleListed

	in := threeLicenses()
	got, err := m.Update(context.Background(), owner, a.ID, ETag(a), Patch{Licenses: &in, RightsWarranty: true})
	if err != nil {
		t.Fatal(err)
	}
	if *got.PriceVND != 250_000 || *got.PriceAVAXWei != "9000" || got.License != "personal" || len(got.Licenses) != 3 {
		t.Fatalf("from price + rows stored: %+v", got)
	}
	var priced map[string]any
	for _, e := range repo.outbox {
		if e.RoutingKey == TopicAssetPriceChanged {
			priced = e.Payload.(map[string]any)
		}
	}
	ls, _ := priced["licenses"].([]map[string]any)
	if len(ls) != 3 || ls[2]["tier"] != "extended" || *(ls[2]["slots"].(*int)) != 3 || ls[1]["attribution_required"] != true {
		t.Fatalf("asset.price_changed carries every license: %+v", priced)
	}
	if _, ok := ls[0]["prior_licenses_note"]; ok {
		t.Fatal("event carries pricing only, not the seller's declaration")
	}
}

func TestUpdate_LegacyPriceOnLicensedAsset_ValidationError(t *testing.T) {
	m, repo, _ := marketFixture(t)
	a := registered(repo, uuid.New())
	in := threeLicenses()
	cur, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), Patch{Licenses: &in, RightsWarranty: true})
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.Update(context.Background(), a.OwnerID, a.ID, ETag(cur), Patch{PriceVND: ptr(int64(1))})
	wantField(t, err, "licenses")
	_, err = m.Update(context.Background(), a.OwnerID, a.ID, ETag(cur), Patch{Licenses: &in, RightsWarranty: true, License: ptr("personal")})
	wantField(t, err, "licenses")
	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(cur), Patch{Title: ptr("Still editable")}); err != nil {
		t.Fatalf("other fields stay editable: %v", err)
	}
}

func TestUpdate_LegacyAsset_SingleLicensePatchStillWorks(t *testing.T) {
	m, repo, _ := marketFixture(t)
	a := registered(repo, uuid.New())
	got, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), Patch{
		License: ptr("commercial"), PriceVND: ptr(int64(300_000)), PriceAVAXWei: ptr("10")})
	if err != nil || len(got.Licenses) != 0 {
		t.Fatalf("legacy patch writes columns only: %v %+v", err, got.Licenses)
	}
	if ls := got.EffectiveLicenses(); len(ls) != 1 || ls[0].Tier != "commercial" || ls[0].PriceVND != 300_000 {
		t.Fatalf("sells its single license: %+v", ls)
	}
}
