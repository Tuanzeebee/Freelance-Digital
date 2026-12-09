package usecase

import (
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// fakeEvidenceRepo keeps receipts in memory with the repository's key and chain rules.
type fakeEvidenceRepo struct {
	files    map[uuid.UUID][]evidence.FileEntry
	receipts map[uuid.UUID][]entity.Receipt
	stats    entity.CatalogueStats
	missing  []uuid.UUID
	limit    int
	batches  []*fakeBatch
	sent     []repository.OutboxEvent // anchor.requested queued with a batch
}

func newFakeEvidenceRepo() *fakeEvidenceRepo {
	return &fakeEvidenceRepo{files: map[uuid.UUID][]evidence.FileEntry{}, receipts: map[uuid.UUID][]entity.Receipt{}}
}

func (f *fakeEvidenceRepo) SaveFiles(_ context.Context, id uuid.UUID, files []evidence.FileEntry) error {
	f.files[id] = files
	return nil
}

func (f *fakeEvidenceRepo) Append(_ context.Context, id uuid.UUID, key repository.ReceiptKey,
	build func(prev []byte, seq int) (entity.Receipt, error)) (entity.Receipt, bool, error) {
	list := f.receipts[id]
	for _, r := range list {
		if r.Level == key.Level && r.ContentHash == key.ContentHash && r.Dedupe == key.Dedupe {
			return r, false, nil
		}
	}
	var prev []byte
	if len(list) > 0 {
		prev = list[len(list)-1].EventHash
	}
	r, err := build(prev, len(list)+1)
	if err != nil {
		return entity.Receipt{}, false, err
	}
	f.receipts[id] = append(list, r)
	return r, true, nil
}

func (f *fakeEvidenceRepo) List(_ context.Context, id uuid.UUID) ([]entity.Receipt, error) {
	return f.receipts[id], nil
}

func (f *fakeEvidenceRepo) CatalogueMatches(context.Context, uuid.UUID, uuid.UUID, int64, int) (entity.CatalogueStats, error) {
	return f.stats, nil
}

func (f *fakeEvidenceRepo) MissingEvidence(_ context.Context, limit int) ([]uuid.UUID, error) {
	f.limit = limit
	if len(f.missing) > limit {
		return f.missing[:limit], nil
	}
	return f.missing, nil
}

// versionedScanner is a scanner that also reports clamd's version.
type versionedScanner struct{ *fakeScanner }

func (versionedScanner) Version(context.Context) (string, error) { return "ClamAV 1.4.3/27843", nil }

type evidenceFixture struct {
	*pipeline
	ev   *EvidenceUsecase
	repo *fakeEvidenceRepo
	keys map[string]ed25519.PublicKey
}

func newEvidenceFixture(t *testing.T) *evidenceFixture {
	t.Helper()
	p := newPipeline(t)
	seed := make([]byte, ed25519.SeedSize)
	priv := ed25519.NewKeyFromSeed(seed)
	pub := priv.Public().(ed25519.PublicKey)
	repo := newFakeEvidenceRepo()
	return &evidenceFixture{pipeline: p, repo: repo, keys: map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub},
		ev: NewEvidenceUsecase(p.worker, p.repo, repo, priv, "test-build")}
}

func (f *evidenceFixture) handle(id uuid.UUID) error {
	return f.ev.Handle(context.Background(), job(id))
}

// claims verifies every receipt of the asset and returns them in chain order.
func (f *evidenceFixture) claims(t *testing.T, id uuid.UUID) []*evidence.Claims {
	t.Helper()
	var out []*evidence.Claims
	var prev []byte
	for _, r := range f.repo.receipts[id] {
		c, err := evidence.Verify(f.keys, r.JWS)
		if err != nil {
			t.Fatalf("receipt %d does not verify: %v", r.Seq, err)
		}
		if c.Prev != hex.EncodeToString(prev) || c.Level != r.Level {
			t.Fatalf("receipt %d: prev %q level %s", r.Seq, c.Prev, c.Level)
		}
		if eh := evidence.EventHash(prev, r.JWS); string(eh[:]) != string(r.EventHash) {
			t.Fatalf("receipt %d: event hash", r.Seq)
		}
		prev = r.EventHash
		out = append(out, c)
	}
	return out
}

