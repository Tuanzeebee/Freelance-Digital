// Package relay is the chain side of the testnet wallet sandbox (ADR-054). It
// signs deposit quotes, reads deals at a confirmed block, and sends release,
// refund and faucet transactions. escrow-service decides; this package only
// executes, and the contract limits where escrowed money can go.
package relay

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math/big"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/rpcretry"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/wallet"
)

// Routing keys on fdasmart.events.
const (
	TopicQuoteRequested = "escrow.quote_requested"
	TopicQuoteSigned    = "escrow.quote_signed"
	TopicLookup         = "payment.escrow_lookup"
	TopicFunded         = "payment.escrow_funded"
	TopicCommand        = "chain.command"
	TopicCommandResult  = "chain.command_result"
)

// Command kinds and result statuses.
const (
	KindRelease = "release"
	KindRefund  = "refund"
	KindFaucet  = "faucet_send"

	StatusSucceeded = "SUCCEEDED"
	StatusFailed    = "FAILED"
)

// Faucet failure reasons shown to the user.
const (
	ReasonFaucetLow     = "FAUCET_LOW"
	ReasonBalanceEnough = "BALANCE_ENOUGH"
	reasonFaucetOff     = "FAUCET_DISABLED"
	reasonTooLarge      = "AMOUNT_TOO_LARGE"
)

// faucetGas covers a transfer to a plain wallet; unused gas is refunded.
const faucetGas = 50_000

// ErrInvalidRequest marks a message that can never be processed (dropped).
var ErrInvalidRequest = errors.New("relay: invalid request")

// QuoteRequested is escrow.quote_requested.
type QuoteRequested struct {
	EventID   string `json:"event_id"`
	OrderID   string `json:"order_id"`
	ChainID   int64  `json:"chain_id"`
	Contract  string `json:"contract"`
	OrderRef  string `json:"order_ref"`
	Buyer     string `json:"buyer"`
	Seller    string `json:"seller"`
	AmountWei string `json:"amount_wei"`
	Deadline  int64  `json:"deadline"`
}

// QuoteSigned is escrow.quote_signed.
type QuoteSigned struct {
	EventID   string `json:"event_id"`
	OrderID   string `json:"order_id"`
	Contract  string `json:"contract"`
	Signature string `json:"signature"`
	Deadline  int64  `json:"deadline"`
}

// Lookup is payment.escrow_lookup.
type Lookup struct {
	EventID   string `json:"event_id"`
	OrderID   string `json:"order_id"`
	ChainID   int64  `json:"chain_id"`
	OrderRef  string `json:"order_ref"`
	Buyer     string `json:"buyer"`
	Seller    string `json:"seller"`
	AmountWei string `json:"amount_wei"`
}

// Funded is payment.escrow_funded.
type Funded struct {
	EventID       string    `json:"event_id"`
	OrderID       string    `json:"order_id"`
	ChainID       int64     `json:"chain_id"`
	Contract      string    `json:"contract"`
	OrderRef      string    `json:"order_ref"`
	Buyer         string    `json:"buyer"`
	AmountWei     string    `json:"amount_wei"`
	Confirmations uint64    `json:"confirmations"`
	At            time.Time `json:"at"`
}

// Command is chain.command.
type Command struct {
	EventID         string `json:"event_id"`
	CommandID       string `json:"command_id"`
	Kind            string `json:"kind"`
	ChainID         int64  `json:"chain_id"`
	OrderRef        string `json:"order_ref"`
	SellerAmountWei string `json:"seller_amount_wei"`
	FeeWei          string `json:"fee_wei"`
	AmountWei       string `json:"amount_wei"`
	To              string `json:"to"`
}

// Result is chain.command_result.
type Result struct {
	EventID   string    `json:"event_id"`
	CommandID string    `json:"command_id"`
	Kind      string    `json:"kind"`
	Status    string    `json:"status"`
	TxHash    string    `json:"tx_hash,omitempty"`
	Reason    string    `json:"reason,omitempty"`
	At        time.Time `json:"at"`
}

// Client is the RPC surface of the relay.
type Client interface {
	txsend.Client
	contract.Caller
	BalanceAt(ctx context.Context, account common.Address, block *big.Int) (*big.Int, error)
	EstimateGas(ctx context.Context, msg ethereum.CallMsg) (uint64, error)
}

