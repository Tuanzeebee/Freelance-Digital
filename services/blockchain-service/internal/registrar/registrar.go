// Package registrar is the usecase layer of non-custodial registration (spec
// v2 §6): sign EIP-712 attestations the seller submits from their own wallet,
// then verify the seller-reported tx before asset-service marks REGISTERED.
package registrar

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
)

// AttestationRequested is published by asset-service when an asset reaches
// PASSED (or its attestation is about to expire).
type AttestationRequested struct {
	AssetID      string `json:"asset_id"`
	OwnerID      string `json:"owner_id"`
	SellerWallet string `json:"seller_wallet"`
	ContentHash  string `json:"content_hash"`
}

// AttestationIssued carries everything the seller's wallet needs for register().
type AttestationIssued struct {
	EventID         string `json:"event_id"`
	AssetID         string `json:"asset_id"`
	ChainID         int64  `json:"chain_id"`
	Contract        string `json:"contract"`
	AssetIDOnchain  string `json:"asset_id_onchain"`
	Owner           string `json:"owner"`
	ContentHash     string `json:"content_hash"`
	FingerprintRoot string `json:"fingerprint_root"`
	CID             string `json:"cid"`
	Salt            string `json:"salt"`
	Nonce           string `json:"nonce"` // decimal uint256
	Deadline        int64  `json:"deadline"`
	Signature       string `json:"signature"`
}

// TxSubmitted is the seller-reported register() tx — an untrusted hint.
type TxSubmitted struct {
	AssetID      string `json:"asset_id"`
	OwnerID      string `json:"owner_id"`
	SellerWallet string `json:"seller_wallet"`
	ContentHash  string `json:"content_hash"`
	TxHash       string `json:"tx_hash"`
}

// Confirmation is the registry.confirmed payload for asset-service.
type Confirmation struct {
	EventID        string `json:"event_id"`
	AssetID        string `json:"asset_id"`
	OwnerID        string `json:"owner_id"`
	ContentHash    string `json:"content_hash"`
	OnChainAssetID string `json:"onchain_asset_id"`
	OnChainOwner   string `json:"onchain_owner"`
	TxHash         string `json:"tx_hash"`
	BlockNumber    uint64 `json:"block_number"`
	Error          string `json:"error,omitempty"`
}

// ErrInvalidRequest marks a malformed event; redelivery cannot fix it.
var ErrInvalidRequest = errors.New("invalid request")

// Signer signs EIP-712 digests with the registrar key (wallet.Wallet).
type Signer interface {
	SignHash(digest [32]byte) ([]byte, error)
}

// Chain is the read side of the registry (contract.Registry).
type Chain interface {
	Address() common.Address
	Mined(ctx context.Context, hash common.Hash) (*types.Receipt, *types.Transaction, error)
	Registered(receipt *types.Receipt, assetID [32]byte, owner common.Address, contentHash [32]byte) bool
}

// Registrar issues attestations and verifies registrations.
type Registrar struct {
	chain   Chain
	signer  Signer
	chainID *big.Int

	AttestationTTL time.Duration // spec: 30 minutes
	TxTimeout      time.Duration // how long a reported tx may stay unmined
	PollInterval   time.Duration
	now            func() time.Time
}

// New builds a Registrar for chainID.
func New(chain Chain, signer Signer, chainID *big.Int) *Registrar {
	return &Registrar{
		chain: chain, signer: signer, chainID: chainID,
		AttestationTTL: 30 * time.Minute, TxTimeout: 30 * time.Minute, PollInterval: 3 * time.Second,
		now: time.Now,
	}
}

var (
	contentHashRe = regexp.MustCompile(`^(0x)?[0-9a-fA-F]{64}$`)
	txHashRe      = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
)

func parseCommon(wallet, contentHash string) (common.Address, [32]byte, error) {
	var h [32]byte
	if !common.IsHexAddress(wallet) || common.HexToAddress(wallet) == (common.Address{}) {
		return common.Address{}, h, fmt.Errorf("%w: seller_wallet %q", ErrInvalidRequest, wallet)
	}
	if !contentHashRe.MatchString(contentHash) {
		return common.Address{}, h, fmt.Errorf("%w: content_hash", ErrInvalidRequest)
	}
	raw, _ := hex.DecodeString(strings.TrimPrefix(contentHash, "0x"))
	copy(h[:], raw)
	return common.HexToAddress(wallet), h, nil
}