func checkOf(t *testing.T, c *evidence.Claims, id string) entity.Check {
	t.Helper()
	for _, ch := range c.Checks {
		if ch.ID == id {
			return ch
		}
	}
	t.Fatalf("check %s missing from %s", id, c.Level)
	return entity.Check{}
}

func TestEvidence_Sealed_IssuesL1AndL2(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	cs := f.claims(t, id)
	if len(cs) != 2 || cs[0].Level != entity.LevelIntegrity || cs[1].Level != entity.LevelChecks {
		t.Fatalf("receipts: %d", len(cs))
	}
	a := f.pipeline.repo.byID[id]
	files := f.repo.files[id]
	root := evidence.FileRoot(files)
	for _, c := range cs {
		if c.Subject.AssetID != id.String() || c.Subject.ContentHash != a.ContentHash || c.Subject.FileRoot != hex.EncodeToString(root[:]) ||
			c.Subject.FileCount != 2 || c.Subject.Onchain != nil || c.Runner.Build != "test-build" || len(c.NotChecked) != 8 {
			t.Fatalf("subject %+v runner %+v", c.Subject, c.Runner)
		}
	}
	in := checkOf(t, cs[0], "integrity")
	if in.Status != entity.CheckPassed || in.Coverage != entity.CoverageFull || in.Legacy || in.PerformedAt == nil {
		t.Fatalf("integrity %+v", in)
	}
	ids := []string{}
	for _, ch := range cs[1].Checks {
		ids = append(ids, ch.ID)
	}
	if strings.Join(ids, ",") != "archive,malware,catalogue_bundle,catalogue_files,similarity_reference" {
		t.Fatalf("L2 checks %v", ids)
	}
	if ar := checkOf(t, cs[1], "archive"); ar.Status != entity.CheckPassed || ar.Coverage != entity.CoverageFull || ar.Checked["files"] != 2 {
		t.Fatalf("archive %+v", ar)
	}
	if len(files) != 2 || files[0].Path != "README.md" {
		t.Fatalf("file list %+v", files)
	}
}

func TestEvidence_Redelivered_NoSecondReceiptNoRescan(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	scans := f.scanner.calls
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	if len(f.repo.receipts[id]) != 2 || f.scanner.calls != scans {
		t.Fatalf("%d receipts, %d extra scans", len(f.repo.receipts[id]), f.scanner.calls-scans)
	}
}

func TestEvidence_HashMismatch_FailedIntegrityNoStatusChange(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	before := f.pipeline.repo.byID[id].Status
	f.sealAs(t, id, makeZip(t, [][2]string{{"README.md", "# Other"}}, time.Time{}))
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	cs := f.claims(t, id)
	if len(cs) != 1 || cs[0].Level != entity.LevelIntegrity {
		t.Fatalf("%d receipts; a bundle that fails integrity gets no L2", len(cs))
	}
	if in := checkOf(t, cs[0], "integrity"); in.Status != entity.CheckFailed {
		t.Fatalf("integrity %+v", in)
	}
	if f.pipeline.repo.byID[id].Status != before || len(f.repo.files[id]) != 0 {
		t.Fatal("a failed integrity check changed the asset or entered its files into the catalogue")
	}
}

func TestEvidence_CiphertextModified_FailedIntegrity(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	key := "asset-originals/" + f.pipeline.repo.byID[id].OriginalKey
	f.store.objects[key][len(f.store.objects[key])-1] ^= 0xff
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	cs := f.claims(t, id)
	if len(cs) != 1 || checkOf(t, cs[0], "integrity").Status != entity.CheckFailed {
		t.Fatalf("modified ciphertext: %d receipts", len(cs))
	}
}

func TestEvidence_ScannerDown_RetriesNoReceipt(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	f.scanner.err, f.scanner.failures = errors.New("clamd down"), -1
	if err := f.handle(id); err == nil || errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("scanner down must be a retryable error, got %v", err)
	}
	if len(f.repo.receipts[id]) != 0 {
		t.Fatal("infrastructure trouble became a receipt")
	}
}

