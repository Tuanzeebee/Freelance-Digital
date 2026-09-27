package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Registration routing keys on asset.events (spec v2 §5.1).
const (
	TopicAttestationRequested = "registry.attestation_requested"
	TopicAttestationIssued    = "registry.attestation_issued"
	TopicTxSubmitted          = "registry.tx_submitted"
)

// attestationMinTTL is how much validity an attestation must have left to be
// handed out: enough for the seller to confirm in MetaMask and get mined.
const attestationMinTTL = 2 * time.Minute

var (
	// ErrAttestationPending means a fresh attestation was requested; retry shortly (202).
	ErrAttestationPending = errors.New("attestation pending")
	// ErrTxConflict means a different register tx was already reported.
	ErrTxConflict = errors.New("a different register tx is already reported")

	txHashRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
)

// Attestation is registry.attestation_issued as blockchain-service sends it.
type Attestation struct {
	AssetID         string `json:"asset_id"`
	ChainID         int64  `json:"chain_id"`
	Contract        string `json:"contract"`
	AssetIDOnchain  string `json:"asset_id_onchain"`
	Owner           string `json:"owner"`
	ContentHash     string `json:"content_hash"`
	FingerprintRoot string `json:"fingerprint_root"`
	CID             string `json:"cid"`
	Salt            string `json:"salt"`
	Nonce           string `json:"nonce"`
	Deadline        int64  `json:"deadline"`
	Signature       string `json:"signature"`
}

// RegisterArgs are AssetRegistry.register() arguments, in order.
type RegisterArgs struct {
	AssetID         string `json:"assetId"`
	Owner           string `json:"owner"`
	ContentHash     string `json:"contentHash"`
	FingerprintRoot string `json:"fingerprintRoot"`
	CID             string `json:"cid"`
	Salt            string `json:"salt"`
	Nonce           string `json:"nonce"`    // decimal uint256
	Deadline        string `json:"deadline"` // decimal unix seconds
	Attestation     string `json:"attestation"`
}

// RegisterParams is everything the seller's wallet needs to call register().
type RegisterParams struct {
	ChainID        int64        `json:"chain_id"`
	Contract       string       `json:"contract"`
	Function       string       `json:"function"`
	Args           RegisterArgs `json:"args"`
	ExpectedSigner string       `json:"expected_signer"`
	ExplorerBase   string       `json:"explorer_base"`
	ExpiresAt      time.Time    `json:"expires_at"`
}

// RegistrationUsecase drives non-custodial on-chain registration: hand the
// seller a registrar attestation, accept their tx hash, and let
// blockchain-service verify the receipt before REGISTERED.
type RegistrationUsecase struct {
	assets       repository.AssetRepository
	explorerBase string
	now          func() time.Time
}

// NewRegistrationUsecase constructs a RegistrationUsecase.
func NewRegistrationUsecase(assets repository.AssetRepository, explorerBase string) *RegistrationUsecase {
	return &RegistrationUsecase{assets: assets, explorerBase: explorerBase, now: time.Now}
}

// attestationRequest asks blockchain-service to sign for the asset's wallet.
func attestationRequest(a *entity.Asset) repository.OutboxEvent {
	return repository.OutboxEvent{
		Exchange: repository.ExchangeAssetEvents, RoutingKey: TopicAttestationRequested,
		Payload: map[string]any{
			"event_id": uuid.NewString(), "asset_id": a.ID, "owner_id": a.OwnerID,
			"seller_wallet": a.SellerWallet, "content_hash": a.ContentHash,
		},
	}
}

func sameHex(a, b string) bool {
	return strings.EqualFold(strings.TrimPrefix(a, "0x"), strings.TrimPrefix(b, "0x"))
}

