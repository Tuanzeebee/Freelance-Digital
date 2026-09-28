// Package payment verifies wallet-rail payments on Avalanche Fuji (ADR-004
// P13): a buyer sends native AVAX from their own wallet to the platform
// treasury with the order reference as tx data. The client-reported tx hash
// is only a hint; this package reads the chain and reports what actually
// happened. It never decides that an order is paid — escrow-service compares
// value and sender with its own snapshot — and it holds no private key.
package payment

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/rpcretry"
)

// Routing keys on fdasmart.events.
const (
	TopicChainSubmitted = "payment.chain_submitted"
	TopicChainConfirmed = "payment.chain_confirmed"
	TopicChainRejected  = "payment.chain_rejected"
)

// Rejection reasons published in payment.chain_rejected.
const (
	ReasonWrongChain       = "WRONG_CHAIN"
	ReasonWrongDestination = "WRONG_DESTINATION"
	ReasonWrongReference   = "WRONG_REFERENCE"
	ReasonReverted         = "TX_REVERTED"
	ReasonTimeout          = "TX_TIMEOUT"
)

// ErrInvalidRequest marks a message that can never be processed (dropped).
var ErrInvalidRequest = errors.New("payment: invalid request")

// RPC is the slice of an Ethereum client the verifier reads. ethclient.Client
// and the simulated backend both satisfy it.
type RPC interface {
	TransactionReceipt(ctx context.Context, hash common.Hash) (*types.Receipt, error)
	TransactionByHash(ctx context.Context, hash common.Hash) (*types.Transaction, bool, error)
	BlockNumber(ctx context.Context) (uint64, error)
}

// Submitted is payment.chain_submitted (escrow-service outbox).
type Submitted struct {
	EventID      string `json:"event_id"`
	OrderID      string `json:"order_id"`
	ChainID      int64  `json:"chain_id"`
	TxHash       string `json:"tx_hash"`
	ExpectedTo   string `json:"expected_to"`
	ExpectedData string `json:"expected_data"`
}

// Outcome is published as payment.chain_confirmed (Reason empty) or
// payment.chain_rejected (Reason set; chain fields filled when known).
type Outcome struct {
	EventID       string    `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	OrderID       string    `json:"order_id"`
	ChainID       int64     `json:"chain_id"`
	TxHash        string    `json:"tx_hash"`
	From          string    `json:"from,omitempty"`
	To            string    `json:"to,omitempty"`
	AmountWei     string    `json:"amount_wei,omitempty"`
	Data          string    `json:"data,omitempty"`
	BlockNumber   uint64    `json:"block_number,omitempty"`
	Confirmations uint64    `json:"confirmations,omitempty"`
	Reason        string    `json:"reason,omitempty"`
	At            time.Time `json:"at"`
}

// Verifier checks one submitted tx against the treasury and order reference.
type Verifier struct {
	client        RPC
	chainID       *big.Int
	treasury      common.Address
	Confirmations uint64
	PollInterval  time.Duration
	TxTimeout     time.Duration
	RetryBase     time.Duration // first backoff of the 3 RPC retries
	now           func() time.Time
}

// New returns a Verifier with production timings.
func New(client RPC, chainID *big.Int, treasury common.Address, confirmations uint64) *Verifier {
	return &Verifier{client: client, chainID: chainID, treasury: treasury, Confirmations: confirmations,
		PollInterval: 3 * time.Second, TxTimeout: 30 * time.Minute, RetryBase: 500 * time.Millisecond, now: time.Now}
}

var (
	txHashRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)
	refRe    = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`) // 32-byte order reference
)

var errPending = rpcretry.ErrPending

// Verify waits until the tx is mined with enough confirmations, then returns
// the outcome and whether it is a confirmation. An error means the check
// could not finish (shutdown) and the message must be redelivered.
func (v *Verifier) Verify(ctx context.Context, s Submitted) (Outcome, bool, error) {
	if !txHashRe.MatchString(s.TxHash) || !refRe.MatchString(s.ExpectedData) {
		return Outcome{}, false, fmt.Errorf("%w: bad tx_hash or expected_data", ErrInvalidRequest)
	}
	out := Outcome{EventID: s.EventID, SchemaVersion: 1, OrderID: s.OrderID, ChainID: s.ChainID,
		TxHash: strings.ToLower(s.TxHash)}
	reject := func(reason string) (Outcome, bool, error) {
		out.Reason, out.At = reason, v.now().UTC()
		return out, false, nil
	}
	if s.ChainID != v.chainID.Int64() {
		return reject(ReasonWrongChain)
	}
	if !common.IsHexAddress(s.ExpectedTo) || common.HexToAddress(s.ExpectedTo) != v.treasury {
		return reject(ReasonWrongDestination)
	}
	wantData := common.FromHex(s.ExpectedData)
	hash := common.HexToHash(s.TxHash)

	deadline := v.now().Add(v.TxTimeout)
	for {
		receipt, tx, err := v.mined(ctx, hash)
		switch {
		case ctx.Err() != nil:
			return Outcome{}, false, ctx.Err()
		case err == nil:
			out.BlockNumber = receipt.BlockNumber.Uint64()
			if tx.To() != nil {
				out.To = tx.To().Hex()
			}
			out.AmountWei, out.Data = tx.Value().String(), hexutil.Encode(tx.Data())
			if from, err := types.Sender(types.LatestSignerForChainID(v.chainID), tx); err == nil {
				out.From = from.Hex()
			}
			if receipt.Status != types.ReceiptStatusSuccessful {
				return reject(ReasonReverted)
			}
			if tx.To() == nil || *tx.To() != v.treasury {
				return reject(ReasonWrongDestination)
			}
			if !bytes.Equal(tx.Data(), wantData) {
				return reject(ReasonWrongReference)
			}
			head, err := rpcretry.Do(ctx, v.RetryBase, func() (uint64, error) { return v.client.BlockNumber(ctx) })
			if err == nil && head >= out.BlockNumber && head-out.BlockNumber+1 >= v.Confirmations {
				out.Confirmations, out.At = head-out.BlockNumber+1, v.now().UTC()
				return out, true, nil
			}
			// Not deep enough yet: re-read the receipt next round, so a
			// reorg that drops the tx sends us back to pending.
		case !errors.Is(err, errPending):
			// RPC still failing after 3 retries: keep polling until the deadline.
		}
		if v.now().After(deadline) {
			return reject(ReasonTimeout)
		}
		select {
		case <-ctx.Done():
			return Outcome{}, false, ctx.Err()
		case <-time.After(v.PollInterval):
		}
	}
}

// mined returns the receipt and tx, errPending when not mined yet.
func (v *Verifier) mined(ctx context.Context, hash common.Hash) (*types.Receipt, *types.Transaction, error) {
	receipt, err := rpcretry.Do(ctx, v.RetryBase, func() (*types.Receipt, error) {
		r, err := v.client.TransactionReceipt(ctx, hash)
		if errors.Is(err, ethereum.NotFound) || (err == nil && r == nil) {
			return nil, errPending
		}
		return r, err
	})
	if err != nil {
		return nil, nil, err
	}
	tx, err := rpcretry.Do(ctx, v.RetryBase, func() (*types.Transaction, error) {
		tx, _, err := v.client.TransactionByHash(ctx, hash)
		if errors.Is(err, ethereum.NotFound) {
			return nil, errPending
		}
		return tx, err
	})
	if err != nil {
		return nil, nil, err
	}
	return receipt, tx, nil
}
