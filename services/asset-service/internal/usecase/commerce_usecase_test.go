package usecase

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
)

// sealedListed runs a bundle through upload → PASS → seal and marks it
// REGISTERED + LISTED, returning the commerce usecase over the same fakes.
func sealedListed(t *testing.T) (*CommerceUsecase, *pipeline, *entity.Asset, []byte) {
	t.Helper()
	p := newPipeline(t)
	data := bundle(t)
	owner := uuid.New()
	id, err := p.upload(t, owner, data, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := p.status.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	if err := p.worker.Finalize(context.Background(), job(id)); err != nil {
		t.Fatal(err)
	}
	a := p.repo.byID[id]
	now := time.Now()
	a.Status, a.SaleStatus, a.ListedAt, a.RegisteredAt = entity.StatusRegistered, entity.SaleListed, &now, &now
	a.TxHash, a.OnchainAssetID = "0xtx", "0xonchain"
	a.Attestation = []byte(`{"chain_id":43113,"contract":"0xC0ffee"}`)
	c := NewCommerceUsecase(p.repo, p.store, testBuckets, testKEK, newMemTokens(), newMemTraffic(), "https://testnet.snowtrace.io/")
	return c, p, a, data
}

func payment(t *testing.T, a *entity.Asset, buyer, order uuid.UUID, rail string) []byte {
	m := map[string]any{"event_id": uuid.NewString(), "schema_version": 1, "order_id": order.String(),
		"buyer_id": buyer.String(), "seller_id": a.OwnerID.String(), "asset_id": a.ID.String(), "asset_version": 1,
		"payment_rail": rail, "paid_at": "2026-09-27T10:00:00Z"}
	if rail == "FIAT_QR" {
		m["amount_vnd"] = 500000
	} else {
		m["amount_wei"] = "25000000000000000"
	}
	return event(t, m)
}

func TestOwnership_ProjectionFromDB(t *testing.T) {
	c, p, a, _ := sealedListed(t)
	o, err := c.Ownership(context.Background(), nil, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !o.Registered || o.ChainID != 43113 || o.Contract != "0xC0ffee" || o.OwnerWallet != a.SellerWallet ||
		o.ContentHash != "0x"+a.ContentHash || o.ExplorerTxURL != "https://testnet.snowtrace.io/tx/0xtx" {
		t.Fatalf("unexpected projection %+v", o)
	}
	a.SaleStatus = entity.SalePaused
	stranger := uuid.New()
	if _, err := c.Ownership(context.Background(), &stranger, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("unlisted to stranger: want 404, got %v", err)
	}
	a.Status = entity.StatusPassed
	if o, _ := c.Ownership(context.Background(), &a.OwnerID, a.ID); o.Registered {
		t.Fatal("not registered yet must say so")
	}
	_ = p
}

func TestGrantFromPayment_BothRailsOnceEach(t *testing.T) {
	c, p, a, _ := sealedListed(t)
	buyer, order := uuid.New(), uuid.New()
	for i := 0; i < 3; i++ { // redelivery
		if err := c.GrantFromPayment(context.Background(), payment(t, a, buyer, order, "FIAT_QR")); err != nil {
			t.Fatal(err)
		}
	}
	if len(p.repo.grants) != 1 || p.repo.grants[order].RevenueVND != 500000 {
		t.Fatalf("want exactly one grant, got %+v", p.repo.grants)
	}
	order2 := uuid.New()
	if err := c.GrantFromPayment(context.Background(), payment(t, a, buyer, order2, "ONCHAIN_WALLET")); err != nil {
		t.Fatal(err)
	}
	if g := p.repo.grants[order2]; g.RevenueWei != "25000000000000000" || g.RevenueVND != 0 {
		t.Fatalf("wallet rail must record wei only: %+v", g)
	}
	for name, body := range map[string][]byte{
		"unknown rail": payment(t, a, buyer, uuid.New(), "CASH"),
		"no amount":    event(t, map[string]any{"asset_id": a.ID.String(), "order_id": uuid.NewString(), "buyer_id": buyer.String(), "payment_rail": "FIAT_QR", "paid_at": "2026-09-27T10:00:00Z"}),
		"bad order":    event(t, map[string]any{"asset_id": a.ID.String(), "order_id": "x", "buyer_id": buyer.String(), "payment_rail": "FIAT_QR", "amount_vnd": 1, "paid_at": "2026-09-27T10:00:00Z"}),
	} {
		if err := c.GrantFromPayment(context.Background(), body); !errors.Is(err, queue.ErrPermanent) {
			t.Fatalf("%s: want permanent, got %v", name, err)
		}
	}
}

func TestRevokeFromRefund_OnlyWhenPurchaseUndone_Once(t *testing.T) {
	c, _, a, _ := sealedListed(t)
	ctx := context.Background()
	buyer, order := uuid.New(), uuid.New()
	if err := c.GrantFromPayment(ctx, payment(t, a, buyer, order, "FIAT_QR")); err != nil {
		t.Fatal(err)
	}
	refunded := func(revokes bool) []byte {
		return event(t, map[string]any{"order_id": order.String(), "reason": "amount_mismatch", "revokes_purchase": revokes})
	}
	if err := c.RevokeFromRefund(ctx, refunded(false)); err != nil {
		t.Fatal(err)
	}
	if _, err := c.IssueDownload(ctx, buyer, a.ID); err != nil {
		t.Fatalf("a refund that does not undo the purchase keeps the right: %v", err)
	}
	for i := 0; i < 2; i++ { // redelivery is a no-op
		if err := c.RevokeFromRefund(ctx, refunded(true)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := c.IssueDownload(ctx, buyer, a.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("revoked buyer: want 403, got %v", err)
	}
	if err := c.RevokeFromRefund(ctx, event(t, map[string]any{"order_id": "x", "revokes_purchase": true})); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad order id: want permanent, got %v", err)
	}
}

func TestDownload_AccessRulesTokenUsesAndDecryption(t *testing.T) {
	c, _, a, data := sealedListed(t)
	ctx := context.Background()
	buyer := uuid.New()

	if _, err := c.IssueDownload(ctx, buyer, a.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("buyer without entitlement: want 403, got %v", err)
	}
	if err := c.GrantFromPayment(ctx, payment(t, a, buyer, uuid.New(), "FIAT_QR")); err != nil {
		t.Fatal(err)
	}
	link, err := c.IssueDownload(ctx, buyer, a.ID)
	if err != nil || !strings.HasPrefix(link.URL, "/api/v1/downloads/") || link.MaxUses != 3 {
		t.Fatalf("buyer with entitlement: %v %+v", err, link)
	}
	token := strings.TrimPrefix(link.URL, "/api/v1/downloads/")
	for i := 0; i < 3; i++ {
		dl, err := c.OpenDownload(ctx, token, "203.0.113.7")
		if err != nil {
			t.Fatalf("use %d: %v", i+1, err)
		}
		var out bytes.Buffer
		if err := dl.Write(&out); err != nil || !bytes.Equal(out.Bytes(), data) {
			t.Fatalf("use %d: decrypted stream must equal the upload (%v)", i+1, err)
		}
		if !strings.HasSuffix(dl.Filename, "-v1.zip") || strings.ContainsAny(dl.Filename, `"/\ `) {
			t.Fatalf("unsafe filename %q", dl.Filename)
		}
	}
	if _, err := c.OpenDownload(ctx, token, ""); !errors.Is(err, redisx.ErrTokenGone) {
		t.Fatalf("4th use: want 410, got %v", err)
	}
	if audits := c.assets.(*fakeAssetRepo).audits; len(audits) != 3 || !strings.HasSuffix(audits[0], "|entitlement") {
		t.Fatalf("every download must be audited: %v", audits)
	}
	if _, err := c.IssueDownload(ctx, a.OwnerID, a.ID); err != nil {
		t.Fatalf("owner: %v", err)
	}

	a.SaleStatus = entity.SalePaused
	if _, err := c.IssueDownload(ctx, uuid.New(), a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("stranger on unlisted asset: want 404, got %v", err)
	}
	a.OriginalKey = ""
	if _, err := c.IssueDownload(ctx, a.OwnerID, a.ID); !errors.Is(err, ErrNotSealed) {
		t.Fatalf("unsealed: want ErrNotSealed, got %v", err)
	}
}

func TestTrackAndRollup_UniqueViewerOwnerExcludedPopularSort(t *testing.T) {
	c, p, a, _ := sealedListed(t)
	ctx := context.Background()
	for i := 0; i < 100; i++ {
		if err := c.Track(ctx, nil, "ip:1.2.3.4", a.ID, "view"); err != nil {
			t.Fatal(err)
		}
	}
	_ = c.Track(ctx, &a.OwnerID, "acct:owner", a.ID, "view") // owner: not counted
	_ = c.Track(ctx, nil, "ip:5.6.7.8", a.ID, "buy_click")
	_ = c.Track(ctx, nil, "ip:5.6.7.8", uuid.New(), "view") // unknown asset: ignored
	var ve *ValidationError
	if err := c.Track(ctx, nil, "ip:1", a.ID, "purchase"); !errors.As(err, &ve) {
		t.Fatalf("bad event: want ValidationError, got %v", err)
	}

	idx := &fakeIndex{docs: map[string]search.Doc{}}
	if err := Rollup(ctx, p.repo, c.traffic, NewSearchSync(p.repo, idx), time.Now()); err != nil {
		t.Fatal(err)
	}
	stats, err := c.Analytics(ctx, a.OwnerID, "", "", nil)
	if err != nil || len(stats) != 1 || stats[0].Views != 1 || stats[0].UniqueViewers != 1 {
		t.Fatalf("100 views by one viewer = 1 view, 1 unique; owner excluded: %+v %v", stats, err)
	}
	if a.Popularity != 11 || idx.docs[a.ID.String()].Popularity != 11 {
		t.Fatalf("popularity 1 view + 10×1 buy click = 11, pushed to search; got %d / %d", a.Popularity, idx.docs[a.ID.String()].Popularity)
	}
	if again := Rollup(ctx, p.repo, c.traffic, NewSearchSync(p.repo, idx), time.Now()); again != nil || a.Popularity != 11 {
		t.Fatal("rollup must be idempotent")
	}
	if _, err := c.Analytics(ctx, a.OwnerID, "2026-01-01", "2025-01-01", nil); !errors.As(err, &ve) {
		t.Fatal("inverted range must be rejected")
	}

	m := NewMarketUsecase(p.repo, nil, nil)
	seedListed(p.repo, 5)
	page, err := m.Browse(ctx, BrowseInput{Sort: "popular", Limit: 2})
	if err != nil || page.Items[0].ID != a.ID || page.NextCursor == "" {
		t.Fatalf("most popular first: %v %+v", err, page)
	}
	if all := browseAll(t, m, BrowseInput{Sort: "popular", Limit: 2}); len(all) != 6 {
		t.Fatalf("popular keyset: %d of 6", len(all))
	}
}

func TestModeration_ApproveRejectOnlyFromHold(t *testing.T) {
	repo := newFakeAssetRepo()
	mod := NewModerationUsecase(repo)
	mk := func() *entity.Asset {
		a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Status: entity.StatusHold, SellerWallet: regWallet,
			ContentHash: regHash, DetectionReport: []byte(`{"matches":[1]}`)}
		repo.byID[a.ID] = a
		return a
	}
	h1, h2 := mk(), mk()
	if q, _ := mod.Queue(context.Background()); len(q) != 2 || string(q[0].DetectionReport) != `{"matches":[1]}` {
		t.Fatal("queue must carry the detection evidence")
	}
	moderatorID := uuid.New()
	if a, err := mod.Decide(context.Background(), moderatorID, h1.ID, "approve", ""); err != nil || a.Status != entity.StatusPassed {
		t.Fatalf("approve: %v", err)
	}
	if last := repo.outbox[len(repo.outbox)-1]; last.RoutingKey != TopicAttestationRequested {
		t.Fatal("approval must request an attestation (asset can now register)")
	}
	var ve *ValidationError
	if _, err := mod.Decide(context.Background(), moderatorID, h2.ID, "reject", " "); !errors.As(err, &ve) {
		t.Fatal("reject needs a reason")
	}
	if a, err := mod.Decide(context.Background(), moderatorID, h2.ID, "reject", "copied from X"); err != nil ||
		a.Status != entity.StatusRejected || repo.byID[h2.ID].StatusReason != "MODERATION_REJECTED: copied from X" {
		t.Fatalf("reject: %v", err)
	}
	if !strings.Contains(repo.history[len(repo.history)-1].Detail, moderatorID.String()) {
		t.Fatal("history must name the moderator")
	}
	if _, err := mod.Decide(context.Background(), moderatorID, h1.ID, "approve", ""); !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("decision on a non-HOLD asset: want ErrInvalidTransition, got %v", err)
	}
	if _, err := mod.Decide(context.Background(), moderatorID, h1.ID, "maybe", ""); !errors.As(err, &ve) {
		t.Fatal("unknown decision")
	}
}

func TestApplyDetection_NewVersion_PassesOnlyWhenDeclared(t *testing.T) {
	uc, repo, declared := statusFixture(t, entity.StatusDetecting)
	parent := uuid.New()
	repo.byID[declared].ParentAssetID = &parent
	_ = uc.ApplyDetection(context.Background(), detection(t, declared, "NEW_VERSION"))
	if repo.status(declared) != entity.StatusPassed {
		t.Fatalf("declared new version: got %s", repo.status(declared))
	}
	undeclared := uuid.New()
	repo.byID[undeclared] = &entity.Asset{ID: undeclared, Status: entity.StatusDetecting}
	_ = uc.ApplyDetection(context.Background(), detection(t, undeclared, "NEW_VERSION"))
	if repo.status(undeclared) != entity.StatusHold {
		t.Fatalf("undeclared similarity to own work: got %s", repo.status(undeclared))
	}
}

func TestCreateDraft_ForeignParent_Forbidden(t *testing.T) {
	uc, repo, _ := newUploadFixture(t)
	other := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Status: entity.StatusRegistered}
	repo.byID[other.ID] = other
	in := validInput(uuid.New(), 1024)
	in.ParentAssetID = &other.ID
	if _, _, err := uc.CreateDraft(context.Background(), in); !errors.Is(err, ErrForbidden) {
		t.Fatalf("want ErrForbidden, got %v", err)
	}
}