// Params returns register() arguments for a PASSED asset, or requests a new
// attestation and returns ErrAttestationPending when none is usable.
func (u *RegistrationUsecase) Params(ctx context.Context, ownerID, id uuid.UUID) (*RegisterParams, error) {
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("RegistrationUsecase.Params: %w", err)
	}
	if a.Status != entity.StatusPassed {
		return nil, fmt.Errorf("RegistrationUsecase.Params: %s: %w", a.Status, ErrInvalidState)
	}
	var att Attestation
	if len(a.Attestation) > 0 && json.Unmarshal(a.Attestation, &att) == nil &&
		sameHex(att.Owner, a.SellerWallet) && sameHex(att.ContentHash, a.ContentHash) &&
		time.Unix(att.Deadline, 0).Sub(u.now()) >= attestationMinTTL {
		return &RegisterParams{
			ChainID: att.ChainID, Contract: att.Contract, Function: "register",
			Args: RegisterArgs{
				AssetID: att.AssetIDOnchain, Owner: att.Owner, ContentHash: att.ContentHash,
				FingerprintRoot: att.FingerprintRoot, CID: att.CID, Salt: att.Salt,
				Nonce: att.Nonce, Deadline: fmt.Sprint(att.Deadline), Attestation: att.Signature,
			},
			ExpectedSigner: a.SellerWallet, ExplorerBase: u.explorerBase,
			ExpiresAt: time.Unix(att.Deadline, 0).UTC(),
		}, nil
	}
	// ponytail: every poll while pending re-requests; signing is cheap and the
	// newest attestation wins. Dedupe if the endpoint gets hammered (Phase 5 rate limit).
	if err := u.assets.Enqueue(ctx, attestationRequest(a)); err != nil {
		return nil, fmt.Errorf("RegistrationUsecase.Params: %w", err)
	}
	return nil, ErrAttestationPending
}

// SubmitTx records the seller's register() tx hash (an untrusted hint) and
// asks blockchain-service to verify it: PASSED → REGISTERING. Re-sending the
// same hash is idempotent.
func (u *RegistrationUsecase) SubmitTx(ctx context.Context, ownerID, id uuid.UUID, txHash string) (*entity.Asset, error) {
	if !txHashRe.MatchString(txHash) {
		return nil, fmt.Errorf("RegistrationUsecase.SubmitTx: %w", &ValidationError{"tx_hash", "must be 0x followed by 64 hex characters"})
	}
	txHash = strings.ToLower(txHash)
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("RegistrationUsecase.SubmitTx: %w", err)
	}
	switch a.Status {
	case entity.StatusRegistering, entity.StatusRegistered:
		if a.TxHash == txHash {
			return a, nil
		}
		return nil, fmt.Errorf("RegistrationUsecase.SubmitTx: %w", ErrTxConflict)
	case entity.StatusPassed:
	default:
		return nil, fmt.Errorf("RegistrationUsecase.SubmitTx: %s: %w", a.Status, ErrInvalidState)
	}
	a, err = move(ctx, u.assets, id, entity.StatusRegistering, repository.Transition{
		Cause: "user", Detail: txHash, TxHash: &txHash,
		Events: []repository.OutboxEvent{{
			Exchange: repository.ExchangeAssetEvents, RoutingKey: TopicTxSubmitted,
			Payload: map[string]any{
				"event_id": uuid.NewString(), "asset_id": a.ID, "owner_id": a.OwnerID,
				"seller_wallet": a.SellerWallet, "content_hash": a.ContentHash, "tx_hash": txHash,
			},
		}},
	})
	if err != nil {
		return nil, fmt.Errorf("RegistrationUsecase.SubmitTx: %w", err)
	}
	a.TxHash = txHash
	return a, nil
}

// ApplyAttestation stores registry.attestation_issued on the asset it was
// requested for. Stale ones (asset moved on, wallet or content changed) are
// dropped.
func (u *RegistrationUsecase) ApplyAttestation(ctx context.Context, payload []byte) error {
	var att Attestation
	id, err := parseEvent(payload, &att, func() string { return att.AssetID })
	if err != nil {
		return fmt.Errorf("RegistrationUsecase.ApplyAttestation: %w", err)
	}
	a, err := u.assets.GetByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("RegistrationUsecase.ApplyAttestation: %w: %w", queue.ErrPermanent, err)
	}
	if err != nil {
		return fmt.Errorf("RegistrationUsecase.ApplyAttestation: %w", err)
	}
	if !sameHex(att.ContentHash, a.ContentHash) || att.Signature == "" {
		return fmt.Errorf("RegistrationUsecase.ApplyAttestation: %w: attestation does not match asset %s", queue.ErrPermanent, id)
	}
	ok, err := u.assets.SetAttestation(ctx, id, att.Owner, payload)
	if err != nil {
		return fmt.Errorf("RegistrationUsecase.ApplyAttestation: %w", err)
	}
	if !ok {
		log.Printf("attestation for %s dropped: asset is %s or wallet changed", id, a.Status)
	}
	return nil
}

// ownedAsset loads an asset the caller owns; other owners get ErrNotFound so
// ids of foreign assets don't leak.
func ownedAsset(ctx context.Context, assets repository.AssetRepository, ownerID, id uuid.UUID) (*entity.Asset, error) {
	a, err := assets.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if a.OwnerID != ownerID {
		return nil, repository.ErrNotFound
	}
	return a, nil
}
