package usecase

import (
	"context"
	"errors"
	"math/big"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// licensed lists an offer selling Personal 100.000, Commercial 250.000 and
// Extended 1.000.000 VND with the given Extended slots (ADR-050).
func (e *env) licensed(slots int) entity.Offer {
	e.t.Helper()
	wei := func(s string) *big.Int { v, _ := new(big.Int).SetString(s, 10); return v }
	o := entity.Offer{AssetID: uuid.New(), SellerID: uuid.New(), AssetVersion: 1, Title: "Kit",
		PriceVND: big.NewInt(100000), PriceAVAXWei: wei("1000"), VerificationLevel: "none", Listed: true,
		OccurredAt: time.Now().UTC(), Licenses: []entity.OfferLicense{
			{Tier: "personal", PriceVND: big.NewInt(100000), PriceAVAXWei: wei("1000")},
			{Tier: "commercial", PriceVND: big.NewInt(250000), PriceAVAXWei: wei("2500"), AttributionRequired: true},
			{Tier: "extended", PriceVND: big.NewInt(1000000), PriceAVAXWei: wei("10000"), Slots: &slots},
		}}
	if _, err := e.store.UpsertOffer(context.Background(), o); err != nil {
		e.t.Fatal(err)
	}
	return o
}

func (e *env) buy(b Viewer, assetID uuid.UUID, tier, project string) (*entity.Order, error) {
	o, _, err := e.orders.CreateOrder(context.Background(), b, OrderInput{AssetID: assetID, Method: MethodVietQR,
		License: tier, ProjectName: project, AcceptTerms: true})
	return o, err
}

func (e *env) mustBuy(b Viewer, assetID uuid.UUID, tier, project string) *entity.Order {
	e.t.Helper()
	o, err := e.buy(b, assetID, tier, project)
	if err != nil {
		e.t.Fatalf("buy %s: %v", tier, err)
	}
	return o
}

func (e *env) pay(o *entity.Order) FundResult {
	e.t.Helper()
	return e.webhook("txn-"+uuid.NewString(), o.Amount.Int64(), "TT "+o.OrderCode)
}

func TestCreateOrder_License_SnapshotsTierPriceProjectAndTerms(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(3)
	o := e.mustBuy(e.buyer(), offer.AssetID, "commercial", "  Shop A storefront  ")
	got := e.order(o.ID)
	if got.LicenseTier != "commercial" || got.Amount.Int64() != 250000 || got.ProjectName != "Shop A storefront" ||
		got.TermsVersion != LicenseTermsVersion || got.TermsAcceptedAt == nil || got.LicenseSlots != nil {
		t.Fatalf("snapshot: %+v", got)
	}
	if res := e.pay(got); res.Match != entity.MatchMatched {
		t.Fatalf("pay: %+v", res)
	}
	ev := e.outbox(o.ID, TopicPaymentCompleted)
	if len(ev) != 1 || ev[0]["license_tier"] != "commercial" || ev[0]["project_name"] != "Shop A storefront" ||
		ev[0]["terms_version"] != LicenseTermsVersion || ev[0]["terms_accepted_at"] == nil {
		t.Fatalf("payment.completed carries the license: %+v", ev)
	}
}

func TestCreateOrder_LicenseRules_ValidationError(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(3)
	for name, in := range map[string]OrderInput{
		"no terms":             {License: "personal"},
		"commercial no name":   {License: "commercial", AcceptTerms: true},
		"personal with name":   {License: "personal", ProjectName: "x", AcceptTerms: true},
		"unknown tier":         {License: "free", AcceptTerms: true},
		"control char in name": {License: "commercial", ProjectName: "a\u0000b", AcceptTerms: true},
		"name over 120":        {License: "extended", ProjectName: strings.Repeat("ạ", 121), AcceptTerms: true},
	} {
		in.AssetID, in.Method = offer.AssetID, MethodVietQR
		if _, _, err := e.orders.CreateOrder(context.Background(), e.buyer(), in); !errors.Is(err, ErrValidation) {
			t.Fatalf("%s: want ErrValidation, got %v", name, err)
		}
	}
	// The pre-ADR-050 call buys the cheapest license, without recorded terms.
	o := e.create(e.buyer(), offer.AssetID, MethodVietQR)
	if o.LicenseTier != "personal" || o.Amount.Int64() != 100000 || o.TermsVersion != "" {
		t.Fatalf("legacy call = cheapest license: %+v", o)
	}
}

func TestCreateOrder_ExtendedSlots_HeldByUnpaidUntilExpiryOrCancel(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(2)
	a, b := e.mustBuy(e.buyer(), offer.AssetID, "extended", ""), e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	third := e.buyer()
	if _, err := e.buy(third, offer.AssetID, "extended", ""); !errors.Is(err, ErrLicenseSoldOut) {
		t.Fatalf("2 slots held: want ErrLicenseSoldOut, got %v", err)
	}
	if _, err := e.buy(third, offer.AssetID, "commercial", "Other app"); err != nil {
		t.Fatalf("other tiers stay on sale: %v", err)
	}
	if res := e.pay(a); res.Match != entity.MatchMatched {
		t.Fatalf("pay a: %+v", res)
	}
	if _, err := e.orders.Cancel(context.Background(), Viewer{AccountID: b.BuyerID}, b.ID); err != nil {
		t.Fatal(err)
	}
	av, err := e.orders.Availability(context.Background(), offer.AssetID)
	if err != nil || av.Licenses[2].Tier != "extended" || *av.Licenses[2].Remaining != 1 || !av.Licenses[2].Available {
		t.Fatalf("one paid, one cancelled: 1 left, got %v %+v", err, av)
	}
	c := e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.orders SET payment_expires_at = now() - interval '1 minute'
		WHERE id = $1`, c.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.buy(e.buyer(), offer.AssetID, "extended", ""); err != nil {
		t.Fatalf("an expired unpaid order frees its slot: %v", err)
	}
}

func TestCreateOrder_Concurrent_LastSlot_OneWins(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(1)
	var wg sync.WaitGroup
	var mu sync.Mutex
	won, soldOut := 0, 0
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := e.buy(Viewer{AccountID: uuid.New()}, offer.AssetID, "extended", "")
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				won++
			case errors.Is(err, ErrLicenseSoldOut):
				soldOut++
			default:
				t.Errorf("unexpected: %v", err)
			}
		}()
	}
	wg.Wait()
	if won != 1 || soldOut != 7 {
		t.Fatalf("exactly one buyer gets the exclusive slot: won %d, sold out %d", won, soldOut)
	}
}

func TestFund_Exclusive_ClosesAssetCancelsUnpaidKeepsPriorLicenses(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(1)
	prior := e.mustBuy(e.buyer(), offer.AssetID, "personal", "")
	if res := e.pay(prior); res.Match != entity.MatchMatched {
		t.Fatalf("prior personal: %+v", res)
	}
	pending := e.mustBuy(e.buyer(), offer.AssetID, "commercial", "Late app")
	excl := e.mustBuy(e.buyer(), offer.AssetID, "extended", "Platform")
	if !excl.Exclusive() {
		t.Fatalf("1 slot = exclusive: %+v", excl)
	}
	if res := e.pay(excl); res.Match != entity.MatchMatched {
		t.Fatalf("exclusive: %+v", res)
	}
	if got := e.order(pending.ID); got.Status != entity.StatusCancelled {
		t.Fatalf("unpaid order cancelled by the exclusive sale: %s", got.Status)
	}
	if len(e.outbox(pending.ID, TopicEscrowCancelled)) != 1 {
		t.Fatal("escrow.cancelled published for it")
	}
	if got := e.order(prior.ID); got.Status != entity.StatusClaimWindow {
		t.Fatalf("not retroactive: the prior license stands, got %s", got.Status)
	}
	if res := e.pay(pending); res.Match == entity.MatchMatched || res.Match == entity.MatchLateAccepted {
		t.Fatalf("money for the cancelled order is refunded, got %+v", res)
	}
	if _, err := e.buy(e.buyer(), offer.AssetID, "personal", ""); !errors.Is(err, ErrOfferUnavailable) {
		t.Fatalf("asset closed after the exclusive sale: %v", err)
	}
	av, _ := e.orders.Availability(context.Background(), offer.AssetID)
	if !av.ExclusiveSold || av.Licenses[0].Available {
		t.Fatalf("availability: %+v", av)
	}
}

func TestFund_UnpaidOrderLockedDuringExclusiveSale_RefundedLicenseUnavailable(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(1)
	other := e.mustBuy(e.buyer(), offer.AssetID, "personal", "")
	excl := e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	// The exclusive payment lands while other's row is locked by its own
	// payment: cancelOthers skips it (SKIP LOCKED) instead of deadlocking.
	tx, err := e.pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(context.Background(), `SELECT 1 FROM escrow.orders WHERE id = $1 FOR UPDATE`, other.ID); err != nil {
		t.Fatal(err)
	}
	if res := e.pay(excl); res.Match != entity.MatchMatched {
		t.Fatalf("exclusive: %+v", res)
	}
	_ = tx.Rollback(context.Background())
	if got := e.order(other.ID); got.Status != entity.StatusAwaitingPayment {
		t.Fatalf("skipped while locked: %s", got.Status)
	}
	if res := e.pay(other); res.Match != entity.MatchLicenseUnavailable {
		t.Fatalf("its payment finds the exclusive sold: %+v", res)
	}
	if n := e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'license_unavailable'`, other.ID); n != 1 {
		t.Fatalf("refund queued: %d", n)
	}
	if got := e.order(other.ID); got.Status != entity.StatusAwaitingPayment {
		t.Fatalf("the order itself is not funded: %s", got.Status)
	}
}

