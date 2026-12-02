package usecase

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// receiptsFixture: a sealed asset with its L1 + L2 receipts, anchored, and a MarketUsecase reading them.
func receiptsFixture(t *testing.T) (*evidenceFixture, *MarketUsecase, *entity.Asset) {
	t.Helper()
	f, an, id := anchorFixture(t)
	if _, err := an.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	b := f.repo.batches[0].b
	if err := an.ApplyConfirmed(context.Background(), confirmed(b, b.MerkleRoot)); err != nil {
		t.Fatal(err)
	}
	m := NewMarketUsecase(f.pipeline.repo, nil, nil)
	m.SetEvidence(f.repo, f.keys, "https://testnet.snowtrace.io/")
	return f, m, f.pipeline.repo.byID[id]
}

func TestVerification_WithReceipts_UsesThemAndLinksReceiptID(t *testing.T) {
	f, m, a := receiptsFixture(t)
	v, err := m.Verification(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if v.EvidenceStatus != "available" || len(v.FileRoot) != 64 || len(v.Receipts) != 2 || len(v.Checks) != 6 {
		t.Fatalf("status %s root %q receipts %d checks %d", v.EvidenceStatus, v.FileRoot, len(v.Receipts), len(v.Checks))
	}
	ids := map[string]string{}
	for _, r := range f.repo.receipts[a.ID] {
		ids[r.Level] = r.ID.String()
	}
	for _, c := range v.Checks {
		want := ids[entity.LevelChecks]
		if c.ID == "integrity" {
			want = ids[entity.LevelIntegrity]
		}
		if c.ReceiptID != want || c.Legacy {
			t.Errorf("%s: receipt %q (want %q), legacy %v", c.ID, c.ReceiptID, want, c.Legacy)
		}
	}
	if in := checkByID(t, v, "integrity"); in.Status != entity.CheckPassed || in.Coverage != entity.CoverageFull {
		t.Fatalf("integrity %+v", in)
	}
	for _, r := range v.Receipts {
		if r.AnchorStatus != "anchored" || !strings.HasPrefix(r.TxHash, "0x") {
			t.Fatalf("receipt summary %+v", r)
		}
	}
}

func TestVerification_FlagOff_SameAsPartA(t *testing.T) {
	_, m, a := receiptsFixture(t)
	off := NewMarketUsecase(m.assets, nil, nil)
	v, err := off.Verification(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if v.EvidenceStatus != "unavailable" || v.FileRoot != "" || len(v.Receipts) != 0 {
		t.Fatalf("%+v", v)
	}
	for _, c := range v.Checks {
		if c.ReceiptID != "" {
			t.Fatalf("%s carries a receipt with evidence off", c.ID)
		}
	}
	if in := checkByID(t, v, "integrity"); in.Status != entity.CheckNotRun {
		t.Fatalf("integrity without receipts: %+v", in)
	}
}

func TestVerification_SealedWithoutReceipts_Pending(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	m := NewMarketUsecase(f.pipeline.repo, nil, nil)
	m.SetEvidence(f.repo, f.keys, "")
	a := f.pipeline.repo.byID[id]
	v, err := m.Verification(context.Background(), &a.OwnerID, false, id)
	if err != nil || v.EvidenceStatus != "pending" {
		t.Fatalf("%v %+v", err, v)
	}
}

func TestVerification_FailedIntegrity_ShownNotHidden(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	f.sealAs(t, id, makeZip(t, [][2]string{{"README.md", "# Other"}}, time.Time{}))
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	m := NewMarketUsecase(f.pipeline.repo, nil, nil)
	m.SetEvidence(f.repo, f.keys, "")
	a := f.pipeline.repo.byID[id]
	v, err := m.Verification(context.Background(), &a.OwnerID, false, id)
	if err != nil {
		t.Fatal(err)
	}
	if in := checkByID(t, v, "integrity"); in.Status != entity.CheckFailed || in.ReceiptID == "" {
		t.Fatalf("integrity %+v", in)
	}
	if v.EvidenceStatus != "available" {
		t.Fatalf("a failed L1 is evidence too: %s", v.EvidenceStatus)
	}
}

// A row whose signature does not verify (wrong key, edited in the database) is never used.
func TestVerification_UnverifiableReceipt_Ignored(t *testing.T) {
	f, m, a := receiptsFixture(t)
	_, other, _ := ed25519.GenerateKey(rand.Reader)
	pub := other.Public().(ed25519.PublicKey)
	m.SetEvidence(f.repo, map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub}, "")
	v, err := m.Verification(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if in := checkByID(t, v, "integrity"); in.ReceiptID != "" || in.Status == entity.CheckPassed {
		t.Fatalf("unverifiable receipt used: %+v", in)
	}
	if v.EvidenceStatus == "available" {
		t.Fatal("unverifiable receipts reported as available")
	}
}

// Receipts of an earlier bundle hash say nothing about the current one.
func TestVerification_ReceiptOfOtherHash_Ignored(t *testing.T) {
	f, m, a := receiptsFixture(t)
	f.pipeline.repo.byID[a.ID].ContentHash = strings.Repeat("c", 64)
	v, err := m.Verification(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if in := checkByID(t, v, "integrity"); in.ReceiptID != "" {
		t.Fatalf("receipt of another hash used: %+v", in)
	}
}

func TestVerification_MatchedAssetIds_ModeratorOnly(t *testing.T) {
	f, m, a := receiptsFixture(t)
	other := uuid.New()
	f.repo.stats = entity.CatalogueStats{FilesChecked: 2, MatchedFiles: 1, MatchedAssets: []uuid.UUID{other}}
	owner, err := m.Verification(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(owner)
	if len(owner.CatalogueMatches) != 0 || strings.Contains(string(raw), other.String()) {
		t.Fatal("matched asset ids shown to a non-moderator")
	}
	stranger := uuid.New()
	mod, err := m.Verification(context.Background(), &stranger, true, a.ID)
	if err != nil || len(mod.CatalogueMatches) != 1 || mod.CatalogueMatches[0] != other {
		t.Fatalf("moderator: %v %+v", err, mod.CatalogueMatches)
	}
}

func TestReceipts_UnlistedStranger_404(t *testing.T) {
	_, m, a := receiptsFixture(t)
	stranger := uuid.New()
	for _, viewer := range []*uuid.UUID{nil, &stranger} {
		if _, err := m.Receipts(context.Background(), viewer, false, a.ID); !errors.Is(err, repository.ErrNotFound) {
			t.Fatalf("want ErrNotFound, got %v", err)
		}
	}
	if _, err := m.Receipts(context.Background(), &stranger, true, a.ID); err != nil {
		t.Fatalf("moderator: %v", err)
	}
}

func TestReceipts_ChainAndProofsVerify(t *testing.T) {
	f, m, a := receiptsFixture(t)
	r, err := m.Receipts(context.Background(), &a.OwnerID, false, a.ID)
	if err != nil || len(r.Receipts) != 2 || r.Scheme == "" {
		t.Fatalf("%v %+v", err, r)
	}
	var prev []byte
	for _, x := range r.Receipts {
		if _, err := evidence.Verify(f.keys, x.JWS); err != nil {
			t.Fatal(err)
		}
		eh := evidence.EventHash(prev, x.JWS)
		if x.EventHash != hex.EncodeToString(eh[:]) || x.PrevHash != hex.EncodeToString(prev) {
			t.Fatalf("seq %d: event/prev hash", x.Seq)
		}
		prev = eh[:]
		an := x.Anchor
		if an == nil || an.Status != "anchored" || an.ExplorerURL != "https://testnet.snowtrace.io/tx/"+an.TxHash || an.LeafCount != 2 {
			t.Fatalf("anchor %+v", an)
		}
		if hex.EncodeToString(leafRoot(eh[:], an.Proof)) != an.MerkleRoot {
			t.Fatalf("seq %d: proof does not reach the root", x.Seq)
		}
	}
}

// leafRoot recomputes a root from a public proof the way a third party would.
func leafRoot(hash []byte, proof []ProofNode) []byte {
	h := sha256Sum(append([]byte{0}, hash...))
	for _, p := range proof {
		sib, _ := hex.DecodeString(p.Hash)
		if p.Side == "left" {
			h = nodeOf(sib, h)
		} else {
			h = nodeOf(h, sib)
		}
	}
	return h
}

func sha256Sum(b []byte) []byte { s := sha256.Sum256(b); return s[:] }

func nodeOf(l, r []byte) []byte { return sha256Sum(append(append([]byte{1}, l...), r...)) }

func TestReceiptKeys_JWKShape(t *testing.T) {
	_, m, _ := receiptsFixture(t)
	keys := m.ReceiptKeys()
	if len(keys) != 1 || keys[0].Kty != "OKP" || keys[0].Crv != "Ed25519" || len(keys[0].Kid) != 16 || keys[0].X == "" {
		t.Fatalf("%+v", keys)
	}
	if NewMarketUsecase(m.assets, nil, nil).ReceiptKeys() == nil {
		t.Fatal("keys must be an empty list, not null, with evidence off")
	}
}