// FaucetLimits bound the testnet faucet.
type FaucetLimits struct {
	MaxSend      *big.Int // largest single send
	MaxRecipient *big.Int // a wallet holding this much gets nothing more
	Floor        *big.Int // the faucet keeps at least this much
}

// Relay executes sandbox work on one chain.
type Relay struct {
	client        Client
	escrow        *contract.ProvaEscrow
	chainID       *big.Int
	signer        *wallet.Wallet
	arbiter       *txsend.Sender
	faucet        *txsend.Sender // nil = top-ups fail with FAUCET_DISABLED
	limits        FaucetLimits
	confirmations uint64
	retryBase     time.Duration
	now           func() time.Time

	mu         sync.Mutex
	faucetSent map[string]string // command id → tx hash
}

// New builds a Relay; faucet may be nil.
func New(client Client, escrow *contract.ProvaEscrow, chainID *big.Int, signer *wallet.Wallet,
	arbiter, faucet *txsend.Sender, limits FaucetLimits, confirmations uint64) *Relay {
	return &Relay{client: client, escrow: escrow, chainID: chainID, signer: signer, arbiter: arbiter, faucet: faucet,
		limits: limits, confirmations: confirmations, retryBase: 500 * time.Millisecond, now: time.Now,
		faucetSent: map[string]string{}}
}

var refRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

func parseRef(s string) ([32]byte, error) {
	if !refRe.MatchString(s) {
		return [32]byte{}, fmt.Errorf("%w: bad order_ref", ErrInvalidRequest)
	}
	return [32]byte(common.FromHex(s)), nil
}

func parseAddress(name, s string) (common.Address, error) {
	if !common.IsHexAddress(s) {
		return common.Address{}, fmt.Errorf("%w: bad %s", ErrInvalidRequest, name)
	}
	return common.HexToAddress(s), nil
}

func parseWei(name, s string, allowZero bool) (*big.Int, error) {
	v, ok := new(big.Int).SetString(s, 10)
	if !ok || v.Sign() < 0 || (v.Sign() == 0 && !allowZero) {
		return nil, fmt.Errorf("%w: bad %s", ErrInvalidRequest, name)
	}
	return v, nil
}

func (r *Relay) checkChain(id int64) error {
	if id != r.chainID.Int64() {
		return fmt.Errorf("%w: chain %d, this relay serves %s", ErrInvalidRequest, id, r.chainID)
	}
	return nil
}

// SignQuote signs a deposit quote for the configured contract.
func (r *Relay) SignQuote(req QuoteRequested) (QuoteSigned, error) {
	if err := r.checkChain(req.ChainID); err != nil {
		return QuoteSigned{}, err
	}
	addr, err := parseAddress("contract", req.Contract)
	if err != nil {
		return QuoteSigned{}, err
	}
	if addr != r.escrow.Address() {
		return QuoteSigned{}, fmt.Errorf("%w: unknown contract %s", ErrInvalidRequest, req.Contract)
	}
	q := contract.Quote{Deadline: big.NewInt(req.Deadline)}
	if q.OrderRef, err = parseRef(req.OrderRef); err != nil {
		return QuoteSigned{}, err
	}
	if q.Buyer, err = parseAddress("buyer", req.Buyer); err != nil {
		return QuoteSigned{}, err
	}
	if q.Seller, err = parseAddress("seller", req.Seller); err != nil {
		return QuoteSigned{}, err
	}
	if q.Amount, err = parseWei("amount_wei", req.AmountWei, false); err != nil {
		return QuoteSigned{}, err
	}
	sig, err := r.signer.SignHash(contract.QuoteDigest(r.chainID, addr, q))
	if err != nil {
		return QuoteSigned{}, fmt.Errorf("Relay.SignQuote: %w", err)
	}
	return QuoteSigned{EventID: uuid.NewString(), OrderID: req.OrderID, Contract: strings.ToLower(addr.Hex()),
		Signature: hexutil.Encode(sig), Deadline: req.Deadline}, nil
}

