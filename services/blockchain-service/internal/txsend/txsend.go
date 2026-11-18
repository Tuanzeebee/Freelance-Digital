// Package txsend sends transactions from one key: nonce handling, the shared
// retry rule and waiting for confirmations. The anchorer, the escrow relayer
// and the testnet faucet each own a Sender with their own key.
package txsend

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/rpcretry"
)

// Outcomes of Wait that are not infrastructure failures.
var (
	ErrReverted = errors.New("txsend: transaction reverted")
	ErrTimeout  = errors.New("txsend: transaction not confirmed in time")
)

// Client is the slice of an Ethereum client a Sender uses; ethclient and the
// simulated backend both satisfy it.
type Client interface {
	PendingNonceAt(ctx context.Context, account common.Address) (uint64, error)
	SuggestGasTipCap(ctx context.Context) (*big.Int, error)
	HeaderByNumber(ctx context.Context, number *big.Int) (*types.Header, error)
	SendTransaction(ctx context.Context, tx *types.Transaction) error
	TransactionReceipt(ctx context.Context, hash common.Hash) (*types.Receipt, error)
	BlockNumber(ctx context.Context) (uint64, error)
}

// Receipt is a mined, successful transaction with enough confirmations.
type Receipt struct {
	TxHash        common.Hash
	BlockNumber   uint64
	Confirmations uint64
}

// Sender sends transactions from one key.
type Sender struct {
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

// New parses the key (hex, with or without 0x). Dev keys come from the
// environment; production loads them from Vault.
func New(client Client, privateKeyHex string, chainID *big.Int, confirmations uint64) (*Sender, error) {
	key, err := crypto.HexToECDSA(strings.TrimPrefix(privateKeyHex, "0x"))
	if err != nil {
		return nil, fmt.Errorf("txsend.New: parse key: %w", err)
	}
	return &Sender{client: client, key: key, from: crypto.PubkeyToAddress(key.PublicKey), chainID: chainID,
		Confirmations: confirmations, PollInterval: 3 * time.Second, TxTimeout: 10 * time.Minute,
		RetryBase: 500 * time.Millisecond, now: time.Now}, nil
}

// Address is the sending account.
func (s *Sender) Address() common.Address { return s.from }

// ChainID is the chain this sender signs for.
func (s *Sender) ChainID() *big.Int { return s.chainID }

// Send submits a transaction and waits for it. tx is non-nil once submitted,
// also when waiting fails.
func (s *Sender) Send(ctx context.Context, to common.Address, value *big.Int, data []byte, gas uint64) (*types.Transaction, Receipt, error) {
	tx, err := s.Submit(ctx, to, value, data, gas)
	if err != nil {
		return nil, Receipt{}, err
	}
	r, err := s.Wait(ctx, tx.Hash())
	return tx, r, err
}

// Wait polls until the transaction has enough confirmations. It returns
// ErrReverted, ErrTimeout, or the context error on shutdown.
func (s *Sender) Wait(ctx context.Context, hash common.Hash) (Receipt, error) {
	deadline := s.now().Add(s.TxTimeout)
	for {
		receipt, err := rpcretry.Do(ctx, s.RetryBase, func() (*types.Receipt, error) {
			r, err := s.client.TransactionReceipt(ctx, hash)
			if errors.Is(err, ethereum.NotFound) || (err == nil && r == nil) {
				return nil, rpcretry.ErrPending
			}
			return r, err
		})
		if ctx.Err() != nil {
			return Receipt{}, ctx.Err()
		}
		if err == nil {
			if receipt.Status != types.ReceiptStatusSuccessful {
				return Receipt{TxHash: hash, BlockNumber: receipt.BlockNumber.Uint64()}, ErrReverted
			}
			block := receipt.BlockNumber.Uint64()
			head, err := rpcretry.Do(ctx, s.RetryBase, func() (uint64, error) { return s.client.BlockNumber(ctx) })
			if err == nil && head >= block && head-block+1 >= s.Confirmations {
				return Receipt{TxHash: hash, BlockNumber: block, Confirmations: head - block + 1}, nil
			}
		}
		if s.now().After(deadline) {
			s.resyncNonce() // the tx may have left the pool: do not leave a nonce gap behind it
			return Receipt{TxHash: hash}, ErrTimeout
		}
		select {
		case <-ctx.Done():
			return Receipt{}, ctx.Err()
		case <-time.After(s.PollInterval):
		}
	}
}

// resyncNonce drops the local nonce so the next send asks the node again.
func (s *Sender) resyncNonce() {
	s.sendMu.Lock()
	s.nextNonce = 0
	s.sendMu.Unlock()
}

// Submit signs and sends a transaction. The node's pending nonce can lag the
// tx this key just sent (the pool promotes it asynchronously; a load-balanced
// RPC may answer from another node), so the nonce is never below the one after
// our last accepted send.
func (s *Sender) Submit(ctx context.Context, to common.Address, value *big.Int, data []byte, gas uint64) (*types.Transaction, error) {
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	pending, err := rpcretry.Do(ctx, s.RetryBase, func() (uint64, error) { return s.client.PendingNonceAt(ctx, s.from) })
	if err != nil {
		return nil, err
	}
	nonce := max(pending, s.nextNonce)
	tip, err := rpcretry.Do(ctx, s.RetryBase, func() (*big.Int, error) { return s.client.SuggestGasTipCap(ctx) })
	if err != nil {
		return nil, err
	}
	head, err := rpcretry.Do(ctx, s.RetryBase, func() (*types.Header, error) { return s.client.HeaderByNumber(ctx, nil) })
	if err != nil {
		return nil, err
	}
	feeCap := new(big.Int).Add(new(big.Int).Mul(head.BaseFee, big.NewInt(2)), tip)
	unsigned := types.NewTx(&types.DynamicFeeTx{ChainID: s.chainID, Nonce: nonce, GasTipCap: tip, GasFeeCap: feeCap,
		Gas: gas, To: &to, Value: value, Data: data})
	tx, err := types.SignTx(unsigned, types.LatestSignerForChainID(s.chainID), s.key)
	if err != nil {
		return nil, fmt.Errorf("sign: %w", err)
	}
	_, err = rpcretry.Do(ctx, s.RetryBase, func() (struct{}, error) {
		err := s.client.SendTransaction(ctx, tx)
		if err != nil && strings.Contains(strings.ToLower(err.Error()), "already known") {
			return struct{}{}, nil // an earlier attempt reached the pool
		}
		return struct{}{}, err
	})
	if err != nil {
		s.nextNonce = 0 // e.g. "nonce too low": another sender used the key; resync from the node
		return nil, err
	}
	s.nextNonce = nonce + 1
	return tx, nil
}
