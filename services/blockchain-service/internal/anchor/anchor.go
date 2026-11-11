// Package anchor writes escrow evidence to the chain (spec 05 §8, ADR-004
// Phase 6): one Merkle root per batch of order events, as the data of a
// 0-value transaction the anchor key sends to itself. No contract, no user
// money: the anchor key only pays gas. Anyone verifies a proof by reading the
// tx (from == published anchor address, input == root) — no trust in us.
package anchor

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/rpcretry"
)

// Routing keys on fdasmart.events.
const (
	TopicRequested = "anchor.requested"
	TopicConfirmed = "anchor.confirmed"
	TopicFailed    = "anchor.failed"
)

// ErrInvalidRequest marks a message that can never be processed (dropped).
var ErrInvalidRequest = errors.New("anchor: invalid request")

// Client is the slice of an Ethereum client the anchorer uses; ethclient and
// the simulated backend both satisfy it.
type Client interface {
	PendingNonceAt(ctx context.Context, account common.Address) (uint64, error)
	SuggestGasTipCap(ctx context.Context) (*big.Int, error)
	HeaderByNumber(ctx context.Context, number *big.Int) (*types.Header, error)
	SendTransaction(ctx context.Context, tx *types.Transaction) error
	TransactionReceipt(ctx context.Context, hash common.Hash) (*types.Receipt, error)
	BlockNumber(ctx context.Context) (uint64, error)
}

// Requested is anchor.requested (escrow-service outbox).
type Requested struct {
	EventID    string `json:"event_id"`
	BatchID    string `json:"batch_id"`
	MerkleRoot string `json:"merkle_root"` // 0x + 32 bytes
	LeafCount  int    `json:"leaf_count"`
}

