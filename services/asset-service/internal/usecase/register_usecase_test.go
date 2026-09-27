package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

const (
	regWallet = "0xabcdef0123456789abcdef0123456789abcdef01"
	regHash   = "aa11bb22cc33dd44ee55ff6600778899aa11bb22cc33dd44ee55ff6600778899"
	txA       = "0x1111111111111111111111111111111111111111111111111111111111111111"
	txB       = "0x2222222222222222222222222222222222222222222222222222222222222222"
)

func regFixture(t *testing.T, status string) (*RegistrationUsecase, *fakeAssetRepo, *entity.Asset) {
	t.Helper()
	repo := newFakeAssetRepo()
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Status: status, SellerWallet: regWallet, ContentHash: regHash}
	repo.byID[a.ID] = a
	return NewRegistrationUsecase(repo, "https://testnet.snowtrace.io"), repo, a
}

func issued(t *testing.T, a *entity.Asset, deadline time.Time, mutate func(map[string]any)) []byte {
	m := map[string]any{
		"event_id": uuid.NewString(), "asset_id": a.ID.String(), "chain_id": 43113,
		"contract": "0xC0ffee0000000000000000000000000000000001", "asset_id_onchain": "0x" + strings.Repeat("9", 64),
		"owner": "0xABCDEF0123456789abcdef0123456789ABCDEF01", "content_hash": "0x" + regHash,
		"fingerprint_root": "0x" + strings.Repeat("0", 64), "cid": "", "salt": "0x" + strings.Repeat("0", 64),
		"nonce":    "115792089237316195423570985008687907853269984665640564039457584007913129639935",
		"deadline": deadline.Unix(), "signature": "0x" + strings.Repeat("ab", 65),
	}
	if mutate != nil {
		mutate(m)
	}
	return event(t, m)
}

func TestApplyDetection_Pass_RequestsAttestation(t *testing.T) {
	uc, repo, id := statusFixture(t, entity.StatusDetecting)
	repo.byID[id].SellerWallet, repo.byID[id].ContentHash = regWallet, regHash
	if err := uc.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	var found bool
	for _, e := range repo.outbox {
		if e.RoutingKey == TopicAttestationRequested {
			p := e.Payload.(map[string]any)
			found = p["seller_wallet"] == regWallet && p["content_hash"] == regHash
		}
	}
	if !found {
		t.Fatalf("PASS must request an attestation for the seller wallet: %+v", repo.outbox)
	}
}

func TestParams_NoAttestation_RequestsAndPending(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	_, err := uc.Params(context.Background(), a.OwnerID, a.ID)
	if !errors.Is(err, ErrAttestationPending) || len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicAttestationRequested {
		t.Fatalf("want pending + request, got %v %+v", err, repo.outbox)
	}
}

func TestParams_FreshAttestation_ReturnsRegisterArgs(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	deadline := time.Now().Add(30 * time.Minute)
	if err := uc.ApplyAttestation(context.Background(), issued(t, a, deadline, nil)); err != nil {
		t.Fatal(err)
	}
	p, err := uc.Params(context.Background(), a.OwnerID, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if p.ChainID != 43113 || p.Function != "register" || p.ExpectedSigner != regWallet ||
		p.Args.Deadline != fmt.Sprint(deadline.Unix()) || p.Args.ContentHash != "0x"+regHash ||
		!strings.HasPrefix(p.Args.Nonce, "1157920892") || len(repo.outbox) != 0 {
		t.Fatalf("unexpected params %+v", p)
	}
}

func TestParams_ExpiringAttestation_Rerequested(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	_ = uc.ApplyAttestation(context.Background(), issued(t, a, time.Now().Add(time.Minute), nil))
	if _, err := uc.Params(context.Background(), a.OwnerID, a.ID); !errors.Is(err, ErrAttestationPending) || len(repo.outbox) != 1 {
		t.Fatalf("attestation with <2 min left must be renewed, got %v", err)
	}
}

func TestParams_WrongStateOrOwner_Rejected(t *testing.T) {
	uc, _, a := regFixture(t, entity.StatusDetecting)
	if _, err := uc.Params(context.Background(), a.OwnerID, a.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("DETECTING: want ErrInvalidState, got %v", err)
	}
	if _, err := uc.Params(context.Background(), uuid.New(), a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("other owner: want ErrNotFound, got %v", err)
	}
}

func TestApplyAttestation_Mismatched_DroppedNotStored(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	wrongHash := issued(t, a, time.Now().Add(time.Hour), func(m map[string]any) { m["content_hash"] = "0x" + strings.Repeat("1", 64) })
	if err := uc.ApplyAttestation(context.Background(), wrongHash); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("content mismatch: want permanent, got %v", err)
	}
	otherWallet := issued(t, a, time.Now().Add(time.Hour), func(m map[string]any) { m["owner"] = "0x" + strings.Repeat("2", 40) })
	if err := uc.ApplyAttestation(context.Background(), otherWallet); err != nil {
		t.Fatal(err)
	}
	repo.byID[a.ID].Status = entity.StatusRegistering
	_ = uc.ApplyAttestation(context.Background(), issued(t, a, time.Now().Add(time.Hour), nil))
	if repo.byID[a.ID].Attestation != nil {
		t.Fatal("mismatched or late attestations must not be stored")
	}
}

