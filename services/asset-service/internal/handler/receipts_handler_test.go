package handler

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

// fakeReceipts serves fixed receipts to the report and the receipts route.
type fakeReceipts struct{ list []entity.Receipt }

func (f *fakeReceipts) List(context.Context, uuid.UUID) ([]entity.Receipt, error) { return f.list, nil }
func (f *fakeReceipts) ReceiptAnchors(context.Context, uuid.UUID) (map[uuid.UUID]*entity.ReceiptAnchor, error) {
	return map[uuid.UUID]*entity.ReceiptAnchor{}, nil
}
func (f *fakeReceipts) CatalogueMatches(context.Context, uuid.UUID, uuid.UUID, int64, int) (entity.CatalogueStats, error) {
	return entity.CatalogueStats{MatchedAssets: []uuid.UUID{uuid.New()}}, nil
}

// receiptsApp: a listed asset with one signed L2 receipt whose files are in the database.
func receiptsApp(t *testing.T) (*fiber.App, *entity.Asset, map[string]ed25519.PublicKey) {
	t.Helper()
	repo, a := verificationFixture()
	a.OriginalKey = "k"
	priv := ed25519.NewKeyFromSeed(make([]byte, ed25519.SeedSize))
	pub := priv.Public().(ed25519.PublicKey)
	keys := map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub}
	jws, err := evidence.Sign(priv, evidence.Claims{V: 1, JTI: uuid.NewString(), Iss: evidence.Issuer, Iat: time.Now().Unix(),
		Level: entity.LevelChecks, Subject: evidence.Subject{AssetID: a.ID.String(), Version: 1, ContentHash: a.ContentHash,
			FileRoot: strings.Repeat("cd", 32), FileCount: 11},
		Checks: []entity.Check{{ID: "archive", Status: entity.CheckPassed, Coverage: entity.CoverageFull, Checked: map[string]int64{"files": 11},
			Skipped: map[string]int64{}, NotChecked: []string{}, Evidence: "rescan", DoesNotProve: []string{"content_usefulness"}}},
		NotChecked: []string{"build"}, Runner: evidence.Runner{Name: "asset-worker", Build: "t"}})
	if err != nil {
		t.Fatal(err)
	}
	eh := evidence.EventHash(nil, jws)
	ev := &fakeReceipts{list: []entity.Receipt{{ID: uuid.New(), AssetID: a.ID, Seq: 1, Level: entity.LevelChecks,
		ContentHash: a.ContentHash, Kid: "k", JWS: jws, EventHash: eh[:], CreatedAt: time.Now()}}}
	uc := usecases(repo)
	uc.Market.SetEvidence(ev, keys, "https://testnet.snowtrace.io")
	app := fiber.New()
	NewAssetHandler(uc, nil).Register(app, goauth.InternalAuth(testSecret),
		goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	return app, a, keys
}

func get(t *testing.T, app *fiber.App, req *http.Request) (int, string) {
	t.Helper()
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestReceipts_PublicPayload_HasNoAccountIdsOrFileHashes(t *testing.T) {
	app, a, _ := receiptsApp(t)
	code, raw := get(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+a.ID.String()+"/receipts", nil))
	if code != 200 || !strings.Contains(raw, `"jws":"`) || !strings.Contains(raw, `"scheme":"`) {
		t.Fatalf("%d %s", code, raw)
	}
	fileHash := sha256.Sum256([]byte("secret file content"))
	for _, leak := range []string{a.OwnerID.String(), hex.EncodeToString(fileHash[:]), "staging/", "owner_id", "seller_id"} {
		if strings.Contains(raw, leak) {
			t.Errorf("receipts leak %q", leak)
		}
	}
	// the JWS payload itself
	var body struct {
		Data struct {
			Receipts []struct{ JWS string } `json:"receipts"`
		} `json:"data"`
	}
	_ = json.Unmarshal([]byte(raw), &body)
	payload := strings.Split(body.Data.Receipts[0].JWS, ".")[1]
	if strings.Contains(payload, a.OwnerID.String()) {
		t.Error("signed payload names the owner")
	}
}

func TestReceipts_UnlistedStranger_404(t *testing.T) {
	app, a, _ := receiptsApp(t)
	a.SaleStatus = entity.SaleDraft
	if code, _ := get(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+a.ID.String()+"/receipts", nil)); code != 404 {
		t.Fatalf("guest on an unlisted asset: %d", code)
	}
}

func TestReceiptKeys_JWKShape(t *testing.T) {
	app, _, keys := receiptsApp(t)
	code, raw := get(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/receipt-keys", nil))
	var body struct {
		Data struct {
			Keys []map[string]string `json:"keys"`
		} `json:"data"`
	}
	if code != 200 || json.Unmarshal([]byte(raw), &body) != nil || len(body.Data.Keys) != 1 {
		t.Fatalf("%d %s", code, raw)
	}
	k := body.Data.Keys[0]
	if k["kty"] != "OKP" || k["crv"] != "Ed25519" || keys[k["kid"]] == nil || k["d"] != "" {
		t.Fatalf("%v", k)
	}
}

// receipt-keys is registered before /:id: "receipt-keys" is not an asset id.
func TestRoute_ReceiptKeys_NotShadowedByID(t *testing.T) {
	app, _, _ := receiptsApp(t)
	code, raw := get(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/receipt-keys", nil))
	if code != 200 || !strings.Contains(raw, `"keys"`) {
		t.Fatalf("%d %s", code, raw)
	}
}

func TestVerificationRoute_WithReceipt_LinksIt(t *testing.T) {
	app, a, _ := receiptsApp(t)
	code, raw := get(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+a.ID.String()+"/verification", nil))
	if code != 200 || !strings.Contains(raw, `"receipt_id":"`) || !strings.Contains(raw, `"receipts":[{`) {
		t.Fatalf("%d %s", code, raw)
	}
	if strings.Contains(raw, "catalogue_matches") {
		t.Fatal("matched asset ids shown to a guest")
	}
}