// LookupDeal reads a deal at the newest block with enough confirmations. nil
// means nothing to report yet: escrow-worker asks again.
func (r *Relay) LookupDeal(ctx context.Context, l Lookup) (*Funded, error) {
	if err := r.checkChain(l.ChainID); err != nil {
		return nil, err
	}
	ref, err := parseRef(l.OrderRef)
	if err != nil {
		return nil, err
	}
	buyer, err := parseAddress("buyer", l.Buyer)
	if err != nil {
		return nil, err
	}
	seller, err := parseAddress("seller", l.Seller)
	if err != nil {
		return nil, err
	}
	amount, err := parseWei("amount_wei", l.AmountWei, false)
	if err != nil {
		return nil, err
	}
	head, err := rpcretry.Do(ctx, r.retryBase, func() (uint64, error) { return r.client.BlockNumber(ctx) })
	if err != nil {
		return nil, fmt.Errorf("Relay.LookupDeal: %w", err)
	}
	if head+1 < r.confirmations {
		return nil, nil
	}
	block := new(big.Int).SetUint64(head + 1 - r.confirmations)
	deal, err := rpcretry.Do(ctx, r.retryBase, func() (contract.Deal, error) { return r.escrow.Deal(ctx, r.client, ref, block) })
	if err != nil {
		return nil, fmt.Errorf("Relay.LookupDeal: %w", err)
	}
	if deal.Status == contract.DealNone {
		return nil, nil
	}
	if deal.Buyer != buyer || deal.Seller != seller || deal.Amount.Cmp(amount) != 0 {
		// The contract only accepts signed quotes, so this needs a bug or a reused reference.
		log.Printf("relay: deal of order %s does not match the order", l.OrderID)
		return nil, nil
	}
	return &Funded{EventID: uuid.NewString(), OrderID: l.OrderID, ChainID: l.ChainID,
		Contract: strings.ToLower(r.escrow.Address().Hex()), OrderRef: strings.ToLower(l.OrderRef),
		Buyer: strings.ToLower(buyer.Hex()), AmountWei: amount.String(), Confirmations: r.confirmations, At: r.now().UTC()}, nil
}

// Execute runs a command. A chain failure is a FAILED result; an error means
// the work could not finish (shutdown) and the message must be redelivered.
func (r *Relay) Execute(ctx context.Context, c Command) (Result, error) {
	id, err := uuid.Parse(c.CommandID)
	if err != nil {
		return Result{}, fmt.Errorf("%w: bad command_id", ErrInvalidRequest)
	}
	if err := r.checkChain(c.ChainID); err != nil {
		return Result{}, err
	}
	switch c.Kind {
	case KindRelease, KindRefund:
		return r.settle(ctx, c, common.BytesToHash(id[:]))
	case KindFaucet:
		return r.faucetSend(ctx, c)
	}
	return Result{}, fmt.Errorf("%w: unknown kind %q", ErrInvalidRequest, c.Kind)
}

func (r *Relay) result(c Command, status, txHash, reason string) Result {
	return Result{EventID: uuid.NewString(), CommandID: c.CommandID, Kind: c.Kind, Status: status,
		TxHash: txHash, Reason: reason, At: r.now().UTC()}
}

func (r *Relay) settle(ctx context.Context, c Command, commandID common.Hash) (Result, error) {
	ref, err := parseRef(c.OrderRef)
	if err != nil {
		return Result{}, err
	}
	var data []byte
	if c.Kind == KindRelease {
		seller, err := parseWei("seller_amount_wei", c.SellerAmountWei, true)
		if err != nil {
			return Result{}, err
		}
		fee, err := parseWei("fee_wei", c.FeeWei, true)
		if err != nil {
			return Result{}, err
		}
		data, err = r.escrow.PackRelease(ref, commandID, seller, fee)
		if err != nil {
			return Result{}, fmt.Errorf("%w: %v", ErrInvalidRequest, err)
		}
	} else {
		amount, err := parseWei("amount_wei", c.AmountWei, false)
		if err != nil {
			return Result{}, err
		}
		data, err = r.escrow.PackRefund(ref, commandID, amount)
		if err != nil {
			return Result{}, fmt.Errorf("%w: %v", ErrInvalidRequest, err)
		}
	}

	used, err := rpcretry.Do(ctx, r.retryBase, func() (bool, error) { return r.escrow.CommandUsed(ctx, r.client, commandID) })
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	if err != nil {
		return r.result(c, StatusFailed, "", "RPC_FAILED"), nil
	}
	if used {
		return r.result(c, StatusSucceeded, "", ""), nil // an earlier attempt went through
	}

	// Estimating doubles as a preflight: a call that would revert costs no gas
	// and names the reason.
	to := r.escrow.Address()
	gas, err := r.client.EstimateGas(ctx, ethereum.CallMsg{From: r.arbiter.Address(), To: &to, Data: data})
	if err != nil {
		if ctx.Err() != nil {
			return Result{}, ctx.Err()
		}
		name := r.escrow.RevertName(err)
		if name == "CommandUsed" {
			return r.result(c, StatusSucceeded, "", ""), nil
		}
		if name == "" {
			name = "CALL_FAILED"
		}
		return r.result(c, StatusFailed, "", name), nil
	}
	tx, _, err := r.arbiter.Send(ctx, to, new(big.Int), data, gas+gas/3)
	return r.outcome(ctx, c, tx, err)
}

