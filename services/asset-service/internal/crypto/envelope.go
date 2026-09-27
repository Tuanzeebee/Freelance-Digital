// Package crypto implements envelope encryption for original asset bundles
// (spec v2 §7.2): each asset gets a random 256-bit data key (DEK); the bundle
// is sealed with AES-256-GCM in 64 KiB chunks; the DEK is wrapped with the
// key-encryption key (KEK) and stored in Postgres. A leaked bucket is useless
// without the KEK, and rotating the KEK only re-wraps DEKs.
//
// Stream format:
//
//	magic "PRV1" | nonce prefix (4 B) | chunk_0 | chunk_1 | ... | chunk_n
//
// chunk_i = GCM(DEK, nonce = prefix‖uint64BE(i), AAD = assetID‖uint64BE(i)‖last).
// Every plaintext chunk is exactly ChunkSize bytes except the last, which is
// flagged in the AAD — so truncation, reordering, chunk swapping between
// assets and appended data all fail authentication.
package crypto

import (
	"bufio"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"

	"github.com/google/uuid"
)

// ChunkSize is the plaintext size of every chunk but the last.
const ChunkSize = 64 << 10

const (
	magic      = "PRV1"
	prefixLen  = 4
	tagLen     = 16
	kekVersion = 1
)

// ErrAuth is returned when ciphertext or a wrapped key fails authentication.
var ErrAuth = errors.New("crypto: authentication failed")

// NewDEK returns a fresh random 256-bit data key.
func NewDEK() ([]byte, error) {
	k := make([]byte, 32)
	if _, err := rand.Read(k); err != nil {
		return nil, fmt.Errorf("crypto.NewDEK: %w", err)
	}
	return k, nil
}

func gcm(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// WrapDEK encrypts dek under kek: version(1) ‖ nonce(12) ‖ ciphertext+tag.
// The asset id is bound as AAD so a wrapped key cannot be moved to another row.
func WrapDEK(kek, dek []byte, assetID uuid.UUID) ([]byte, error) {
	a, err := gcm(kek)
	if err != nil {
		return nil, fmt.Errorf("crypto.WrapDEK: %w", err)
	}
	nonce := make([]byte, a.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, fmt.Errorf("crypto.WrapDEK: %w", err)
	}
	out := append([]byte{kekVersion}, nonce...)
	return a.Seal(out, nonce, dek, assetID[:]), nil
}

// UnwrapDEK reverses WrapDEK.
func UnwrapDEK(kek, wrapped []byte, assetID uuid.UUID) ([]byte, error) {
	a, err := gcm(kek)
	if err != nil {
		return nil, fmt.Errorf("crypto.UnwrapDEK: %w", err)
	}
	if len(wrapped) < 1+a.NonceSize()+tagLen || wrapped[0] != kekVersion {
		return nil, fmt.Errorf("crypto.UnwrapDEK: %w", ErrAuth)
	}
	nonce := wrapped[1 : 1+a.NonceSize()]
	dek, err := a.Open(nil, nonce, wrapped[1+a.NonceSize():], assetID[:])
	if err != nil {
		return nil, fmt.Errorf("crypto.UnwrapDEK: %w", ErrAuth)
	}
	return dek, nil
}

func chunkNonce(prefix []byte, i uint64) []byte {
	n := make([]byte, 12)
	copy(n, prefix)
	binary.BigEndian.PutUint64(n[4:], i)
	return n
}

func chunkAAD(assetID uuid.UUID, i uint64, last bool) []byte {
	aad := make([]byte, 16+8+1)
	copy(aad, assetID[:])
	binary.BigEndian.PutUint64(aad[16:], i)
	if last {
		aad[24] = 1
	}
	return aad
}

// Encrypt streams src into dst sealed under dek.
func Encrypt(dst io.Writer, src io.Reader, dek []byte, assetID uuid.UUID) error {
	a, err := gcm(dek)
	if err != nil {
		return fmt.Errorf("crypto.Encrypt: %w", err)
	}
	prefix := make([]byte, prefixLen)
	if _, err := rand.Read(prefix); err != nil {
		return fmt.Errorf("crypto.Encrypt: %w", err)
	}
	if _, err := dst.Write(append([]byte(magic), prefix...)); err != nil {
		return fmt.Errorf("crypto.Encrypt: %w", err)
	}

	r := bufio.NewReaderSize(src, ChunkSize+1)
	buf := make([]byte, ChunkSize)
	out := make([]byte, 0, ChunkSize+tagLen)
	for i := uint64(0); ; i++ {
		n, err := io.ReadFull(r, buf)
		if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
			return fmt.Errorf("crypto.Encrypt: read: %w", err)
		}
		// Last chunk: short read, or a full chunk with nothing after it.
		last := n < ChunkSize
		if !last {
			if _, perr := r.Peek(1); perr == io.EOF {
				last = true
			} else if perr != nil {
				return fmt.Errorf("crypto.Encrypt: read: %w", perr)
			}
		}
		out = a.Seal(out[:0], chunkNonce(prefix, i), buf[:n], chunkAAD(assetID, i, last))
		if _, err := dst.Write(out); err != nil {
			return fmt.Errorf("crypto.Encrypt: write: %w", err)
		}
		if last {
			return nil
		}
	}
}

// Decrypt streams a sealed bundle from src to dst. It fails with ErrAuth on any
// tampering, truncation or trailing data; plaintext already written for earlier
// (authentic) chunks must then be discarded by the caller.
func Decrypt(dst io.Writer, src io.Reader, dek []byte, assetID uuid.UUID) error {
	a, err := gcm(dek)
	if err != nil {
		return fmt.Errorf("crypto.Decrypt: %w", err)
	}
	header := make([]byte, len(magic)+prefixLen)
	if _, err := io.ReadFull(src, header); err != nil || string(header[:len(magic)]) != magic {
		return fmt.Errorf("crypto.Decrypt: bad header: %w", ErrAuth)
	}
	prefix := header[len(magic):]

	r := bufio.NewReaderSize(src, ChunkSize+tagLen+1)
	buf := make([]byte, ChunkSize+tagLen)
	out := make([]byte, 0, ChunkSize)
	for i := uint64(0); ; i++ {
		n, err := io.ReadFull(r, buf)
		if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
			return fmt.Errorf("crypto.Decrypt: read: %w", err)
		}
		if n < tagLen {
			return fmt.Errorf("crypto.Decrypt: truncated: %w", ErrAuth)
		}
		last := n < len(buf)
		if !last {
			if _, perr := r.Peek(1); perr == io.EOF {
				last = true
			} else if perr != nil {
				return fmt.Errorf("crypto.Decrypt: read: %w", perr)
			}
		}
		out, err = a.Open(out[:0], chunkNonce(prefix, i), buf[:n], chunkAAD(assetID, i, last))
		if err != nil {
			return fmt.Errorf("crypto.Decrypt: chunk %d: %w", i, ErrAuth)
		}
		if _, err := dst.Write(out); err != nil {
			return fmt.Errorf("crypto.Decrypt: write: %w", err)
		}
		if last {
			return nil
		}
	}
}
