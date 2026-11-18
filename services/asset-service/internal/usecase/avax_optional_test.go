package usecase

import (
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// ADR-054: real listings are priced in VND only.
func TestCheckLicenses_NoAvaxPrice_Accepted(t *testing.T) {
	in := threeLicenses()
	for i := range in {
		in[i].PriceAVAXWei = ""
	}
	if _, err := checkLicenses(in, true, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestCheckLicenses_BadAvaxPrice_ValidationError(t *testing.T) {
	in := threeLicenses()
	in[0].PriceAVAXWei = "0.5"
	_, err := checkLicenses(in, true, time.Now())
	wantField(t, err, "licenses[0].price_avax_wei")
}

func TestFromPrice_SkipsLicensesWithoutAvax(t *testing.T) {
	_, wei, _ := fromPrice([]entity.AssetLicense{
		{Tier: "personal", PriceVND: 1, PriceAVAXWei: ""},
		{Tier: "commercial", PriceVND: 2, PriceAVAXWei: "900"},
		{Tier: "extended", PriceVND: 3, PriceAVAXWei: "80"},
	})
	if wei != "80" {
		t.Fatalf("wei = %q", wei)
	}
	if _, wei, _ := fromPrice([]entity.AssetLicense{{Tier: "personal", PriceVND: 1}}); wei != "" {
		t.Fatalf("no testnet price: %q", wei)
	}
}

func TestEventLicenses_NoAvax_SendsNull(t *testing.T) {
	vnd := int64(1000)
	a := &entity.Asset{License: "personal", PriceVND: &vnd}
	ls := eventLicenses(a)
	if len(ls) != 1 || ls[0]["price_avax_wei"] != nil || ls[0]["price_vnd"] != vnd {
		t.Fatalf("licenses = %+v", ls)
	}
}