func (r *Relay) outcome(ctx context.Context, c Command, tx *types.Transaction, err error) (Result, error) {
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	hash := ""
	if tx != nil {
		hash = strings.ToLower(tx.Hash().Hex())
	}
	switch {
	case err == nil:
		return r.result(c, StatusSucceeded, hash, ""), nil
	case errors.Is(err, txsend.ErrReverted):
		return r.result(c, StatusFailed, hash, "TX_REVERTED"), nil
	case errors.Is(err, txsend.ErrTimeout):
		return r.result(c, StatusFailed, hash, "TX_TIMEOUT"), nil
	}
	log.Printf("relay: command %s: send failed: %v", c.CommandID, err)
	return r.result(c, StatusFailed, hash, "SEND_FAILED"), nil
}

// faucetSend pays out one top-up.
// ponytail: duplicates are caught in memory, so a restart between send and
// result can pay once more; the recipient cap bounds it. Persist if it matters.
func (r *Relay) faucetSend(ctx context.Context, c Command) (Result, error) {
	to, err := parseAddress("to", c.To)
	if err != nil {
		return Result{}, err
	}
	amount, err := parseWei("amount_wei", c.AmountWei, false)
	if err != nil {
		return Result{}, err
	}
	if r.faucet == nil {
		return r.result(c, StatusFailed, "", reasonFaucetOff), nil
	}
	if amount.Cmp(r.limits.MaxSend) > 0 {
		return r.result(c, StatusFailed, "", reasonTooLarge), nil
	}
	r.mu.Lock()
	sent, dup := r.faucetSent[c.CommandID]
	r.mu.Unlock()
	if dup {
		return r.result(c, StatusSucceeded, sent, ""), nil
	}
	balance := func(a common.Address) (*big.Int, error) {
		return rpcretry.Do(ctx, r.retryBase, func() (*big.Int, error) { return r.client.BalanceAt(ctx, a, nil) })
	}
	own, err := balance(r.faucet.Address())
	if err == nil && new(big.Int).Sub(own, amount).Cmp(r.limits.Floor) < 0 {
		return r.result(c, StatusFailed, "", ReasonFaucetLow), nil
	}
	var theirs *big.Int
	if err == nil {
		theirs, err = balance(to)
	}
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	if err != nil {
		return r.result(c, StatusFailed, "", "RPC_FAILED"), nil
	}
	if theirs.Cmp(r.limits.MaxRecipient) >= 0 {
		return r.result(c, StatusFailed, "", ReasonBalanceEnough), nil
	}
	tx, _, err := r.faucet.Send(ctx, to, amount, nil, faucetGas)
	res, outErr := r.outcome(ctx, c, tx, err)
	if outErr == nil && res.Status == StatusSucceeded {
		r.mu.Lock()
		r.faucetSent[c.CommandID] = res.TxHash
		r.mu.Unlock()
	}
	return res, outErr
}

// FaucetState reports ok, low or disabled for /health.
func (r *Relay) FaucetState(ctx context.Context) string {
	if r.faucet == nil {
		return "disabled"
	}
	bal, err := r.client.BalanceAt(ctx, r.faucet.Address(), nil)
	if err != nil {
		return "unknown"
	}
	if bal.Cmp(new(big.Int).Add(r.limits.Floor, r.limits.MaxSend)) < 0 {
		return "low"
	}
	return "ok"
}
