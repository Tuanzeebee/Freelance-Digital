package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// memKeys is redisx.PreviewKeys in memory (same contract; the Redis code has its own test).
type memKeys struct {
	mu        sync.Mutex
	grants    map[string]redisx.PreviewGrant
	exp       map[string]time.Time
	now       func() time.Time
	revokeErr error // Redis down: RevokeAll fails and every key stays
}

func newMemKeys() *memKeys {
	return &memKeys{grants: map[string]redisx.PreviewGrant{}, exp: map[string]time.Time{}, now: time.Now}
}

func (k *memKeys) Issue(_ context.Context, g redisx.PreviewGrant, ttl time.Duration) (string, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	tok := strings.ReplaceAll(uuid.NewString()+uuid.NewString(), "-", "")[:43]
	k.grants[tok], k.exp[tok] = g, k.now().Add(ttl)
	return tok, nil
}

func (k *memKeys) Check(_ context.Context, tok string) (*redisx.PreviewGrant, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	g, ok := k.grants[tok]
	if !ok || !k.now().Before(k.exp[tok]) {
		return nil, redisx.ErrPreviewKey
	}
	return &g, nil
}

func (k *memKeys) RevokeAll(_ context.Context, id uuid.UUID) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.revokeErr != nil {
		return k.revokeErr
	}
	for tok, g := range k.grants {
		if g.PreviewID == id.String() {
			delete(k.grants, tok)
		}
	}
	return nil
}

type servingFixture struct {
	*previewJobFixture
	uc    *PreviewUsecase
	keys  *memKeys
	asset *entity.Asset
	p     *entity.Preview // READY, published, 2 approved pages
}

// newServingFixture: a listed asset with a published 2-page image preview.
func newServingFixture(t *testing.T) *servingFixture {
	t.Helper()
	f := newPreviewJobFixture(t)
	a, p := f.rendered(t, 2)
	p = f.verdict(t, p, p.Pages[0], "safe")
	p = f.verdict(t, p, p.Pages[1], "safe")
	a.SaleStatus = entity.SaleListed
	keys := newMemKeys()
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(keys, f.pipeline.store, mediaBucket)
	s := &servingFixture{previewJobFixture: f, uc: uc, keys: keys, asset: a, p: p}
	if _, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, p.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	s.p, _ = f.previews.Get(context.Background(), p.ID)
	return s
}

func (s *servingFixture) page(viewer *uuid.UUID, moderator bool, size string) error {
	tok, _, err := s.uc.Session(context.Background(), viewer, moderator, s.asset.ID, s.p.ID)
	if err != nil {
		return err
	}
	_, err = s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, size, tok)
	return err
}

func TestPublish_WrongOutputHash_409(t *testing.T) {
	f := newPreviewJobFixture(t)
	a, p := f.rendered(t, 1)
	p = f.verdict(t, p, p.Pages[0], "safe")
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, strings.Repeat("0", 64), ""); !errors.Is(err, ErrPreviewChanged) {
		t.Fatalf("err = %v", err)
	}
	if _, err := uc.Publish(context.Background(), uuid.New(), a.ID, p.ID, p.OutputHash, ""); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	got, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, p.OutputHash, "")
	if err != nil || !got.Published || got.PreviewHash != previewHashPages(got.Pages) {
		t.Fatalf("%+v %v", got, err)
	}
	if ev := f.previews.previewEvents(); ev[len(ev)-1] != PreviewActionReceipt {
		t.Fatalf("no receipt queued: %v", ev)
	}
}

func TestPublish_NotReady_409(t *testing.T) {
	f := newPreviewJobFixture(t)
	a, p := f.rendered(t, 1) // MODERATING
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, p.OutputHash, ""); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("err = %v", err)
	}
}

