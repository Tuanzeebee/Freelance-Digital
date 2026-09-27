// Package contract binds AssetRegistry.sol through its embedded ABI
// (exported from contracts/artifacts — re-export after contract changes).
// The service never sends transactions (spec v2 §4): it signs EIP-712
// attestations the seller submits from their own wallet, then reads receipts.
package contract

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/accounts/abi/bind"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
)

//go:embed AssetRegistry.abi.json
var abiJSON string

// Attestation is the RegisterAttestation struct the contract verifies, plus
// the register() arguments that are not part of the signed struct (Salt).
type Attestation struct {
	AssetID         [32]byte
	Owner           common.Address
	ContentHash     [32]byte
	FingerprintRoot [32]byte
	CID             string
	Salt            [32]byte
	Nonce           *big.Int
	Deadline        *big.Int
}

// AssetID derives the on-chain id: keccak256(contentHash ‖ owner).
func AssetID(contentHash [32]byte, owner common.Address) [32]byte {
	return [32]byte(crypto.Keccak256(contentHash[:], owner.Bytes()))
}

var (
	domainTypeHash = crypto.Keccak256Hash([]byte("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"))
	// Must match AssetRegistry.ATTESTATION_TYPEHASH byte for byte.
	attestationTypeHash = crypto.Keccak256Hash([]byte("RegisterAttestation(bytes32 assetId,address owner,bytes32 contentHash,bytes32 fingerprintRoot,bytes32 cidHash,uint256 nonce,uint256 deadline)"))
)

func word(b []byte) []byte { return common.LeftPadBytes(b, 32) }

// Digest is the EIP-712 hash AssetRegistry recovers the registrar from:
// keccak256(0x1901 ‖ domainSeparator ‖ structHash), domain ("AssetRegistry", "1").
func Digest(chainID *big.Int, verifyingContract common.Address, a Attestation) [32]byte {
	domain := crypto.Keccak256(
		domainTypeHash[:],
		crypto.Keccak256([]byte("AssetRegistry")),
		crypto.Keccak256([]byte("1")),
		word(chainID.Bytes()),
		word(verifyingContract.Bytes()),
	)
	structHash := crypto.Keccak256(
		attestationTypeHash[:],
		a.AssetID[:],
		word(a.Owner.Bytes()),
		a.ContentHash[:],
		a.FingerprintRoot[:],
		crypto.Keccak256([]byte(a.CID)),
		word(a.Nonce.Bytes()),
		word(a.Deadline.Bytes()),
	)
	return [32]byte(crypto.Keccak256([]byte{0x19, 0x01}, domain, structHash))
}

// Backend is the RPC surface the verifier needs (ethclient.Client or the
// simulated backend in tests).
type Backend interface {
	bind.ContractBackend
	TransactionReceipt(ctx context.Context, hash common.Hash) (*types.Receipt, error)
	TransactionByHash(ctx context.Context, hash common.Hash) (*types.Transaction, bool, error)
}

// Registry wraps the deployed AssetRegistry for the reads this service makes.
type Registry struct {
	client  Backend
	bound   *bind.BoundContract
	abi     abi.ABI
	address common.Address
}

// New binds the registry at address over the given RPC client.
func New(client Backend, address common.Address) (*Registry, error) {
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

// ErrPending means the transaction is not mined (or not known) yet.
var ErrPending = errors.New("contract: transaction pending")

// Mined returns the receipt and the transaction for hash, or ErrPending.
func (r *Registry) Mined(ctx context.Context, hash common.Hash) (*types.Receipt, *types.Transaction, error) {
	receipt, err := r.client.TransactionReceipt(ctx, hash)
	if errors.Is(err, ethereum.NotFound) || (err == nil && receipt == nil) {
		return nil, nil, ErrPending
	}
	if err != nil {
		return nil, nil, fmt.Errorf("contract.Mined: receipt: %w", err)
	}
	tx, _, err := r.client.TransactionByHash(ctx, hash)
	if err != nil {
		return nil, nil, fmt.Errorf("contract.Mined: tx: %w", err)
	}
	return receipt, tx, nil
}

// Registered reports whether receipt carries AssetRegistered(assetId, owner,
// contentHash) emitted by this registry.
func (r *Registry) Registered(receipt *types.Receipt, assetID [32]byte, owner common.Address, contentHash [32]byte) bool {
	ev := r.abi.Events["AssetRegistered"]
	for _, l := range receipt.Logs {
		if l.Address != r.address || len(l.Topics) < 3 || l.Topics[0] != ev.ID ||
			l.Topics[1] != common.Hash(assetID) || common.BytesToAddress(l.Topics[2].Bytes()) != owner {
			continue
		}
		vals, err := ev.Inputs.NonIndexed().Unpack(l.Data)
		if err != nil || len(vals) < 1 {
			continue
		}
		if h, ok := vals[0].([32]byte); ok && h == contentHash {
			return true
		}
	}
	return false
}
