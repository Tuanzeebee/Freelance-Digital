// Package anchor writes escrow evidence to the chain (spec 05 §8, ADR-004
// Phase 6): one Merkle root per batch of order events, as the data of a
// 0-value transaction the anchor key sends to itself. No contract, no user
// money: the anchor key only pays gas. Anyone verifies a proof by reading the
// tx (from == published anchor address, input == root) — no trust in us.
package anchor

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
)

// Routing keys on fdasmart.events.
const (
	TopicRequested = "anchor.requested"
	TopicConfirmed = "anchor.confirmed"
	TopicFailed    = "anchor.failed"
)

// ErrInvalidRequest marks a message that can never be processed (dropped).
var ErrInvalidRequest = errors.New("anchor: invalid request")

// Client is the slice of an Ethereum client the anchorer uses.
type Client = txsend.Client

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
	*txsend.Sender
	now func() time.Time
}

// New parses the anchor key (hex, with or without 0x). Dev keys come from the
// environment; production loads it from Vault.
func New(client Client, privateKeyHex string, chainID *big.Int, confirmations uint64) (*Anchorer, error) {
	s, err := txsend.New(client, privateKeyHex, chainID, confirmations)
	if err != nil {
		return nil, fmt.Errorf("anchor.New: %w", err)
	}
	return &Anchorer{Sender: s, now: time.Now}, nil
}

var rootRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

// Anchor sends the root and waits for enough confirmations. A chain failure
// is a Result with Reason (escrow retries the batch later); an error means
// the work could not finish (shutdown) and the message must be redelivered.
func (a *Anchorer) Anchor(ctx context.Context, req Requested) (Result, error) {
	if !rootRe.MatchString(req.MerkleRoot) || req.BatchID == "" || req.LeafCount <= 0 {
		return Result{}, fmt.Errorf("%w: bad batch_id, merkle_root or leaf_count", ErrInvalidRequest)
	}
	out := Result{EventID: req.EventID, SchemaVersion: 1, BatchID: req.BatchID,
		MerkleRoot: strings.ToLower(req.MerkleRoot), ChainID: a.ChainID().Int64(), From: a.Address().Hex()}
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

	receipt, err := a.Wait(ctx, tx.Hash())
	switch {
	case ctx.Err() != nil:
		return Result{}, ctx.Err()
	case errors.Is(err, txsend.ErrReverted):
		return fail("TX_REVERTED")
	case errors.Is(err, txsend.ErrTimeout):
		return fail("TX_TIMEOUT")
	case err != nil:
		return Result{}, fmt.Errorf("anchor.Anchor: %w", err)
	}
	out.BlockNumber, out.Confirmations, out.At = receipt.BlockNumber, receipt.Confirmations, a.now().UTC()
	return out, nil
}

// send submits the self-transfer carrying data.
// 21000 + 16 gas per non-zero data byte ≤ 21512 for a 32-byte root.
func (a *Anchorer) send(ctx context.Context, data []byte) (*types.Transaction, error) {
	return a.Submit(ctx, a.Address(), new(big.Int), data, 25_000)
}
