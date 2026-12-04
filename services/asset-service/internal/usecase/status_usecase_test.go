package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
)

func TestStatusForVerdict_MapsAllEightPolicyVerdicts(t *testing.T) {
	cases := map[string]string{
		"PASS":             entity.StatusPassed,
		"NOT_COVERED":      entity.StatusPassed, // S-1: not compared, still listable
		"REGISTER_FLAGGED": entity.StatusPassed,
		"PENDING_REVIEW":   entity.StatusHold,
		"NEW_VERSION":      entity.StatusHold,
		"REJECT":           entity.StatusRejected,
		"SELF_DUPLICATE":   entity.StatusRejected,
		"ERROR":            entity.StatusFailed,
		"GARBAGE":          "",
		"":                 "",
	}
	for verdict, want := range cases {
		if got := StatusForVerdict(verdict); got != want {
			t.Errorf("StatusForVerdict(%q) = %q, want %q", verdict, got, want)
		}
	}
}

func statusFixture(t *testing.T, status string) (*StatusUsecase, *fakeAssetRepo, uuid.UUID) {
	t.Helper()
	repo := newFakeAssetRepo()
	id := uuid.New()
	repo.byID[id] = &entity.Asset{ID: id, OwnerID: uuid.New(), ContentHash: "h", Status: status}
	return NewStatusUsecase(repo), repo, id
}

func event(t *testing.T, fields map[string]any) []byte {
	t.Helper()
	b, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestApplyDetection_HoldVerdict_MovesToHoldAndKeepsReport(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusDetecting)
	payload := event(t, map[string]any{
		"asset_id": id.String(), "verdict": "PENDING_REVIEW", "level": "very_high",
		"evidence": []map[string]any{{"path": "a.py"}},
	})

	if err := uc.ApplyDetection(context.Background(), payload); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	a := repo.byID[id]
	if a.Status != entity.StatusHold || a.DetectionVerdict != "PENDING_REVIEW" || a.DetectionLevel != "very_high" {
		t.Fatalf("detection not recorded: %+v", a)
	}
	if string(a.DetectionReport) != string(payload) {
		t.Fatal("full payload must be kept as the detection report")
	}
	h := repo.history[len(repo.history)-1]
	if h.From != entity.StatusDetecting || h.To != entity.StatusHold || h.Cause != "ai" {
		t.Fatalf("history row wrong: %+v", h)
	}
}

func TestApplyDetection_DuplicateEvent_IsPermanentNoOp(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusDetecting)
	payload := event(t, map[string]any{"asset_id": id.String(), "verdict": "PASS"})

	if err := uc.ApplyDetection(context.Background(), payload); err != nil {
		t.Fatalf("first delivery: %v", err)
	}
	err := uc.ApplyDetection(context.Background(), payload)
	if !errors.Is(err, queue.ErrPermanent) || !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("redelivery must be a permanent invalid transition; got %v", err)
	}
	if repo.status(id) != entity.StatusPassed || len(repo.history) != 1 {
		t.Fatalf("state must not change twice: %s, %d history rows", repo.status(id), len(repo.history))
	}
}

func TestApplyDetection_BadEvents_ArePermanentAndTouchNothing(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusDetecting)
	bad := [][]byte{
		event(t, map[string]any{"asset_id": id.String(), "verdict": "WAT"}),
		[]byte("not json"),
		event(t, map[string]any{"asset_id": "not-a-uuid", "verdict": "PASS"}),
		event(t, map[string]any{"asset_id": uuid.NewString(), "verdict": "PASS"}), // unknown asset
	}
	for i, payload := range bad {
		if err := uc.ApplyDetection(context.Background(), payload); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("case %d: want permanent error, got %v", i, err)
		}
	}
	if repo.status(id) != entity.StatusDetecting || len(repo.history) != 0 {
		t.Fatal("state must be untouched on rejected events")
	}
}

func TestApplyDetection_FromWrongState_Rejected(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusRegistered)
	err := uc.ApplyDetection(context.Background(), event(t, map[string]any{"asset_id": id.String(), "verdict": "REJECT"}))
	if !errors.Is(err, ErrInvalidTransition) {
		t.Fatalf("REGISTERED must not be reopened by a late detection; got %v", err)
	}
	if repo.status(id) != entity.StatusRegistered {
		t.Fatal("status changed")
	}
}

// A late or repeated detection.completed (the worker re-sends asset.uploaded for stale DETECTING
// assets) must not decide an asset a moderator holds: HOLD → PASSED/REJECTED is the moderator's edge.
func TestApplyDetection_AssetOnHold_LateEventDoesNotBypassModeration(t *testing.T) {
	for _, verdict := range []string{"PASS", "REJECT"} {
		uc, repo, id := statusFixture(t, entity.StatusHold)
		err := uc.ApplyDetection(context.Background(), event(t, map[string]any{"asset_id": id.String(), "verdict": verdict}))
		if !errors.Is(err, queue.ErrPermanent) || !errors.Is(err, ErrInvalidTransition) {
			t.Fatalf("%s on HOLD: want a permanent invalid transition, got %v", verdict, err)
		}
		if repo.status(id) != entity.StatusHold || len(repo.history) != 0 || len(repo.outbox) != 0 {
			t.Fatalf("%s on HOLD changed state: %s, %d history, %d events", verdict, repo.status(id), len(repo.history), len(repo.outbox))
		}
	}
}