func TestPublish_GenericLabels_PublicGraphHasNoNames(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}})
	a.SaleStatus = entity.SaleListed
	p, _ := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, p.OutputHash, "loud"); !errors.Is(err, ErrSelectionInvalid) {
		t.Fatalf("bad labels: %v", err)
	}
	got, err := uc.Publish(context.Background(), a.OwnerID, a.ID, p.ID, p.OutputHash, entity.LabelsGeneric)
	if err != nil || got.Labels != entity.LabelsGeneric || got.PreviewHash != previewHashGraph(got.PublicGraph) {
		t.Fatalf("%+v %v", got, err)
	}
	list, _ := uc.List(context.Background(), nil, false, a.ID)
	raw, _ := json.Marshal(list)
	for _, name := range []string{"Webhook", "Postgres", "Slack"} {
		if bytes.Contains(raw, []byte(name)) {
			t.Fatalf("name %q public with generic labels: %s", name, raw)
		}
	}
	for _, secret := range plantedSecrets {
		if bytes.Contains(raw, []byte(secret)) {
			t.Fatalf("secret %q public", secret)
		}
	}
}

// TestPreviewAccess_Matrix: who sees what, by viewer × asset/preview state × resource.
func TestPreviewAccess_Matrix(t *testing.T) {
	type viewerKind string
	const (
		guest, stranger, owner, buyer, moderator viewerKind = "guest", "stranger", "owner", "buyer", "moderator"
	)
	states := map[string]func(s *servingFixture){
		"listed":   func(*servingFixture) {},
		"unlisted": func(s *servingFixture) { s.asset.SaleStatus = entity.SaleDraft },
		"frozen":   func(s *servingFixture) { s.asset.SaleStatus = entity.SalePaused },
		"unpublished": func(s *servingFixture) {
			_, _ = s.uc.Unpublish(context.Background(), s.asset.OwnerID, s.asset.ID, s.p.ID)
		},
		"disabled": func(s *servingFixture) {
			_ = s.uc.Disable(context.Background(), uuid.New(), s.asset.ID, s.p.ID, "copyright claim")
		},
		"superseded": func(s *servingFixture) {
			_, _ = s.previews.Move(context.Background(), repository.PreviewMove{ID: s.p.ID, From: []string{entity.PreviewReady}, Attempt: s.p.Attempt,
				To: entity.PreviewFailed, ErrorCode: entity.PreviewErrSuperseded})
		},
	}
	// want[state][viewer] = can open the published pages (list shows them, session + page work)
	want := map[string]map[viewerKind]bool{
		"listed":      {guest: true, stranger: true, owner: true, buyer: true, moderator: true},
		"unlisted":    {guest: false, stranger: false, owner: true, buyer: true, moderator: true},
		"frozen":      {guest: false, stranger: false, owner: true, buyer: true, moderator: true},
		"unpublished": {guest: false, stranger: false, owner: true, buyer: false, moderator: true}, // owner/mod: private review
		"disabled":    {guest: false, stranger: false, owner: false, buyer: false, moderator: false},
		"superseded":  {guest: false, stranger: false, owner: false, buyer: false, moderator: false},
	}
	for state, apply := range states {
		for _, v := range []viewerKind{guest, stranger, owner, buyer, moderator} {
			t.Run(state+"/"+string(v), func(t *testing.T) {
				s := newServingFixture(t)
				buyerID := uuid.New()
				s.repo.grants[uuid.New()] = repository.Grant{AssetID: s.asset.ID, AccountID: buyerID}
				apply(s)
				var who *uuid.UUID
				switch v {
				case stranger:
					id := uuid.New()
					who = &id
				case owner:
					who = &s.asset.OwnerID
				case buyer:
					who = &buyerID
				case moderator:
					id := uuid.New()
					who = &id
				}
				isMod := v == moderator
				list, lerr := s.uc.List(context.Background(), who, isMod, s.asset.ID)
				listed := lerr == nil && len(list.Previews) == 1 && len(list.Previews[0].Pages) > 0
				for _, size := range []string{"thumb", "lg"} {
					err := s.page(who, isMod, size)
					if got := err == nil; got != want[state][v] {
						t.Fatalf("%s page: got %v (err %v), want %v", size, got, err, want[state][v])
					}
				}
				if listed != want[state][v] {
					t.Fatalf("list: got %v (%v %+v), want %v", listed, lerr, list, want[state][v])
				}
			})
		}
	}
}

