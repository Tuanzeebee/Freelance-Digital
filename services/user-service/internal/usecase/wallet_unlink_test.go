package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func (f *fakeOutboxRepo) payloads(routingKey string) []map[string]any {
	var out []map[string]any
	for _, e := range f.events {
		if e.RoutingKey != routingKey {
			continue
		}
		var m map[string]any
		_ = json.Unmarshal(e.Payload, &m)
		out = append(out, m)
	}
	return out
}

func TestUnlinkWallet_Primary_PublishesUnlinkedWithNewPrimary(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	w1, err := fx.linkWallet(t, acct.ID, addr2, key2)
	if err != nil {
		t.Fatalf("link w1: %v", err)
	}
	if _, err := fx.linkWallet(t, acct.ID, addr3, key3); err != nil {
		t.Fatalf("link w2: %v", err)
	}
	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, w1.ID, SessionMeta{}); err != nil {
		t.Fatalf("unlink: %v", err)
	}
	events := fx.outbox.payloads("auth.wallet.unlinked")
	if len(events) != 1 {
		t.Fatalf("want one auth.wallet.unlinked; got %d", len(events))
	}
	e := events[0]
	if e["account_id"] != acct.ID.String() || e["address"] != strings.ToLower(addr2) ||
		e["was_primary"] != true || e["new_primary"] != strings.ToLower(addr3) {
		t.Fatalf("payload wrong: %v", e)
	}
}

func TestUnlinkWallet_NonPrimary_PublishesUnlinkedWithoutPromotion(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, err := fx.linkWallet(t, acct.ID, addr2, key2); err != nil {
		t.Fatalf("link w1: %v", err)
	}
	w2, err := fx.linkWallet(t, acct.ID, addr3, key3)
	if err != nil {
		t.Fatalf("link w2: %v", err)
	}
	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, w2.ID, SessionMeta{}); err != nil {
		t.Fatalf("unlink: %v", err)
	}
	events := fx.outbox.payloads("auth.wallet.unlinked")
	if len(events) != 1 || events[0]["was_primary"] != false || events[0]["new_primary"] != "" {
		t.Fatalf("payload wrong: %v", events)
	}
}

func TestUnlinkWallet_EmbeddedWallet_RejectedAndKept(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	embedded := &entity.AccountWallet{AccountID: acct.ID, WalletAddress: addr2, WalletType: entity.WalletTypeEmbedded}
	if err := fx.wallets.Create(context.Background(), embedded); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if _, err := fx.linkWallet(t, acct.ID, addr3, key3); err != nil {
		t.Fatalf("link: %v", err)
	}
	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, embedded.ID, SessionMeta{}); !errors.Is(err, ErrEmbeddedWalletUnlink) {
		t.Fatalf("want ErrEmbeddedWalletUnlink; got %v", err)
	}
	if _, err := fx.wallets.GetByID(context.Background(), embedded.ID); err != nil {
		t.Fatalf("embedded wallet must remain: %v", err)
	}
	if fx.outbox.has("auth.wallet.unlinked") {
		t.Fatal("a refused unlink must not publish an event")
	}
}
