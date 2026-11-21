package usecase

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

const draftWallet = "0x1111111111111111111111111111111111111111"

const assetDraftJSON = `{"title":{"value":"Next.js SaaS starter với Stripe","status":"found","reason":""},
"description":{"value":"Bộ khởi đầu SaaS: đăng nhập, thanh toán, dashboard.","status":"found","reason":""},
"category":{"value":"web-app","status":"found","reason":""},
"asset_type":{"value":"source_code","status":"inferred","reason":""},
"tags":{"value":["nextjs","stripe"],"status":"found","reason":""},
"license":{"value":"extended","status":"unclear","reason":""},
"suggested_price_vnd":{"value":1500000,"status":"found","reason":""},
"missing":[],"reference_price_vnd":null}`

type draftFx struct {
	pool *pgxpool.Pool
	up   *UploadUsecase
	st   *fakeStore
	priv ed25519.PrivateKey
	kid  string
}

func newDraftFx(t *testing.T) *draftFx {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	kid := goauth.ReceiptKeyID(pub)
	repo := repository.NewAssetRepository(pool)
	st := newFakeStore()
	up := NewUploadUsecase(repo, st, Buckets{Staging: "s", Originals: "o"}, 500<<20)
	up.Drafts, up.WebBaseURL = repository.NewDraftRepository(repo), "https://provaspace.app"
	up.Receipts = &goauth.ReceiptVerifier{Keys: map[string]ed25519.PublicKey{kid: pub}, Audience: "asset-service"}
	return &draftFx{pool: pool, up: up, st: st, priv: priv, kid: kid}
}

func (fx *draftFx) receipt(t *testing.T, owner, gen uuid.UUID, output string) string {
	t.Helper()
	now := time.Now()
	s, err := goauth.SignReceipt(fx.priv, fx.kid, goauth.ReceiptClaims{SV: 1, Act: "asset_draft_fill", St: "succeeded",
		OH: goauth.OutputHash(output), RegisteredClaims: jwt.RegisteredClaims{Issuer: goauth.ReceiptIssuer,
			Audience: jwt.ClaimStrings{"asset-service"}, Subject: owner.String(), ID: gen.String(),
			IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(24 * time.Hour))}})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func (fx *draftFx) draft(t *testing.T, owner uuid.UUID) uuid.UUID {
	t.Helper()
	r, err := fx.up.CreateDraftFromGeneration(context.Background(), owner, draftWallet, fx.receipt(t, owner, uuid.New(), assetDraftJSON), assetDraftJSON)
	if err != nil {
		t.Fatal(err)
	}
	return r.DraftID
}

func sessionIn(owner uuid.UUID) CreateInput {
	return CreateInput{OwnerID: owner, Wallet: draftWallet, Title: "Next.js SaaS starter", Category: "web-app",
		AssetType: "source_code", License: "personal", Tags: []string{"nextjs"}, FileName: "starter.zip", FileSize: 20 << 20}
}

func TestAssetDraftFromGeneration_Valid_DraftNoUploadSession(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner, gen := context.Background(), uuid.New(), uuid.New()
	r, err := fx.up.CreateDraftFromGeneration(ctx, owner, draftWallet, fx.receipt(t, owner, gen, assetDraftJSON), assetDraftJSON)
	if err != nil || r.Status != entity.StatusDraft || r.URL != "https://provaspace.app/?v=dashboard&role=freelancer&tab=asset-upload&draft="+r.DraftID.String() {
		t.Fatalf("r=%+v err=%v", r, err)
	}
	a, err := repository.NewAssetRepository(fx.pool).GetByID(ctx, r.DraftID)
	if err != nil || a.Title != "Next.js SaaS starter với Stripe" || a.Category != "web-app" || a.AssetType != "source_code" ||
		len(a.Tags) != 2 || a.License != "personal" || a.PriceVND != nil || a.SellerWallet != draftWallet {
		t.Fatalf("asset=%+v err=%v", a, err)
	}
	if _, err := repository.NewAssetRepository(fx.pool).GetUploadSession(ctx, r.DraftID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("session: %v", err)
	}
	var src uuid.UUID
	_ = fx.pool.QueryRow(ctx, `SELECT source_generation_id FROM assets WHERE id=$1`, r.DraftID).Scan(&src)
	if src != gen {
		t.Fatalf("source_generation_id %v", src)
	}
}

func TestAssetDraftFromGeneration_NoWallet_WalletRequired(t *testing.T) {
	fx := newDraftFx(t)
	owner := uuid.New()
	if _, err := fx.up.CreateDraftFromGeneration(context.Background(), owner, "", fx.receipt(t, owner, uuid.New(), assetDraftJSON), assetDraftJSON); !errors.Is(err, ErrWalletRequired) {
		t.Fatal(err)
	}
}

func TestAssetDraftFromGeneration_ReceiptChecks(t *testing.T) {
	fx := newDraftFx(t)
	owner := uuid.New()
	if _, err := fx.up.CreateDraftFromGeneration(context.Background(), owner, draftWallet, fx.receipt(t, uuid.New(), uuid.New(), assetDraftJSON), assetDraftJSON); !errors.Is(err, goauth.ErrReceiptWrongAccount) {
		t.Fatalf("other account: %v", err)
	}
	if _, err := fx.up.CreateDraftFromGeneration(context.Background(), owner, draftWallet, fx.receipt(t, owner, uuid.New(), assetDraftJSON), assetDraftJSON+" "); !errors.Is(err, goauth.ErrReceiptOutputMismatch) {
		t.Fatalf("edited: %v", err)
	}
	if _, err := fx.up.CreateDraftFromGeneration(context.Background(), owner, draftWallet, fx.receipt(t, owner, uuid.New(), "nope"), "nope"); !errors.Is(err, ErrOutputInvalid) {
		t.Fatalf("not json: %v", err)
	}
}

