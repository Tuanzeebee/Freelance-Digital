// Package registrar is the usecase layer: detection.completed verdicts in,
// on-chain registrations + registry.confirmed payloads out (ADR-001 Pha 2).
package registrar

import (
	"context"
	"encoding/hex"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
)

// Verdicts that proceed to on-chain registration (ADR-002 §2.2a): PASS and
// REGISTER_FLAGGED both register; everything else stays off-chain.
var registrable = map[string]bool{"PASS": true, "REGISTER_FLAGGED": true}

// DetectionResult is the detection.completed payload subset this service needs.
type DetectionResult struct {
	AssetID     string `json:"asset_id"`
	OwnerID     string `json:"owner_id"`
	ContentHash string `json:"content_hash"`
	CID         string `json:"cid"`
	Verdict     string `json:"verdict"`
	// OwnerWallet is the user's linked wallet. Empty in the current MVP →
	// the asset registers under the platform custodial address and transfers
	// on-chain once wallet linking ships; Postgres keeps the true owner.
	OwnerWallet string `json:"owner_wallet"`
}

// Confirmation is the registry.confirmed payload for asset-service.
type Confirmation struct {
	AssetID        string `json:"asset_id"`
	OwnerID        string `json:"owner_id"`
	ContentHash    string `json:"content_hash"`
	Verdict        string `json:"verdict"`
	OnChainAssetID string `json:"onchain_asset_id"`
	OnChainOwner   string `json:"onchain_owner"`
	TxHash         string `json:"tx_hash"`
	BlockNumber    uint64 `json:"block_number"`
	Error          string `json:"error,omitempty"`
}

// Chain is the seam to the bound contract (real impl: contract.Registry via
// ChainAdapter in main; tests inject a fake).
type Chain interface {
	Register(ctx context.Context, p contract.RegisterParams) (txHash string, block uint64, assetID [32]byte, err error)
}

// Registrar registers PASS-family assets on-chain with retry + receipt verify.
type Registrar struct {
	chain     Chain
	custodial common.Address
	retries   int
	backoff   time.Duration
}

// New builds a Registrar. custodial is the platform wallet used when the user
// has no linked wallet yet.
func New(chain Chain, custodial common.Address) *Registrar {
	return &Registrar{chain: chain, custodial: custodial, retries: 3, backoff: time.Second}
}

// Handle processes one detection result. Returns (nil, false, nil) when the
// verdict does not lead to registration; (confirmation, true, nil) on success;
// a confirmation carrying Error plus the error itself when the chain failed.
func (r *Registrar) Handle(ctx context.Context, res DetectionResult) (*Confirmation, bool, error) {
	if !registrable[res.Verdict] {
		return nil, false, nil
	}
	if res.AssetID == "" || len(res.ContentHash) != 64 {
		return nil, false, fmt.Errorf("registrar.Handle: malformed result (asset_id=%q)", res.AssetID)
	}
	var contentHash [32]byte
	raw, err := hex.DecodeString(res.ContentHash)
	if err != nil {
		return nil, false, fmt.Errorf("registrar.Handle: content_hash not hex: %w", err)
	}
	copy(contentHash[:], raw)

	owner := r.custodial
	if res.OwnerWallet != "" && common.IsHexAddress(res.OwnerWallet) {
		owner = common.HexToAddress(res.OwnerWallet)
	}

	params := contract.RegisterParams{
		Owner:       owner,
		ContentHash: contentHash,
		// FingerprintRoot stays zero until module3 exports a Merkle root of
		// the winnowing fingerprint set (ADR-001 §2.3, engine work pending).
		CID:      res.CID,
		Nonce:    big.NewInt(0),
		Deadline: big.NewInt(0),
	}

	var txHash string
	var block uint64
	var assetID [32]byte
	backoff := r.backoff
	for attempt := 1; ; attempt++ {
		txHash, block, assetID, err = r.chain.Register(ctx, params)
		if err == nil {
			break
		}
		// Reverts are deterministic — retrying re-burns gas for the same
		// result. Submit/network/timeout errors are worth retrying.
		if attempt >= r.retries || strings.Contains(err.Error(), "reverted") {
			conf := r.confirmation(res, assetID, owner, txHash, block)
			conf.Error = err.Error()
			return conf, true, fmt.Errorf("registrar.Handle: %w", err)
		}
		select {
		case <-ctx.Done():
			return nil, false, fmt.Errorf("registrar.Handle: %w", ctx.Err())
		case <-time.After(backoff):
		}
		backoff *= 2
	}

	return r.confirmation(res, assetID, owner, txHash, block), true, nil
}

func (r *Registrar) confirmation(res DetectionResult, assetID [32]byte, owner common.Address, txHash string, block uint64) *Confirmation {
	return &Confirmation{
		AssetID:        res.AssetID,
		OwnerID:        res.OwnerID,
		ContentHash:    res.ContentHash,
		Verdict:        res.Verdict,
		OnChainAssetID: "0x" + hex.EncodeToString(assetID[:]),
		OnChainOwner:   owner.Hex(),
		TxHash:         txHash,
		BlockNumber:    block,
	}
}