func TestApplyRegistry_FromRegistering_Registers(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusRegistering)
	ok := event(t, map[string]any{"asset_id": id.String(), "tx_hash": "0xabc", "onchain_asset_id": "0xdef"})

	if err := uc.ApplyRegistry(context.Background(), ok); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	a := repo.byID[id]
	if a.Status != entity.StatusRegistered || a.TxHash != "0xabc" || a.OnchainAssetID != "0xdef" {
		t.Fatalf("expected REGISTERED with tx: %+v", a)
	}
}

func TestApplyRegistry_Registers_PublishesAssetRegistered(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusRegistering)
	a := repo.byID[id]
	a.Title = "Bộ icon"
	a.Attestation = json.RawMessage(`{"chain_id":43113}`)
	if err := uc.ApplyRegistry(context.Background(), event(t, map[string]any{"asset_id": id.String(), "tx_hash": "0xabc", "onchain_asset_id": "0xdef"})); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicAssetRegistered || repo.outbox[0].Exchange != "fdasmart.events" {
		t.Fatalf("outbox = %+v, want one asset.registered on the platform exchange", repo.outbox)
	}
	p := repo.outbox[0].Payload.(map[string]any)
	if p["asset_id"] != id || p["seller_id"] != a.OwnerID || p["title"] != "Bộ icon" || p["tx_hash"] != "0xabc" || p["chain_id"] != int64(43113) {
		t.Fatalf("payload = %+v", p)
	}
	// A redelivered confirmation finds the asset REGISTERED: dropped, no second event.
	_ = uc.ApplyRegistry(context.Background(), event(t, map[string]any{"asset_id": id.String(), "tx_hash": "0xabc"}))
	if len(repo.outbox) != 1 {
		t.Fatalf("redelivery added an event: %d", len(repo.outbox))
	}
}

func TestApplyRegistry_ChainError_NoAssetRegistered(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusRegistering)
	_ = uc.ApplyRegistry(context.Background(), event(t, map[string]any{"asset_id": id.String(), "error": "tx reverted"}))
	if len(repo.outbox) != 0 {
		t.Fatalf("a failed registration published %+v", repo.outbox)
	}
}

func TestApplyRegistry_ConfirmationWithoutSubmittedTx_Dropped(t *testing.T) {
	// Only a seller-reported, verified tx (REGISTERING) may register: a stray
	// confirmation for a PASSED asset is permanent no-op.
	uc, repo, id := statusFixture(t, entity.StatusPassed)
	err := uc.ApplyRegistry(context.Background(), event(t, map[string]any{"asset_id": id.String(), "tx_hash": "0x1"}))
	if !errors.Is(err, queue.ErrPermanent) || repo.status(id) != entity.StatusPassed {
		t.Fatalf("want permanent drop and PASSED, got %v %s", err, repo.status(id))
	}
}

func TestApplyRegistry_ChainError_ReturnsToPassedWithReason(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusRegistering)
	failed := event(t, map[string]any{"asset_id": id.String(), "error": "tx reverted"})

	if err := uc.ApplyRegistry(context.Background(), failed); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	a := repo.byID[id]
	if a.Status != entity.StatusPassed || a.StatusReason == "" {
		t.Fatalf("chain error must return to PASSED with a reason: %+v", a)
	}
}

// D-12: an asset moves on as before (S-1), but what is stored is never a PASS without a comparison,
// whether ai-service says NOT_COVERED itself or an older one still says PASS/safe.
func TestApplyDetection_NothingCompared_StoresNotCovered(t *testing.T) {
	for name, fields := range map[string]map[string]any{
		"new ai-service": {"verdict": "NOT_COVERED", "level": "", "summary": map[string]any{"coverage": map[string]any{"files_compared": 0}}},
		"old ai-service": {"verdict": "PASS", "level": "safe", "summary": map[string]any{"files_scanned": 0, "files_skipped": 18}},
		"no summary":     {"verdict": "PASS", "level": "safe"},
	} {
		uc, repo, id := statusFixture(t, entity.StatusDetecting)
		fields["asset_id"] = id.String()
		payload := event(t, fields)
		if err := uc.ApplyDetection(context.Background(), payload); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		a := repo.byID[id]
		if a.Status != entity.StatusPassed || a.DetectionVerdict != entity.VerdictNotCovered || a.DetectionLevel != "" {
			t.Errorf("%s: status %s verdict %s level %q", name, a.Status, a.DetectionVerdict, a.DetectionLevel)
		}
		if h := repo.history[len(repo.history)-1]; h.Detail != entity.VerdictNotCovered {
			t.Errorf("%s: history detail %q", name, h.Detail)
		}
		if string(a.DetectionReport) != string(payload) {
			t.Errorf("%s: the raw report must be kept as received", name)
		}
	}
}

func TestApplyDetection_FilesCompared_KeepsPass(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusDetecting)
	err := uc.ApplyDetection(context.Background(), event(t, map[string]any{"asset_id": id.String(), "verdict": "PASS", "level": "very_low",
		"summary": map[string]any{"files_scanned": 2, "coverage": map[string]any{"files_compared": 2}}}))
	if a := repo.byID[id]; err != nil || a.DetectionVerdict != "PASS" || a.DetectionLevel != "very_low" {
		t.Fatalf("%v %+v", err, a)
	}
}
