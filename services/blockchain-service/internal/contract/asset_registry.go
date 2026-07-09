// Package contract binds AssetRegistry.sol through its embedded ABI
// (exported from contracts/artifacts — re-export after contract changes).
package contract

import (
	"context"
	_ "embed"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/accounts/abi/bind"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
)

//go:embed AssetRegistry.abi.json
var abiJSON string

// RegisterParams mirrors AssetRegistry.register calldata. The service uses
// the registrar path (msg.sender holds REGISTRAR_ROLE), so Attestation stays
// empty; the EIP-712 user-carried path reuses the same struct later.
type RegisterParams struct {
	Owner           common.Address
	ContentHash     [32]byte
	FingerprintRoot [32]byte
	CID             string
	Salt            [32]byte
	Nonce           *big.Int
	Deadline        *big.Int
	Attestation     []byte
}

// AssetID derives the on-chain id: keccak256(contentHash ‖ owner).
func AssetID(contentHash [32]byte, owner common.Address) [32]byte {
	return [32]byte(crypto.Keccak256(contentHash[:], owner.Bytes()))
}

// Registry wraps the deployed AssetRegistry for the calls this service makes.
type Registry struct {
	client  *ethclient.Client
	bound   *bind.BoundContract
	abi     abi.ABI
	address common.Address
}

// New binds the registry at address over the given RPC client.
func New(client *ethclient.Client, address common.Address) (*Registry, error) {
	parsed, err := abi.JSON(strings.NewReader(abiJSON))
	if err != nil {
		return nil, fmt.Errorf("contract.New: parse abi: %w", err)
	}
	return &Registry{
		client:  client,
		bound:   bind.NewBoundContract(address, parsed, client, client, client),
		abi:     parsed,
		address: address,
	}, nil
}

func (r *Registry) Address() common.Address { return r.address }

// Register submits the register tx and waits for its receipt. The receipt is
// verified (status success + AssetRegistered event present) before returning —
// project rule: never trust a submitted tx without its receipt.
func (r *Registry) Register(ctx context.Context, opts *bind.TransactOpts, p RegisterParams) (*types.Receipt, [32]byte, error) {
	assetID := AssetID(p.ContentHash, p.Owner)
	opts.Context = ctx
	tx, err := r.bound.Transact(opts, "register",
		assetID, p.Owner, p.ContentHash, p.FingerprintRoot, p.CID,
		p.Salt, p.Nonce, p.Deadline, p.Attestation,
	)
	if err != nil {
		return nil, assetID, fmt.Errorf("contract.Register: submit: %w", err)
	}
	receipt, err := bind.WaitMined(ctx, r.client, tx)
	if err != nil {
		return nil, assetID, fmt.Errorf("contract.Register: wait mined: %w", err)
	}
	if receipt.Status != types.ReceiptStatusSuccessful {
		return receipt, assetID, fmt.Errorf("contract.Register: tx %s reverted", tx.Hash())
	}
	if !r.hasRegisteredEvent(receipt, assetID) {
		return receipt, assetID, fmt.Errorf("contract.Register: tx %s missing AssetRegistered event", tx.Hash())
	}
	return receipt, assetID, nil
}

func (r *Registry) hasRegisteredEvent(receipt *types.Receipt, assetID [32]byte) bool {
	topic := r.abi.Events["AssetRegistered"].ID
	for _, l := range receipt.Logs {
		if l.Address == r.address && len(l.Topics) >= 2 && l.Topics[0] == topic &&
			l.Topics[1] == common.Hash(assetID) {
			return true
		}
	}
	return false
}

// OwnerOf reads the current owner via getAsset (free view call).
func (r *Registry) OwnerOf(ctx context.Context, assetID [32]byte) (common.Address, error) {
	var out []any
	err := r.bound.Call(&bind.CallOpts{Context: ctx}, &out, "getAsset", assetID)
	if err != nil {
		return common.Address{}, fmt.Errorf("contract.OwnerOf: %w", err)
	}
	asset, ok := out[0].(struct {
		Owner           common.Address `json:"owner"`
		ContentHash     [32]byte       `json:"contentHash"`
		FingerprintRoot [32]byte       `json:"fingerprintRoot"`
		Cid             string         `json:"cid"`
		CommittedAt     uint64         `json:"committedAt"`
		RegisteredAt    uint64         `json:"registeredAt"`
		Status          uint8          `json:"status"`
	})
	if !ok {
		return common.Address{}, fmt.Errorf("contract.OwnerOf: unexpected getAsset output %T", out[0])
	}
	return asset.Owner, nil
}