func TestFund_LateExtendedPayment_SlotTaken_Refunded(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(2)
	late := e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.orders SET payment_expires_at = now() - interval '1 minute'
		WHERE id = $1`, late.ID); err != nil {
		t.Fatal(err)
	}
	e.expireAll()
	e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	e.mustBuy(e.buyer(), offer.AssetID, "extended", "")
	if res := e.pay(late); res.Match != entity.MatchLicenseUnavailable {
		t.Fatalf("both slots taken meanwhile: %+v", res)
	}
}

func TestCreateOrder_Repurchase_CommercialPerProductOthersOnce(t *testing.T) {
	e := newEnv(t)
	offer := e.licensed(3)
	b := e.buyer()
	for _, tier := range []string{"personal", "commercial"} {
		project := map[string]string{"commercial": "App one"}[tier]
		if res := e.pay(e.mustBuy(b, offer.AssetID, tier, project)); res.Match != entity.MatchMatched {
			t.Fatalf("%s: %+v", tier, res)
		}
	}
	if _, err := e.buy(b, offer.AssetID, "personal", ""); !errors.Is(err, ErrAlreadyPurchased) {
		t.Fatalf("Personal again adds nothing: %v", err)
	}
	if _, err := e.buy(b, offer.AssetID, "commercial", "App two"); err != nil {
		t.Fatalf("Commercial again for a second product: %v", err)
	}
	if _, err := e.buy(b, offer.AssetID, "extended", ""); err == nil {
		t.Fatal("an open order of another license must be paid or cancelled first")
	} else {
		var open *OrderOpenError
		if !errors.As(err, &open) {
			t.Fatalf("want OrderOpenError, got %v", err)
		}
	}
}

func TestOfferProjection_Licenses_ParsedAndKeptOnDelist(t *testing.T) {
	e := newEnv(t)
	id, seller := uuid.New(), uuid.New()
	at := time.Now().UTC()
	listed := `{"asset_id":"` + id.String() + `","seller_id":"` + seller.String() + `","asset_version":1,"title":"K",
		"price_vnd":100,"price_avax_wei":"5","occurred_at":"` + at.Format(time.RFC3339Nano) + `",
		"licenses":[{"tier":"personal","price_vnd":100,"price_avax_wei":"5","slots":null,"attribution_required":false},
		{"tier":"extended","price_vnd":900,"price_avax_wei":"50","slots":1,"attribution_required":false}]}`
	if err := NewOfferUsecase(e.store).ApplyListed(context.Background(), []byte(listed)); err != nil {
		t.Fatal(err)
	}
	delisted := `{"asset_id":"` + id.String() + `","seller_id":"` + seller.String() + `","occurred_at":"` +
		at.Add(time.Second).Format(time.RFC3339Nano) + `"}`
	if err := NewOfferUsecase(e.store).ApplyDelisted(context.Background(), []byte(delisted)); err != nil {
		t.Fatal(err)
	}
	o, err := e.store.GetOffer(context.Background(), id)
	if err != nil || o.Listed || len(o.Licenses) != 2 || o.Licenses[1].PriceVND.Int64() != 900 || *o.Licenses[1].Slots != 1 {
		t.Fatalf("licenses kept like prices on delist: %v %+v", err, o)
	}
	for _, bad := range []string{
		`[{"tier":"free","price_vnd":1}]`,
		`[{"tier":"personal","price_vnd":1,"slots":2}]`,
		`[{"tier":"extended","price_vnd":1,"slots":11}]`,
		`[{"tier":"personal","price_vnd":0}]`,
		`[{"tier":"personal","price_vnd":1},{"tier":"personal","price_vnd":2}]`,
	} {
		p := `{"asset_id":"` + uuid.NewString() + `","seller_id":"` + seller.String() + `","price_vnd":1,
			"occurred_at":"` + at.Format(time.RFC3339Nano) + `","licenses":` + bad + `}`
		if _, err := parseCatalogEvent([]byte(p), true); err == nil {
			t.Fatalf("invalid licenses accepted: %s", bad)
		}
	}
}