func TestPages_KeyAfterDisable_403(t *testing.T) {
	s := newServingFixture(t)
	tok, _, err := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", tok); err != nil {
		t.Fatal(err)
	}
	if err := s.uc.Disable(context.Background(), uuid.New(), s.asset.ID, s.p.ID, "nsfw report"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("err = %v", err)
	}
	if _, err := s.keys.Check(context.Background(), tok); !errors.Is(err, redisx.ErrPreviewKey) {
		t.Fatal("key not revoked")
	}
	got, _ := s.previews.Get(context.Background(), s.p.ID)
	if got.Status != entity.PreviewDisabled || got.DisabledReason != "nsfw report" || got.DisabledBy == nil || got.DisabledAt == nil || got.Published {
		t.Fatalf("%+v", got)
	}
}

func TestPages_KeyAfterUnpublish_403(t *testing.T) {
	s := newServingFixture(t)
	tok, _, _ := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	if _, err := s.uc.Unpublish(context.Background(), s.asset.OwnerID, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "thumb", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("err = %v", err)
	}
	// Publishing again does not revive the old key.
	if _, err := s.uc.Publish(context.Background(), s.asset.OwnerID, s.asset.ID, s.p.ID, s.p.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "thumb", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("old key revived: %v", err)
	}
}

func TestPages_KeyOtherPreviewOrAsset_403(t *testing.T) {
	s := newServingFixture(t)
	tok, _, _ := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	if _, err := s.uc.Page(context.Background(), s.asset.ID, uuid.New(), PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("other preview: %v", err)
	}
	if _, err := s.uc.Page(context.Background(), uuid.New(), s.p.ID, PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("other asset: %v", err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", "forged"); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("forged: %v", err)
	}
}

func TestPages_KeyOldAttempt_403(t *testing.T) {
	s := newServingFixture(t)
	tok, _, _ := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	s.previews.mu.Lock()
	s.previews.byID[s.p.ID].Attempt++
	s.previews.mu.Unlock()
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("err = %v", err)
	}
}

func TestPages_Expired_403(t *testing.T) {
	s := newServingFixture(t)
	tok, exp, _ := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	if d := time.Until(exp); d < 14*time.Minute || d > 15*time.Minute {
		t.Fatalf("ttl %v", d)
	}
	s.keys.now = func() time.Time { return time.Now().Add(16 * time.Minute) }
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("err = %v", err)
	}
}