func TestAssetDraftFromGeneration_SameGenerationTwice_409(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner, gen := context.Background(), uuid.New(), uuid.New()
	rc := fx.receipt(t, owner, gen, assetDraftJSON)
	first, err := fx.up.CreateDraftFromGeneration(ctx, owner, draftWallet, rc, assetDraftJSON)
	if err != nil {
		t.Fatal(err)
	}
	var de *DraftExistsError
	if _, err := fx.up.CreateDraftFromGeneration(ctx, owner, draftWallet, rc, assetDraftJSON); !errors.As(err, &de) || de.Existing.DraftID != first.DraftID {
		t.Fatalf("second: %v", err)
	}
}

func TestAssetDraftFromGeneration_TenConcurrent_OneDraft(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner, gen := context.Background(), uuid.New(), uuid.New()
	rc := fx.receipt(t, owner, gen, assetDraftJSON)
	var wg sync.WaitGroup
	var mu sync.Mutex
	created, exists := 0, 0
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := fx.up.CreateDraftFromGeneration(ctx, owner, draftWallet, rc, assetDraftJSON)
			var de *DraftExistsError
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				created++
			case errors.As(err, &de):
				exists++
			default:
				t.Errorf("err %v", err)
			}
		}()
	}
	wg.Wait()
	var n int
	_ = fx.pool.QueryRow(ctx, `SELECT count(*) FROM assets WHERE source_generation_id=$1`, gen).Scan(&n)
	if created != 1 || exists != 9 || n != 1 {
		t.Fatalf("created=%d exists=%d rows=%d", created, exists, n)
	}
}

func TestUploadSession_DraftWithoutFile_PlanReturned(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner := context.Background(), uuid.New()
	id := fx.draft(t, owner)
	a, plan, err := fx.up.OpenUploadSession(ctx, id, sessionIn(owner))
	if err != nil || len(plan.Parts) != 2 || a.Title != "Next.js SaaS starter" || a.Status != entity.StatusDraft {
		t.Fatalf("a=%+v plan=%+v err=%v", a, plan, err)
	}
	s, err := repository.NewAssetRepository(fx.pool).GetUploadSession(ctx, id)
	if err != nil || s.DeclaredSize != 20<<20 {
		t.Fatalf("session %+v %v", s, err)
	}
	// A retry (the first upload never finished) replaces the session and aborts the old multipart.
	if _, _, err := fx.up.OpenUploadSession(ctx, id, sessionIn(owner)); err != nil {
		t.Fatalf("retry: %v", err)
	}
	if len(fx.st.aborted) != 1 {
		t.Fatalf("aborted %v", fx.st.aborted)
	}
}

func TestUploadSession_NotOwner_404(t *testing.T) {
	fx := newDraftFx(t)
	id := fx.draft(t, uuid.New())
	other := uuid.New()
	if _, _, err := fx.up.OpenUploadSession(context.Background(), id, sessionIn(other)); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal(err)
	}
	if len(fx.st.aborted) != 1 {
		t.Fatalf("new multipart not aborted: %v", fx.st.aborted)
	}
}

func TestUploadSession_NotDraft_409(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner := context.Background(), uuid.New()
	id := fx.draft(t, owner)
	if _, err := fx.pool.Exec(ctx, `UPDATE assets SET status='PENDING' WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if _, _, err := fx.up.OpenUploadSession(ctx, id, sessionIn(owner)); !errors.Is(err, ErrInvalidState) {
		t.Fatal(err)
	}
}

func TestUploadSession_InvalidMetadataOrNoWallet_Refused(t *testing.T) {
	fx := newDraftFx(t)
	owner := uuid.New()
	id := fx.draft(t, owner)
	bad := sessionIn(owner)
	bad.FileName = "starter.rar"
	var ve *ValidationError
	if _, _, err := fx.up.OpenUploadSession(context.Background(), id, bad); !errors.As(err, &ve) {
		t.Fatalf("bad file: %v", err)
	}
	nw := sessionIn(owner)
	nw.Wallet = ""
	if _, _, err := fx.up.OpenUploadSession(context.Background(), id, nw); !errors.Is(err, ErrWalletRequired) {
		t.Fatalf("no wallet: %v", err)
	}
}

func TestUploadComplete_FilelessDraftWithoutSession_409(t *testing.T) {
	fx := newDraftFx(t)
	owner := uuid.New()
	id := fx.draft(t, owner)
	if _, err := fx.up.CompleteUpload(context.Background(), owner, id, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatal(err)
	}
}

func TestAbandonSweep_FilelessDraft_SameRulesAsBefore(t *testing.T) {
	fx := newDraftFx(t)
	ctx, owner := context.Background(), uuid.New()
	fresh, stale := fx.draft(t, owner), fx.draft(t, owner)
	if _, err := fx.pool.Exec(ctx, `UPDATE assets SET updated_at = NOW() - interval '25 hours' WHERE id=$1`, stale); err != nil {
		t.Fatal(err)
	}
	repo := repository.NewAssetRepository(fx.pool)
	w := NewWorkerUsecase(repo, fx.st, nil, Buckets{Staging: "s", Originals: "o"}, ZipLimits{}, nil)
	if err := w.Sweep(ctx, time.Now()); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[uuid.UUID]string{fresh: entity.StatusDraft, stale: entity.StatusAbandoned} {
		if a, _ := repo.GetByID(ctx, id); a.Status != want {
			t.Errorf("%s: %s want %s", id, a.Status, want)
		}
	}
}