func TestSubmitTx_Passed_RegisteringWithVerifyRequest(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	mixed := "0x" + strings.Repeat("aB", 32)
	got, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, mixed)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != entity.StatusRegistering || repo.byID[a.ID].TxHash != strings.ToLower(mixed) {
		t.Fatalf("want REGISTERING with lowercase hash, got %s %s", got.Status, repo.byID[a.ID].TxHash)
	}
	if len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicTxSubmitted {
		t.Fatalf("want one registry.tx_submitted, got %+v", repo.outbox)
	}

	// Same hash again: idempotent, no second event. Different hash: conflict.
	if _, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, mixed); err != nil || len(repo.outbox) != 1 {
		t.Fatalf("resubmit must be idempotent: %v", err)
	}
	if _, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, txB); !errors.Is(err, ErrTxConflict) {
		t.Fatalf("different hash: want ErrTxConflict, got %v", err)
	}
}

func TestSubmitTx_BadInput_Rejected(t *testing.T) {
	uc, _, a := regFixture(t, entity.StatusPassed)
	var ve *ValidationError
	for _, h := range []string{"", "0x12", "1111111111111111111111111111111111111111111111111111111111111111", "0x" + strings.Repeat("g", 64)} {
		if _, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, h); !errors.As(err, &ve) {
			t.Fatalf("%q: want ValidationError, got %v", h, err)
		}
	}
	uc2, _, held := regFixture(t, entity.StatusHold)
	if _, err := uc2.SubmitTx(context.Background(), held.OwnerID, held.ID, txA); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("HOLD: want ErrInvalidState, got %v", err)
	}
}

func TestRegistration_FullCycle_RevertThenRetry(t *testing.T) {
	uc, repo, a := regFixture(t, entity.StatusPassed)
	status := NewStatusUsecase(repo)
	confirm := func(tx, errMsg string) error {
		m := map[string]any{"asset_id": a.ID.String(), "tx_hash": tx, "onchain_asset_id": "0x99"}
		if errMsg != "" {
			m["error"] = errMsg
		}
		return status.ApplyRegistry(context.Background(), event(t, m))
	}

	if _, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, txA); err != nil {
		t.Fatal(err)
	}
	if err := confirm(txA, "TX_REVERTED"); err != nil || repo.status(a.ID) != entity.StatusPassed ||
		repo.byID[a.ID].StatusReason != "REGISTRATION_FAILED: TX_REVERTED" {
		t.Fatalf("revert must return to PASSED with reason: %v %s", err, repo.status(a.ID))
	}
	if _, err := uc.SubmitTx(context.Background(), a.OwnerID, a.ID, txB); err != nil {
		t.Fatalf("retry with a new tx after revert: %v", err)
	}
	if err := confirm(txB, ""); err != nil || repo.status(a.ID) != entity.StatusRegistered {
		t.Fatalf("want REGISTERED, got %v %s", err, repo.status(a.ID))
	}
	// Duplicate confirmation is a permanent no-op.
	if err := confirm(txB, ""); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("duplicate confirmation: want permanent, got %v", err)
	}
}
