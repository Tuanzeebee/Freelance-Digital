package relay

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"math/big"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/accounts/abi/bind"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/eth/ethconfig"
	"github.com/ethereum/go-ethereum/ethclient/simulated"
	"github.com/ethereum/go-ethereum/node"
	"github.com/ethereum/go-ethereum/params"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/wallet"
)

var (
	oneEther = big.NewInt(params.Ether)
	price    = new(big.Int).Div(oneEther, big.NewInt(100)) // 0.01
)

func ether(n int64) *big.Int { return new(big.Int).Mul(big.NewInt(n), oneEther) }

type fixture struct {
	commitMu sync.Mutex // SimulatedBeacon.Commit deadlocks when called concurrently

	t                                 *testing.T
	backend                           *simulated.Backend
	client                            simulated.Client
	relay                             *Relay
	escrow                            *contract.ProvaEscrow
	bound                             *bind.BoundContract
	chainID                           *big.Int
	buyerKey, sellerKey, faucetKey    *ecdsa.PrivateKey
	buyer, seller, feeTo, faucetOwner common.Address
}

func address(k *ecdsa.PrivateKey) common.Address { return crypto.PubkeyToAddress(k.PublicKey) }
func keyHex(k *ecdsa.PrivateKey) string          { return hexutil.Encode(crypto.FromECDSA(k)) }

func newFixture(t *testing.T, faucetFunds *big.Int) *fixture {
	t.Helper()
	gen := func() *ecdsa.PrivateKey { k, _ := crypto.GenerateKey(); return k }
	admin, quote, arbiter, faucet, buyer, seller, fee := gen(), gen(), gen(), gen(), gen(), gen(), gen()
	alloc := types.GenesisAlloc{}
	for _, k := range []*ecdsa.PrivateKey{admin, quote, arbiter, buyer, seller} {
		alloc[address(k)] = types.Account{Balance: ether(10)}
	}
	alloc[address(faucet)] = types.Account{Balance: faucetFunds}
	backend := simulated.NewBackend(alloc, func(_ *node.Config, e *ethconfig.Config) {
		cfg := *params.AllDevChainProtocolChanges
		cfg.ChainID = big.NewInt(31337) // the contract refuses unknown chains
		e.Genesis.Config = &cfg
		e.NetworkId = 31337
	})
	t.Cleanup(func() { backend.Close() })
	client := backend.Client()
	chainID, err := client.ChainID(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	escrow, err := contract.NewProvaEscrow(common.Address{})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../contract/testdata/ProvaEscrow.bin")
	if err != nil {
		t.Fatal(err)
	}
	opts, _ := bind.NewKeyedTransactorWithChainID(admin, chainID)
	opts.GasLimit = 5_000_000
	addr, _, bound, err := bind.DeployContract(opts, escrow.ABI(), common.FromHex(strings.TrimSpace(string(raw))), client,
		address(admin), address(quote), address(arbiter), address(fee), uint64(3600))
	if err != nil {
		t.Fatal(err)
	}
	backend.Commit()
	if escrow, err = contract.NewProvaEscrow(addr); err != nil {
		t.Fatal(err)
	}

	signer, err := wallet.New(keyHex(quote))
	if err != nil {
		t.Fatal(err)
	}
	sender := func(k *ecdsa.PrivateKey) *txsend.Sender {
		s, err := txsend.New(client, keyHex(k), chainID, 1)
		if err != nil {
			t.Fatal(err)
		}
		s.PollInterval, s.TxTimeout, s.RetryBase = 5*time.Millisecond, 5*time.Second, time.Millisecond
		return s
	}
	r := New(client, escrow, chainID, signer, sender(arbiter), sender(faucet),
		FaucetLimits{MaxSend: new(big.Int).Div(oneEther, big.NewInt(10)), MaxRecipient: new(big.Int).Div(oneEther, big.NewInt(2)),
			Floor: new(big.Int).Div(oneEther, big.NewInt(5))}, 2)
	r.retryBase = time.Millisecond
	return &fixture{t: t, backend: backend, client: client, relay: r, escrow: escrow, bound: bound, chainID: chainID,
		buyerKey: buyer, sellerKey: seller, faucetKey: faucet, buyer: address(buyer), seller: address(seller),
		feeTo: address(fee), faucetOwner: address(faucet)}
}

func (f *fixture) commit() {
	f.commitMu.Lock()
	defer f.commitMu.Unlock()
	f.backend.Commit()
}

// mine commits blocks until the test ends.
func (f *fixture) mine() {
	stop, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			case <-time.After(3 * time.Millisecond):
				f.commit()
			}
		}
	}()
	f.t.Cleanup(func() { close(stop); <-done })
}