func TestPages_PendingOrRejectedNeverPublic(t *testing.T) {
	f := newPreviewJobFixture(t)
	a, p := f.rendered(t, 2)
	a.SaleStatus = entity.SaleListed
	keys := newMemKeys()
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(keys, f.pipeline.store, mediaBucket)
	// Owner review while page 1 waits: allowed for the owner only.
	tok, _, err := uc.Session(context.Background(), &a.OwnerID, false, a.ID, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := uc.Page(context.Background(), a.ID, p.ID, PreviewPage, 1, "lg", tok); err != nil {
		t.Fatalf("owner review: %v", err)
	}
	if _, _, err := uc.Session(context.Background(), nil, false, a.ID, p.ID); err == nil {
		t.Fatal("a guest got a key for an unpublished preview")
	}
	f.verdict(t, p, p.Pages[0], "nsfw")
	if _, err := uc.Page(context.Background(), a.ID, p.ID, PreviewPage, 1, "lg", tok); err == nil {
		t.Fatal("rejected page served")
	}
}

func TestSession_LogsAccountOrGuestSession_NoIP(t *testing.T) {
	s := newServingFixture(t)
	if _, _, err := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	buyer := uuid.New()
	s.repo.grants[uuid.New()] = repository.Grant{AssetID: s.asset.ID, AccountID: buyer}
	if _, _, err := s.uc.Session(context.Background(), &buyer, false, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	if len(s.previews.viewRows) != 2 {
		t.Fatalf("%d view rows", len(s.previews.viewRows))
	}
	guestRow, buyerRow := s.previews.viewRows[0], s.previews.viewRows[1]
	if guestRow.account != nil || guestRow.guest == nil || buyerRow.account == nil || *buyerRow.account != buyer || buyerRow.guest != nil {
		t.Fatalf("%+v %+v", guestRow, buyerRow)
	}
}

func TestDisable_ReasonLength_AndModeratorOnly(t *testing.T) {
	s := newServingFixture(t)
	for _, reason := range []string{"", "abcd", strings.Repeat("x", 501)} {
		var ve *ValidationError
		if err := s.uc.Disable(context.Background(), uuid.New(), s.asset.ID, s.p.ID, reason); !errors.As(err, &ve) {
			t.Fatalf("%d chars: %v", len(reason), err)
		}
	}
	if err := s.uc.Disable(context.Background(), uuid.New(), uuid.New(), s.p.ID, "reason ok"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("wrong asset: %v", err)
	}
	if err := s.uc.Disable(context.Background(), uuid.New(), s.asset.ID, s.p.ID, strings.Repeat("y", 500)); err != nil {
		t.Fatal(err)
	}
}

func TestDelete_OwnerOnly_RevokesKeys(t *testing.T) {
	s := newServingFixture(t)
	tok, _, _ := s.uc.Session(context.Background(), nil, false, s.asset.ID, s.p.ID)
	if err := s.uc.Delete(context.Background(), uuid.New(), s.asset.ID, s.p.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	if err := s.uc.Delete(context.Background(), s.asset.OwnerID, s.asset.ID, s.p.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(context.Background(), s.asset.ID, s.p.ID, PreviewPage, 1, "lg", tok); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("err = %v", err)
	}
	got, _ := s.previews.Get(context.Background(), s.p.ID)
	if got.Status != entity.PreviewFailed || got.ErrorCode != entity.PreviewErrDeleted {
		t.Fatalf("%+v", got)
	}
}

func TestCandidates_OwnerOnly(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 2))
	a.SaleStatus = entity.SaleListed
	p, _ := f.run(t, f.preview(a, entity.PreviewImages, entity.PreviewScanning), PreviewActionScan)
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	tok, _, err := uc.Session(context.Background(), &a.OwnerID, false, a.ID, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if b, err := uc.Page(context.Background(), a.ID, p.ID, PreviewCandidate, 0, "thumb", tok); err != nil || len(b) == 0 {
		t.Fatalf("owner candidate: %v", err)
	}
	stranger := uuid.New()
	if _, _, err := uc.Session(context.Background(), &stranger, false, a.ID, p.ID); err == nil {
		t.Fatal("stranger got a key for candidates")
	}
	list, _ := uc.List(context.Background(), nil, false, a.ID)
	if len(list.Previews) != 0 {
		t.Fatalf("guest sees a selecting preview: %+v", list)
	}
	own, _ := uc.List(context.Background(), &a.OwnerID, false, a.ID)
	if len(own.Previews) != 1 || len(own.Previews[0].Candidates) != 2 || own.Previews[0].Status != entity.PreviewSelecting {
		t.Fatalf("%+v", own)
	}
}

func TestPreviewRoutes_FlagOff_404(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 1))
	uc := NewPreviewUsecase(f.repo, f.previews, false).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.List(context.Background(), &a.OwnerID, false, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("list: %v", err)
	}
	if _, _, err := uc.Session(context.Background(), nil, false, a.ID, uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("session: %v", err)
	}
	if _, err := uc.Page(context.Background(), a.ID, uuid.New(), PreviewPage, 1, "lg", "x"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("page: %v", err)
	}
	if err := uc.Disable(context.Background(), uuid.New(), a.ID, uuid.New(), "reason ok"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("disable: %v", err)
	}
}