// Result is anchor.confirmed (Reason empty) or anchor.failed (Reason set).
type Result struct {
	EventID       string    `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	BatchID       string    `json:"batch_id"`
	MerkleRoot    string    `json:"merkle_root"`
	ChainID       int64     `json:"chain_id"`
	TxHash        string    `json:"tx_hash,omitempty"`
	From          string    `json:"from,omitempty"`
	BlockNumber   uint64    `json:"block_number,omitempty"`
	Confirmations uint64    `json:"confirmations,omitempty"`
	Reason        string    `json:"reason,omitempty"`
	At            time.Time `json:"at"`
}

// Anchorer sends anchor transactions from one key.
type Anchorer struct {
	client        Client
	key           *ecdsa.PrivateKey
	from          common.Address
	chainID       *big.Int
	Confirmations uint64
	PollInterval  time.Duration
	TxTimeout     time.Duration
	RetryBase     time.Duration
	now           func() time.Time

	sendMu    sync.Mutex // one nonce at a time: messages are handled concurrently
	nextNonce uint64     // guarded by sendMu: nonce after the last accepted send; 0 = ask the node
}

// New parses the anchor key (hex, with or without 0x). Dev keys come from the
// environment; production loads it from Vault.
func New(client Client, privateKeyHex string, chainID *big.Int, confirmations uint64) (*Anchorer, error) {
	key, err := crypto.HexToECDSA(strings.TrimPrefix(privateKeyHex, "0x"))
	if err != nil {
		return nil, fmt.Errorf("anchor.New: parse key: %w", err)
	}
	return &Anchorer{client: client, key: key, from: crypto.PubkeyToAddress(key.PublicKey), chainID: chainID,
		Confirmations: confirmations, PollInterval: 3 * time.Second, TxTimeout: 10 * time.Minute,
		RetryBase: 500 * time.Millisecond, now: time.Now}, nil
}

// Address is the public anchor address verifiers compare tx.from against.
func (a *Anchorer) Address() common.Address { return a.from }

var rootRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

// Anchor sends the root and waits for enough confirmations. A chain failure
// is a Result with Reason (escrow retries the batch later); an error means
// the work could not finish (shutdown) and the message must be redelivered.
func (a *Anchorer) Anchor(ctx context.Context, req Requested) (Result, error) {
	if !rootRe.MatchString(req.MerkleRoot) || req.BatchID == "" || req.LeafCount <= 0 {
		return Result{}, fmt.Errorf("%w: bad batch_id, merkle_root or leaf_count", ErrInvalidRequest)
	}
	out := Result{EventID: req.EventID, SchemaVersion: 1, BatchID: req.BatchID,
		MerkleRoot: strings.ToLower(req.MerkleRoot), ChainID: a.chainID.Int64(), From: a.from.Hex()}
	fail := func(reason string) (Result, error) {
		out.Reason, out.At = reason, a.now().UTC()
		return out, nil
	}
	tx, err := a.send(ctx, common.FromHex(req.MerkleRoot))
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	if err != nil {
		return fail("SEND_FAILED: " + err.Error())
	}
	out.TxHash = tx.Hash().Hex()

	deadline := a.now().Add(a.TxTimeout)
	for {
		receipt, err := rpcretry.Do(ctx, a.RetryBase, func() (*types.Receipt, error) {
			r, err := a.client.TransactionReceipt(ctx, tx.Hash())
			if errors.Is(err, ethereum.NotFound) || (err == nil && r == nil) {
				return nil, rpcretry.ErrPending
			}
			return r, err
		})
		if ctx.Err() != nil {
			return Result{}, ctx.Err()
		}
		if err == nil {
			if receipt.Status != types.ReceiptStatusSuccessful {
				return fail("TX_REVERTED")
			}
			out.BlockNumber = receipt.BlockNumber.Uint64()
			head, err := rpcretry.Do(ctx, a.RetryBase, func() (uint64, error) { return a.client.BlockNumber(ctx) })
			if err == nil && head >= out.BlockNumber && head-out.BlockNumber+1 >= a.Confirmations {
				out.Confirmations, out.At = head-out.BlockNumber+1, a.now().UTC()
				return out, nil
			}
		}
		if a.now().After(deadline) {
			a.resyncNonce() // the tx may have left the pool: do not leave a nonce gap behind it
			return fail("TX_TIMEOUT")
		}
		select {
		case <-ctx.Done():
			return Result{}, ctx.Err()
		case <-time.After(a.PollInterval):
		}
	}
}

// resyncNonce drops the local nonce so the next send asks the node again.
func (a *Anchorer) resyncNonce() {
	a.sendMu.Lock()
	a.nextNonce = 0
	a.sendMu.Unlock()
}

// send signs and submits the self-transfer carrying data. The node's pending
// nonce can lag the tx this key just sent (the pool promotes it asynchronously;
// a load-balanced RPC may answer from another node), so the nonce is never
// below the one after our last accepted send.
func (a *Anchorer) send(ctx context.Context, data []byte) (*types.Transaction, error) {
	a.sendMu.Lock()
	defer a.sendMu.Unlock()
	pending, err := rpcretry.Do(ctx, a.RetryBase, func() (uint64, error) { return a.client.PendingNonceAt(ctx, a.from) })
	if err != nil {
		return nil, err
	}
	nonce := max(pending, a.nextNonce)
	tip, err := rpcretry.Do(ctx, a.RetryBase, func() (*big.Int, error) { return a.client.SuggestGasTipCap(ctx) })
	if err != nil {
		return nil, err
	}
	head, err := rpcretry.Do(ctx, a.RetryBase, func() (*types.Header, error) { return a.client.HeaderByNumber(ctx, nil) })
	if err != nil {
		return nil, err
	}
	feeCap := new(big.Int).Add(new(big.Int).Mul(head.BaseFee, big.NewInt(2)), tip)
	// 21000 + 16 gas per non-zero data byte ≤ 21512 for a 32-byte root
	unsigned := types.NewTx(&types.DynamicFeeTx{ChainID: a.chainID, Nonce: nonce, GasTipCap: tip, GasFeeCap: feeCap,
		Gas: 25_000, To: &a.from, Value: new(big.Int), Data: data})
	tx, err := types.SignTx(unsigned, types.LatestSignerForChainID(a.chainID), a.key)
	if err != nil {
		return nil, fmt.Errorf("sign: %w", err)
	}
	_, err = rpcretry.Do(ctx, a.RetryBase, func() (struct{}, error) {
		err := a.client.SendTransaction(ctx, tx)
		if err != nil && strings.Contains(strings.ToLower(err.Error()), "already known") {
			return struct{}{}, nil // an earlier attempt reached the pool
		}
		return struct{}{}, err
	})
	if err != nil {
		a.nextNonce = 0 // e.g. "nonce too low": another sender used the key; resync from the node
		return nil, err
	}
	a.nextNonce = nonce + 1
	return tx, nil
}
