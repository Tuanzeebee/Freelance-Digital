package crypto

// AES-256-GCM sealing for TOTP secrets (spec §6.5): key comes from the
// TOTP_ENC_KEY env (32 bytes, base64); the random nonce is stored alongside
// the ciphertext in totp_secrets.nonce.

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
)

// AEAD wraps an AES-256-GCM key.
type AEAD struct {
	gcm cipher.AEAD
}

// NewAEAD builds an AEAD from a base64-encoded 32-byte key.
func NewAEAD(keyBase64 string) (*AEAD, error) {
	key, err := base64.StdEncoding.DecodeString(keyBase64)
	if err != nil {
		return nil, fmt.Errorf("crypto.NewAEAD: key not base64: %w", err)
	}
	if len(key) != 32 {
		return nil, errors.New("crypto.NewAEAD: key must be exactly 32 bytes (AES-256)")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("crypto.NewAEAD: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("crypto.NewAEAD: %w", err)
	}
	return &AEAD{gcm: gcm}, nil
}

// GenerateAEADKey returns a fresh base64 key — dev fallback only.
func GenerateAEADKey() (string, error) {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return "", fmt.Errorf("crypto.GenerateAEADKey: %w", err)
	}
	return base64.StdEncoding.EncodeToString(key), nil
}

// Encrypt seals plaintext, returning (ciphertext, nonce).
func (a *AEAD) Encrypt(plaintext []byte) (ciphertext, nonce []byte, err error) {
	nonce = make([]byte, a.gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, nil, fmt.Errorf("crypto.Encrypt: nonce: %w", err)
	}
	return a.gcm.Seal(nil, nonce, plaintext, nil), nonce, nil
}

// Decrypt opens ciphertext with its nonce.
func (a *AEAD) Decrypt(ciphertext, nonce []byte) ([]byte, error) {
	plain, err := a.gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return nil, fmt.Errorf("crypto.Decrypt: %w", err)
	}
	return plain, nil
}