func TestEvidence_KEKError_RetriesNoReceipt(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	f.pipeline.repo.byID[id].DEKEncrypted = []byte("not a wrapped key")
	if err := f.handle(id); err == nil || errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("KEK trouble must be a retryable error, got %v", err)
	}
	if len(f.repo.receipts[id]) != 0 {
		t.Fatal("a key problem of ours became a receipt")
	}
}

func TestEvidence_MalwareCoverage_FullOnlyWithVersion(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	m := checkOf(t, f.claims(t, id)[1], "malware")
	if m.Status != entity.CheckPassed || m.Coverage != entity.CoveragePartial || len(m.NotChecked) == 0 {
		t.Fatalf("no version: %+v", m)
	}

	g := newEvidenceFixture(t)
	g.worker.scanner = versionedScanner{g.scanner}
	id = g.sealed(t)
	if err := g.handle(id); err != nil {
		t.Fatal(err)
	}
	m = checkOf(t, g.claims(t, id)[1], "malware")
	if m.Status != entity.CheckPassed || m.Coverage != entity.CoverageFull || m.Tool["version"] != "ClamAV 1.4.3/27843" || len(m.NotChecked) != 0 {
		t.Fatalf("with version: %+v", m)
	}
}

func TestEvidence_HeuristicScan_MalwareAttentionPartial(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	f.scanner.res = filescan.Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	m := checkOf(t, f.claims(t, id)[1], "malware")
	if m.Status != entity.CheckAttention || m.Coverage != entity.CoveragePartial {
		t.Fatalf("%+v", m)
	}
}

func TestEvidence_MalwareFoundOnRescan_FailedStatusUnchanged(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	before := f.pipeline.repo.byID[id].Status
	f.scanner.res = filescan.Result{Infected: true, Signature: "Win.Test.EICAR_HDB-1"}
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	if m := checkOf(t, f.claims(t, id)[1], "malware"); m.Status != entity.CheckFailed {
		t.Fatalf("%+v", m)
	}
	if f.pipeline.repo.byID[id].Status != before {
		t.Fatal("status changed")
	}
}

func TestEvidence_CatalogueMatch_AttentionOnly_StatusUnchanged(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	other := uuid.New()
	f.repo.stats = entity.CatalogueStats{FilesChecked: 2, MatchedFiles: 1, MatchedBytes: 90, AssetsCompared: 7, MatchedAssets: []uuid.UUID{other}}
	before := f.pipeline.repo.byID[id].Status
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	c := checkOf(t, f.claims(t, id)[1], "catalogue_files")
	if c.Status != entity.CheckAttention || c.Coverage != entity.CoveragePartial || c.Checked["matched_files"] != 1 ||
		c.Checked["assets_compared"] != 7 || len(c.NotChecked) == 0 {
		t.Fatalf("%+v", c)
	}
	if strings.Contains(f.repo.receipts[id][1].JWS, other.String()) || f.pipeline.repo.byID[id].Status != before {
		t.Fatal("public receipt names the matched asset, or the status changed")
	}
	raw, _ := json.Marshal(f.claims(t, id)[1])
	if strings.Contains(string(raw), other.String()) {
		t.Fatal("matched asset id in the receipt payload")
	}
}

func TestEvidence_Registered_NewL1WithOnchain(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	a := f.pipeline.repo.byID[id]
	a.OnchainAssetID = "0x" + strings.Repeat("12", 32)
	a.Attestation, _ = json.Marshal(Attestation{ChainID: 43113, Contract: "0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A"})
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	cs := f.claims(t, id)
	if len(cs) != 3 || cs[2].Level != entity.LevelIntegrity || cs[2].Subject.Onchain == nil ||
		cs[2].Subject.Onchain.AssetID != a.OnchainAssetID || cs[2].Subject.Onchain.ChainID != 43113 {
		t.Fatalf("%d receipts, last %+v", len(cs), cs[len(cs)-1].Subject)
	}
	if f.repo.receipts[id][2].Dedupe != a.OnchainAssetID {
		t.Fatal("L1 after registration is not keyed by the on-chain id")
	}
}