// Issue signs a RegisterAttestation binding the asset to the seller's wallet:
// the resulting register() call can only ever make the seller the owner, no
// matter who submits it.
func (r *Registrar) Issue(req AttestationRequested) (*AttestationIssued, error) {
	if _, err := uuid.Parse(req.AssetID); err != nil {
		return nil, fmt.Errorf("registrar.Issue: %w: asset_id", ErrInvalidRequest)
	}
	owner, contentHash, err := parseCommon(req.SellerWallet, req.ContentHash)
	if err != nil {
		return nil, fmt.Errorf("registrar.Issue: %w", err)
	}
	nonceBytes := make([]byte, 32)
	if _, err := rand.Read(nonceBytes); err != nil {
		return nil, fmt.Errorf("registrar.Issue: nonce: %w", err)
	}
	deadline := r.now().Add(r.AttestationTTL).Unix()
	a := contract.Attestation{
		AssetID: contract.AssetID(contentHash, owner), Owner: owner, ContentHash: contentHash,
		// FingerprintRoot stays zero until module3 exports a Merkle root of
		// the winnowing fingerprint set; CID empty: originals are private.
		Nonce: new(big.Int).SetBytes(nonceBytes), Deadline: big.NewInt(deadline),
	}
	sig, err := r.signer.SignHash(contract.Digest(r.chainID, r.chain.Address(), a))
	if err != nil {
		return nil, fmt.Errorf("registrar.Issue: %w", err)
	}
	return &AttestationIssued{
		EventID: uuid.NewString(), AssetID: req.AssetID, ChainID: r.chainID.Int64(),
		Contract: r.chain.Address().Hex(), AssetIDOnchain: hexutil.Encode(a.AssetID[:]),
		Owner: owner.Hex(), ContentHash: hexutil.Encode(contentHash[:]),
		FingerprintRoot: hexutil.Encode(a.FingerprintRoot[:]), CID: a.CID, Salt: hexutil.Encode(a.Salt[:]),
		Nonce: a.Nonce.String(), Deadline: deadline, Signature: hexutil.Encode(sig),
	}, nil
}

// Verify waits for the reported tx and checks it really registered THIS
// asset for THIS seller on OUR contract (project rule: verify the receipt
// before the DB changes). It always returns a confirmation; Error is set when
// the asset must go back to PASSED. A malformed request returns an error.
func (r *Registrar) Verify(ctx context.Context, req TxSubmitted) (*Confirmation, error) {
	owner, contentHash, err := parseCommon(req.SellerWallet, req.ContentHash)
	if err != nil {
		return nil, fmt.Errorf("registrar.Verify: %w", err)
	}
	if !txHashRe.MatchString(req.TxHash) {
		return nil, fmt.Errorf("registrar.Verify: %w: tx_hash", ErrInvalidRequest)
	}
	assetID := contract.AssetID(contentHash, owner)
	conf := &Confirmation{
		EventID: uuid.NewString(), AssetID: req.AssetID, OwnerID: req.OwnerID,
		ContentHash: strings.TrimPrefix(strings.ToLower(req.ContentHash), "0x"),
		OnChainAssetID: hexutil.Encode(assetID[:]), OnChainOwner: owner.Hex(), TxHash: strings.ToLower(req.TxHash),
	}

	receipt, tx, err := r.waitMined(ctx, common.HexToHash(req.TxHash))
	if ctx.Err() != nil {
		// Shutting down is not a failed registration: redeliver later.
		return nil, fmt.Errorf("registrar.Verify: %w", ctx.Err())
	}
	if err != nil {
		conf.Error = err.Error()
		return conf, nil
	}
	conf.BlockNumber = receipt.BlockNumber.Uint64()
	switch {
	case receipt.Status != types.ReceiptStatusSuccessful:
		conf.Error = "TX_REVERTED"
	case tx.To() == nil || *tx.To() != r.chain.Address():
		conf.Error = "WRONG_CONTRACT"
	case !r.chain.Registered(receipt, assetID, owner, contentHash):
		conf.Error = "NOT_THIS_ASSET: tx did not register this asset for the seller's wallet"
	}
	return conf, nil
}

// waitMined polls until the tx is mined or TxTimeout passes. RPC errors are
// retried on the same cadence (transient node failures must not fail a
// registration that did happen).
func (r *Registrar) waitMined(ctx context.Context, hash common.Hash) (*types.Receipt, *types.Transaction, error) {
	deadline := r.now().Add(r.TxTimeout)
	for {
		receipt, tx, err := r.chain.Mined(ctx, hash)
		if err == nil {
			return receipt, tx, nil
		}
		if !errors.Is(err, contract.ErrPending) {
			log.Printf("registrar: receipt %s: %v (retrying)", hash, err)
		}
		if r.now().After(deadline) {
			return nil, nil, fmt.Errorf("TX_TIMEOUT: not mined within %s", r.TxTimeout)
		}
		select {
		case <-ctx.Done():
			return nil, nil, ctx.Err()
		case <-time.After(r.PollInterval):
		}
	}
}
