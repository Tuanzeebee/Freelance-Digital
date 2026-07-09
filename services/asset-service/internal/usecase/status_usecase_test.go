package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func TestStatusForVerdict_MapsFullPolicyTable(t *testing.T) {
	cases := map[string]string{
		"PASS":             entity.StatusPassed,
		"REGISTER_FLAGGED": entity.StatusPassed,
		"PENDING_REVIEW":   entity.StatusHold,
		"NEW_VERSION":      entity.StatusHold,
		"REJECT":           entity.StatusRejected,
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

func statusFixture(t *testing.T) (*StatusUsecase, *fakeAssetRepo, *entity.Asset) {
	t.Helper()
	repo := newFakeAssetRepo()
	asset := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), ContentHash: "h", Status: entity.StatusPending}
	repo.byHash["h"] = asset
	return NewStatusUsecase(repo), repo, asset
}

func TestApplyDetection_HoldVerdict_UpdatesStatusAndKeepsReport(t *testing.T) {
	uc, repo, asset := statusFixture(t)
	payload, _ := json.Marshal(map[string]any{
		"asset_id": asset.ID.String(),
		"verdict":  "PENDING_REVIEW",
		"level":    "very_high",
		"evidence": []map[string]any{{"path": "a.py"}},
	})

	if err := uc.ApplyDetection(context.Background(), payload); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if asset.Status != entity.StatusHold {
		t.Fatalf("expected HOLD; got %s", asset.Status)
	}
	if repo.lastDetection.Verdict != "PENDING_REVIEW" || repo.lastDetection.Level != "very_high" {
		t.Fatalf("detection fields not recorded: %+v", repo.lastDetection)
	}
	if string(repo.lastDetection.Report) != string(payload) {
		t.Fatal("full payload must be kept as the detection report")
	}
}

func TestApplyDetection_RejectsUnknownVerdictAndBadPayload(t *testing.T) {
	uc, repo, asset := statusFixture(t)

	payload, _ := json.Marshal(map[string]any{"asset_id": asset.ID.String(), "verdict": "WAT"})
	if err := uc.ApplyDetection(context.Background(), payload); err == nil {
		t.Fatal("unknown verdict must error")
	}
	if err := uc.ApplyDetection(context.Background(), []byte("not json")); err == nil {
		t.Fatal("malformed payload must error")
	}
	payload, _ = json.Marshal(map[string]any{"asset_id": "not-a-uuid", "verdict": "PASS"})
	if err := uc.ApplyDetection(context.Background(), payload); err == nil {
		t.Fatal("bad asset_id must error")
	}
	if repo.lastDetection != nil || asset.Status != entity.StatusPending {
		t.Fatal("state must be untouched on rejected events")
	}
}

func TestApplyRegistry_SuccessAndFailure(t *testing.T) {
	uc, repo, asset := statusFixture(t)

	ok, _ := json.Marshal(map[string]any{
		"asset_id": asset.ID.String(), "tx_hash": "0xabc", "onchain_asset_id": "0xdef",
	})
	if err := uc.ApplyRegistry(context.Background(), ok); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if asset.Status != entity.StatusRegistered || repo.lastRegistry.TxHash != "0xabc" {
		t.Fatalf("expected REGISTERED with tx: %s %+v", asset.Status, repo.lastRegistry)
	}

	failed, _ := json.Marshal(map[string]any{
		"asset_id": asset.ID.String(), "tx_hash": "0xdead", "error": "tx reverted",
	})
	if err := uc.ApplyRegistry(context.Background(), failed); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if asset.Status != entity.StatusFailed {
		t.Fatalf("chain error must map to FAILED; got %s", asset.Status)
	}
}

func TestApplyDetection_UnknownAsset_Errors(t *testing.T) {
	uc, _, _ := statusFixture(t)
	payload := fmt.Appendf(nil, `{"asset_id":%q,"verdict":"PASS"}`, uuid.NewString())
	if err := uc.ApplyDetection(context.Background(), payload); err == nil {
		t.Fatal("unknown asset must error")
	}
}
