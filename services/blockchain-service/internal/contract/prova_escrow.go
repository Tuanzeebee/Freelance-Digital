package contract

import (
	"bytes"
	"context"
	_ "embed"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/rpc"
)

//go:embed ProvaEscrow.abi.json
var provaEscrowABI string

// Deal statuses of ProvaEscrow.
const (
	DealNone uint8 = iota
	DealFunded
	DealClosed
)

// Deal is ProvaEscrow.deals(orderRef).
type Deal struct {
	Buyer    common.Address
	Seller   common.Address
	Amount   *big.Int
	Released *big.Int
	Refunded *big.Int
	FundedAt uint64
	Status   uint8
}

// Quote is the struct the quote signer signs (ADR-054).
type Quote struct {
	OrderRef [32]byte
	Buyer    common.Address
	Seller   common.Address
	Amount   *big.Int
	Deadline *big.Int
}

// Caller reads contract state; ethclient and the simulated backend satisfy it.
type Caller interface {
	CallContract(ctx context.Context, msg ethereum.CallMsg, block *big.Int) ([]byte, error)
}

// ProvaEscrow packs calls to and reads state from the deployed contract.
type ProvaEscrow struct {
	abi     abi.ABI
	address common.Address
}

// NewProvaEscrow binds the contract at address.
func NewProvaEscrow(address common.Address) (*ProvaEscrow, error) {
	parsed, err := abi.JSON(strings.NewReader(provaEscrowABI))
	if err != nil {
		return nil, fmt.Errorf("contract.NewProvaEscrow: parse abi: %w", err)
	}
	return &ProvaEscrow{abi: parsed, address: address}, nil
}

// Address is the deployed contract.
func (e *ProvaEscrow) Address() common.Address { return e.address }

// ABI exposes the parsed ABI (tests deploy with it).
func (e *ProvaEscrow) ABI() abi.ABI { return e.abi }

// PackRelease encodes release(orderRef, commandId, sellerAmount, fee).
func (e *ProvaEscrow) PackRelease(orderRef, commandID [32]byte, sellerAmount, fee *big.Int) ([]byte, error) {
	data, err := e.abi.Pack("release", orderRef, commandID, sellerAmount, fee)
	if err != nil {
		return nil, fmt.Errorf("ProvaEscrow.PackRelease: %w", err)
	}
	return data, nil
}

// PackRefund encodes refund(orderRef, commandId, amount).
func (e *ProvaEscrow) PackRefund(orderRef, commandID [32]byte, amount *big.Int) ([]byte, error) {
	data, err := e.abi.Pack("refund", orderRef, commandID, amount)
	if err != nil {
		return nil, fmt.Errorf("ProvaEscrow.PackRefund: %w", err)
	}
	return data, nil
}

func (e *ProvaEscrow) read(ctx context.Context, c Caller, block *big.Int, method string, args ...any) ([]any, error) {
	data, err := e.abi.Pack(method, args...)
	if err != nil {
		return nil, err
	}
	out, err := c.CallContract(ctx, ethereum.CallMsg{To: &e.address, Data: data}, block)
	if err != nil {
		return nil, err
	}
	return e.abi.Unpack(method, out)
}

// Deal reads a deal at block (nil = latest).
func (e *ProvaEscrow) Deal(ctx context.Context, c Caller, orderRef [32]byte, block *big.Int) (Deal, error) {
	v, err := e.read(ctx, c, block, "deals", orderRef)
	if err != nil {
		return Deal{}, fmt.Errorf("ProvaEscrow.Deal: %w", err)
	}
	return Deal{Buyer: v[0].(common.Address), Seller: v[1].(common.Address), Amount: v[2].(*big.Int),
		Released: v[3].(*big.Int), Refunded: v[4].(*big.Int), FundedAt: v[5].(uint64), Status: v[6].(uint8)}, nil
}

// CommandUsed reports whether a command already ran on chain.
func (e *ProvaEscrow) CommandUsed(ctx context.Context, c Caller, commandID [32]byte) (bool, error) {
	v, err := e.read(ctx, c, nil, "commandUsed", commandID)
	if err != nil {
		return false, fmt.Errorf("ProvaEscrow.CommandUsed: %w", err)
	}
	return v[0].(bool), nil
}

// RevertName names the custom error in a failed call ("" when unknown).
func (e *ProvaEscrow) RevertName(err error) string {
	var de rpc.DataError
	if !errors.As(err, &de) {
		return ""
	}
	s, ok := de.ErrorData().(string)
	if !ok {
		return ""
	}
	data, decodeErr := hexutil.Decode(s)
	if decodeErr != nil || len(data) < 4 {
		return ""
	}
	for name, abiErr := range e.abi.Errors {
		if bytes.Equal(abiErr.ID[:4], data[:4]) {
			return name
		}
	}
	return ""
}

var quoteTypeHash = crypto.Keccak256Hash([]byte("Quote(bytes32 orderRef,address buyer,address seller,uint256 amount,uint256 deadline)"))

// QuoteDigest is the EIP-712 hash ProvaEscrow recovers the signer from, domain
// ("ProvaEscrow", "1").
func QuoteDigest(chainID *big.Int, verifyingContract common.Address, q Quote) [32]byte {
	domain := crypto.Keccak256(
		domainTypeHash[:],
		crypto.Keccak256([]byte("ProvaEscrow")),
		crypto.Keccak256([]byte("1")),
		word(chainID.Bytes()),
		word(verifyingContract.Bytes()),
	)
	structHash := crypto.Keccak256(
		quoteTypeHash[:],
		q.OrderRef[:],
		word(q.Buyer.Bytes()),
		word(q.Seller.Bytes()),
		word(q.Amount.Bytes()),
		word(q.Deadline.Bytes()),
	)
	return [32]byte(crypto.Keccak256([]byte{0x19, 0x01}, domain, structHash))
}