// Redis can fail between unpublishing (DB) and revoking: a buyer's key must still not come back
// with the next publish. The grant names the publication it was issued for, not only the preview.
func TestPages_RepublishAfterFailedRevoke_OldKeyStays403(t *testing.T) {
	ctx := context.Background()
	s := newServingFixture(t)
	old, _, err := s.uc.Session(ctx, nil, false, s.asset.ID, s.p.ID)
	if err != nil {
		t.Fatal(err)
	}
	s.keys.revokeErr = errors.New("redis down")
	if _, err := s.uc.Unpublish(ctx, s.asset.OwnerID, s.asset.ID, s.p.ID); err == nil {
		t.Fatal("a failed revoke was reported as success")
	}
	s.keys.revokeErr = nil
	if _, err := s.uc.Publish(ctx, s.asset.OwnerID, s.asset.ID, s.p.ID, s.p.OutputHash, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.uc.Page(ctx, s.asset.ID, s.p.ID, PreviewPage, 1, "thumb", old); !errors.Is(err, ErrPreviewToken) {
		t.Fatalf("key of the earlier publication works again: %v", err)
	}
	fresh, _, _ := s.uc.Session(ctx, nil, false, s.asset.ID, s.p.ID)
	if _, err := s.uc.Page(ctx, s.asset.ID, s.p.ID, PreviewPage, 1, "thumb", fresh); err != nil {
		t.Fatalf("new key: %v", err)
	}
}

// Generic labels hide names (D-17 C-6), and n8n node ids are free text the seller can set to a
// step name (or worse): with generic labels the public graph numbers its nodes instead.
func TestPublish_GenericLabels_NodeIDsCarryNoNames(t *testing.T) {
	ctx := context.Background()
	f := newPreviewJobFixture(t)
	flow, _ := json.Marshal(map[string]any{
		"nodes": []any{
			map[string]any{"id": "Fetch-orders", "name": "Fetch orders", "type": "n8n-nodes-base.httpRequest", "position": []float64{0, 0}},
			map[string]any{"id": "sk_live_51Hplanted", "name": "Charge card", "type": "n8n-nodes-base.stripe", "position": []float64{300, 0}},
		},
		"connections": map[string]any{"Fetch orders": map[string]any{"main": []any{[]any{map[string]any{"node": "Charge card", "type": "main", "index": 0}}}}},
	})
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(flow)}})
	a.SaleStatus = entity.SaleListed
	p, _ := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	uc := NewPreviewUsecase(f.repo, f.previews, true).WithServing(newMemKeys(), f.pipeline.store, mediaBucket)
	if _, err := uc.Publish(ctx, a.OwnerID, a.ID, p.ID, p.OutputHash, entity.LabelsGeneric); err != nil {
		t.Fatal(err)
	}
	list, _ := uc.List(ctx, nil, false, a.ID)
	raw, _ := json.Marshal(list)
	for _, leak := range []string{"Fetch-orders", "Fetch orders", "sk_live", "Charge card"} {
		if bytes.Contains(raw, []byte(leak)) {
			t.Fatalf("%q public with generic labels: %s", leak, raw)
		}
	}
	var g Graph
	_ = json.Unmarshal(list.Previews[0].Graph, &g)
	if len(g.Nodes) != 2 || g.Nodes[0].ID != "n1" || g.Nodes[1].ID != "n2" || len(g.Edges) != 1 || g.Edges[0] != (GraphEdge{From: "n1", To: "n2"}) {
		t.Fatalf("public graph %+v", g)
	}
	// With names the seller chose to show their workflow as it is: ids stay (C-6 allowlist).
	if named := (Graph{Nodes: []GraphNode{{ID: "Fetch-orders", Name: "Fetch orders"}}}).WithLabels(entity.LabelsNames); named.Nodes[0].ID != "Fetch-orders" {
		t.Fatalf("names mode changed ids: %+v", named)
	}
}