func (f *fixture) balance(a common.Address) *big.Int {
	f.t.Helper()
	b, err := f.client.BalanceAt(context.Background(), a, nil)
	if err != nil {
		f.t.Fatal(err)
	}
	return b
}

func ref(seed string) string { return "0x" + strings.Repeat(seed, 64)[:64] }

func (f *fixture) quoteRequest(orderRef string) QuoteRequested {
	return QuoteRequested{EventID: uuid.NewString(), OrderID: uuid.NewString(), ChainID: f.chainID.Int64(),
		Contract: strings.ToLower(f.escrow.Address().Hex()), OrderRef: orderRef, Buyer: strings.ToLower(f.buyer.Hex()),
		Seller: strings.ToLower(f.seller.Hex()), AmountWei: price.String(), Deadline: time.Now().Add(time.Hour).Unix()}
}

// deposit signs a quote through the relay and pays it from the buyer's wallet.
func (f *fixture) deposit(orderRef string) QuoteRequested {
	f.t.Helper()
	req := f.quoteRequest(orderRef)
	signed, err := f.relay.SignQuote(req)
	if err != nil {
		f.t.Fatal(err)
	}
	opts, _ := bind.NewKeyedTransactorWithChainID(f.buyerKey, f.chainID)
	opts.Value, opts.GasLimit = price, 1_000_000
	tx, err := f.bound.Transact(opts, "deposit", [32]byte(common.FromHex(orderRef)), f.seller, price,
		big.NewInt(req.Deadline), common.FromHex(signed.Signature))
	if err != nil {
		f.t.Fatal(err)
	}
	f.commit()
	r, err := f.client.TransactionReceipt(context.Background(), tx.Hash())
	if err != nil || r.Status != types.ReceiptStatusSuccessful {
		f.t.Fatalf("deposit: %+v %v", r, err)
	}
	return req
}

func (f *fixture) lookup(q QuoteRequested) Lookup {
	return Lookup{EventID: uuid.NewString(), OrderID: q.OrderID, ChainID: q.ChainID, OrderRef: q.OrderRef,
		Buyer: q.Buyer, Seller: q.Seller, AmountWei: q.AmountWei}
}

func (f *fixture) release(orderRef, id string, seller, fee *big.Int) Command {
	return Command{EventID: uuid.NewString(), CommandID: id, Kind: KindRelease, ChainID: f.chainID.Int64(),
		OrderRef: orderRef, SellerAmountWei: seller.String(), FeeWei: fee.String(), AmountWei: "0"}
}

func (f *fixture) topup(to common.Address, amount *big.Int) Command {
	return Command{EventID: uuid.NewString(), CommandID: uuid.NewString(), Kind: KindFaucet, ChainID: f.chainID.Int64(),
		To: strings.ToLower(to.Hex()), AmountWei: amount.String()}
}

func TestQuote_SignatureRecoversToSigner_AcceptedByContract(t *testing.T) {
	f := newFixture(t, ether(1))
	f.deposit(ref("a"))
	d, err := f.escrow.Deal(context.Background(), f.client, [32]byte(common.FromHex(ref("a"))), nil)
	if err != nil || d.Status != contract.DealFunded || d.Buyer != f.buyer || d.Seller != f.seller || d.Amount.Cmp(price) != 0 {
		t.Fatalf("deal = %+v %v", d, err)
	}
}

func TestQuote_UnknownContract_Invalid(t *testing.T) {
	f := newFixture(t, ether(1))
	q := f.quoteRequest(ref("a"))
	q.Contract = strings.ToLower(f.buyer.Hex())
	if _, err := f.relay.SignQuote(q); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("err = %v", err)
	}
}

