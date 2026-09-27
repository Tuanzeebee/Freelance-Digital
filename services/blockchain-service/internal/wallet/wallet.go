package wallet

import (
	"crypto/ecdsa"
	"fmt"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// Wallet holds the registrar key. It only signs EIP-712 attestations — the
// service never sends transactions (non-custodial, spec v2 §4). Dev keys come
// from the environment; production swaps this constructor for a Vault-backed
// loader without touching callers.
type Wallet struct {
	key     *ecdsa.PrivateKey
	address common.Address
}

// New parses a hex private key (with or without 0x).
func New(privateKeyHex string) (*Wallet, error) {
	key, err := crypto.HexToECDSA(strings.TrimPrefix(privateKeyHex, "0x"))
	if err != nil {
		return nil, fmt.Errorf("wallet.New: parse key: %w", err)
	}
	return &Wallet{key: key, address: crypto.PubkeyToAddress(key.PublicKey)}, nil
}

func (w *Wallet) Address() common.Address { return w.address }

// SignHash returns a 65-byte r‖s‖v signature with v ∈ {27, 28}, the form
// OpenZeppelin ECDSA.recover expects.
func (w *Wallet) SignHash(digest [32]byte) ([]byte, error) {
	sig, err := crypto.Sign(digest[:], w.key)
	if err != nil {
		return nil, fmt.Errorf("wallet.SignHash: %w", err)
	}
	sig[64] += 27
	return sig, nil
}