func TestEvidence_NotCoveredSimilarity_NeverPassed(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	f.pipeline.repo.byID[id].DetectionReport = json.RawMessage(`{"verdict":"NOT_COVERED","summary":{"files_scanned":0,"coverage":{"status":"none","files_total":2,"files_compared":0}}}`)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	s := checkOf(t, f.claims(t, id)[1], "similarity_reference")
	if s.Status != entity.CheckNotCovered || s.Coverage != entity.CoverageNone {
		t.Fatalf("%+v", s)
	}
}

func TestEvidence_EveryCheckNamesWhatItLeftOut(t *testing.T) {
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	for _, c := range f.claims(t, id) {
		for _, ch := range c.Checks {
			if ch.Coverage != entity.CoverageFull && len(ch.NotChecked) == 0 {
				t.Errorf("%s: %s/%s with empty not_checked", ch.ID, ch.Status, ch.Coverage)
			}
			if len(ch.DoesNotProve) == 0 || ch.Evidence == "" || ch.Evidence == "none" && ch.Status == entity.CheckPassed {
				t.Errorf("%s: missing does_not_prove or evidence", ch.ID)
			}
		}
	}
}

func TestEvidence_Unsealed_PermanentNoReceipt(t *testing.T) {
	f := newEvidenceFixture(t)
	id, _ := f.upload(t, uuid.New(), bundle(t), nil) // DETECTING, not sealed
	if err := f.handle(id); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("want permanent, got %v", err)
	}
	if len(f.repo.receipts[id]) != 0 {
		t.Fatal("receipt for an unsealed asset")
	}
}

func TestSweep_BackfillsAtMost20(t *testing.T) {
	f := newEvidenceFixture(t)
	for i := 0; i < 30; i++ {
		f.repo.missing = append(f.repo.missing, uuid.New())
	}
	before := len(f.pipeline.repo.outbox)
	n, err := f.ev.Sweep(context.Background())
	if err != nil || n != 20 || f.repo.limit != 20 || len(f.pipeline.repo.outbox)-before != 20 {
		t.Fatalf("n=%d limit=%d enqueued=%d err=%v", n, f.repo.limit, len(f.pipeline.repo.outbox)-before, err)
	}
	if f.pipeline.repo.outbox[before].RoutingKey != TopicAssetEvidence {
		t.Fatalf("routing key %s", f.pipeline.repo.outbox[before].RoutingKey)
	}
}

func evidenceJobs(p *pipeline) int {
	n := 0
	for _, e := range p.repo.outbox {
		if e.RoutingKey == TopicAssetEvidence {
			n++
		}
	}
	return n
}

func TestEvidence_FlagOff_NothingEnqueued(t *testing.T) {
	p := newPipeline(t)
	p.sealed(t)
	if evidenceJobs(p) != 0 {
		t.Fatal("asset.evidence enqueued with the flag off")
	}
	p = newPipeline(t)
	p.worker.EvidenceEnabled = true
	p.sealed(t)
	if evidenceJobs(p) != 1 {
		t.Fatalf("flag on: %d asset.evidence after sealing", evidenceJobs(p))
	}
}

func TestEvidence_RegistryConfirmed_EnqueuesWhenOn(t *testing.T) {
	for _, on := range []bool{false, true} {
		p := newPipeline(t)
		id := p.sealed(t)
		p.repo.byID[id].Status = entity.StatusRegistering
		p.status.EvidenceEnabled = on
		before := evidenceJobs(p)
		if err := p.status.ApplyRegistry(context.Background(), event(t, map[string]any{"asset_id": id.String(), "tx_hash": "0x01", "onchain_asset_id": "0x02"})); err != nil {
			t.Fatal(err)
		}
		if got := evidenceJobs(p) - before; (on && got != 1) || (!on && got != 0) {
			t.Fatalf("flag %v: %d asset.evidence", on, got)
		}
	}
}