func TestQuote_WrongChain_Invalid(t *testing.T) {
	f := newFixture(t, ether(1))
	q := f.quoteRequest(ref("a"))
	q.ChainID = 43114
	if _, err := f.relay.SignQuote(q); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("err = %v", err)
	}
}

func TestLookup_NotFunded_NoEvent(t *testing.T) {
	f := newFixture(t, ether(1))
	f.backend.Commit()
	got, err := f.relay.LookupDeal(context.Background(), f.lookup(f.quoteRequest(ref("b"))))
	if err != nil || got != nil {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestLookup_BelowConfirmations_NoEvent(t *testing.T) {
	f := newFixture(t, ether(1))
	f.relay.confirmations = 5
	q := f.deposit(ref("c"))
	got, err := f.relay.LookupDeal(context.Background(), f.lookup(q))
	if err != nil || got != nil {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestLookup_FundedMatching_EmitsFunded(t *testing.T) {
	f := newFixture(t, ether(1))
	q := f.deposit(ref("d"))
	f.backend.Commit()
	got, err := f.relay.LookupDeal(context.Background(), f.lookup(q))
	if err != nil || got == nil {
		t.Fatalf("got %+v %v", got, err)
	}
	if got.OrderID != q.OrderID || got.AmountWei != price.String() || got.Buyer != q.Buyer ||
		got.Contract != strings.ToLower(f.escrow.Address().Hex()) || got.Confirmations != 2 {
		t.Fatalf("funded = %+v", got)
	}
}

func TestLookup_BuyerMismatch_NoEvent(t *testing.T) {
	f := newFixture(t, ether(1))
	q := f.deposit(ref("e"))
	f.backend.Commit()
	l := f.lookup(q)
	l.Buyer = strings.ToLower(f.seller.Hex())
	if got, err := f.relay.LookupDeal(context.Background(), l); err != nil || got != nil {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestRelay_Release_SendsAndReports(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	q := f.deposit(ref("1"))
	before, feeBefore := f.balance(f.seller), f.balance(f.feeTo)
	seller, fee := new(big.Int).Div(price, big.NewInt(2)), big.NewInt(1000)
	res, err := f.relay.Execute(context.Background(), f.release(q.OrderRef, uuid.NewString(), seller, fee))
	if err != nil || res.Status != StatusSucceeded || res.TxHash == "" {
		t.Fatalf("res = %+v %v", res, err)
	}
	if got := new(big.Int).Sub(f.balance(f.seller), before); got.Cmp(seller) != 0 {
		t.Fatalf("seller got %s", got)
	}
	if got := new(big.Int).Sub(f.balance(f.feeTo), feeBefore); got.Cmp(fee) != 0 {
		t.Fatalf("fee got %s", got)
	}
}

func TestRelay_Refund_PaysBuyer(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	q := f.deposit(ref("2"))
	before := f.balance(f.buyer)
	c := Command{EventID: uuid.NewString(), CommandID: uuid.NewString(), Kind: KindRefund, ChainID: q.ChainID,
		OrderRef: q.OrderRef, AmountWei: price.String()}
	res, err := f.relay.Execute(context.Background(), c)
	if err != nil || res.Status != StatusSucceeded {
		t.Fatalf("res = %+v %v", res, err)
	}
	if got := new(big.Int).Sub(f.balance(f.buyer), before); got.Cmp(price) != 0 {
		t.Fatalf("buyer got %s", got)
	}
}

func TestRelay_CommandAlreadyUsed_ReportsSucceeded(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	q := f.deposit(ref("3"))
	id := uuid.NewString()
	c := f.release(q.OrderRef, id, big.NewInt(1), new(big.Int))
	if res, err := f.relay.Execute(context.Background(), c); err != nil || res.Status != StatusSucceeded {
		t.Fatalf("first: %+v %v", res, err)
	}
	before := f.balance(f.seller)
	res, err := f.relay.Execute(context.Background(), c)
	if err != nil || res.Status != StatusSucceeded || res.TxHash != "" {
		t.Fatalf("second: %+v %v", res, err)
	}
	if f.balance(f.seller).Cmp(before) != 0 {
		t.Fatal("paid twice")
	}
}

func TestRelay_Revert_ReportsFailedWithReason(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	q := f.deposit(ref("4"))
	res, err := f.relay.Execute(context.Background(), f.release(q.OrderRef, uuid.NewString(), ether(5), new(big.Int)))
	if err != nil || res.Status != StatusFailed || res.Reason != "ExceedsBalance" || res.TxHash != "" {
		t.Fatalf("res = %+v %v", res, err)
	}
}

func TestRelay_UnknownKindOrBadID_Invalid(t *testing.T) {
	f := newFixture(t, ether(1))
	for _, c := range []Command{{CommandID: "nope", Kind: KindRelease, ChainID: f.chainID.Int64()},
		{CommandID: uuid.NewString(), Kind: "steal", ChainID: f.chainID.Int64()},
		{CommandID: uuid.NewString(), Kind: KindRelease, ChainID: 1}} {
		if _, err := f.relay.Execute(context.Background(), c); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%+v: err = %v", c, err)
		}
	}
}

func TestRelay_Faucet_SendsAndReports(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	to := common.HexToAddress("0x00000000000000000000000000000000000000aa")
	amount := new(big.Int).Div(oneEther, big.NewInt(20))
	res, err := f.relay.Execute(context.Background(), f.topup(to, amount))
	if err != nil || res.Status != StatusSucceeded || res.TxHash == "" {
		t.Fatalf("res = %+v %v", res, err)
	}
	if f.balance(to).Cmp(amount) != 0 {
		t.Fatalf("balance = %s", f.balance(to))
	}
}

func TestRelay_Faucet_DuplicateCommand_NoSecondSend(t *testing.T) {
	f := newFixture(t, ether(1))
	f.mine()
	to := common.HexToAddress("0x00000000000000000000000000000000000000ab")
	amount := new(big.Int).Div(oneEther, big.NewInt(20))
	c := f.topup(to, amount)
	first, err := f.relay.Execute(context.Background(), c)
	if err != nil {
		t.Fatal(err)
	}
	second, err := f.relay.Execute(context.Background(), c)
	if err != nil || second.TxHash != first.TxHash || f.balance(to).Cmp(amount) != 0 {
		t.Fatalf("second = %+v %v balance %s", second, err, f.balance(to))
	}
}

func TestRelay_Faucet_LowBalance_FailedFaucetLow(t *testing.T) {
	f := newFixture(t, new(big.Int).Div(oneEther, big.NewInt(5))) // exactly the floor
	res, err := f.relay.Execute(context.Background(), f.topup(f.buyer, big.NewInt(1)))
	if err != nil || res.Status != StatusFailed || res.Reason != ReasonFaucetLow {
		t.Fatalf("res = %+v %v", res, err)
	}
	if got := f.relay.FaucetState(context.Background()); got != "low" {
		t.Fatalf("state = %s", got)
	}
}

func TestRelay_Faucet_RecipientHasEnough_FailedBalanceEnough(t *testing.T) {
	f := newFixture(t, ether(1))
	res, err := f.relay.Execute(context.Background(), f.topup(f.buyer, big.NewInt(1))) // buyer holds 10
	if err != nil || res.Status != StatusFailed || res.Reason != ReasonBalanceEnough {
		t.Fatalf("res = %+v %v", res, err)
	}
	if got := f.relay.FaucetState(context.Background()); got != "ok" {
		t.Fatalf("state = %s", got)
	}
}

func TestRelay_Faucet_AboveMaxSend_Refused(t *testing.T) {
	f := newFixture(t, ether(1))
	to := common.HexToAddress("0x00000000000000000000000000000000000000ac")
	res, err := f.relay.Execute(context.Background(), f.topup(to, oneEther))
	if err != nil || res.Status != StatusFailed || res.Reason != reasonTooLarge {
		t.Fatalf("res = %+v %v", res, err)
	}
}

func TestRelay_Faucet_Disabled(t *testing.T) {
	f := newFixture(t, ether(1))
	f.relay.faucet = nil
	res, err := f.relay.Execute(context.Background(), f.topup(f.buyer, big.NewInt(1)))
	if err != nil || res.Reason != reasonFaucetOff || f.relay.FaucetState(context.Background()) != "disabled" {
		t.Fatalf("res = %+v %v", res, err)
	}
}
