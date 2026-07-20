// Package crypto implements the password-hashing and policy rules mandated by
// 01_AUTH_WALLET.md §6.1: argon2id with fixed parameters, NIST-style policy
// (length + breached-password list, no composition rules), and a constant-cost
// dummy verify used to keep /login timing uniform for unknown emails.
package crypto

import (
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"runtime"
	"strings"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/bcrypt"
)

// Argon2id parameters fixed by spec §6.1 — do not make these configurable.
const (
	argonTime    = 3
	argonMemory  = 64 * 1024 // 64 MB, in KiB
	argonThreads = 4
	argonKeyLen  = 32
	argonSaltLen = 16
)

// MinPasswordLength per spec §6.1 (NIST 800-63B: length over composition).
const MinPasswordLength = 10

// hashSlots bounds how many argon2id computations run at once. Each one pins
// 64 MB, so unbounded concurrency lets a login burst OOM-kill the process
// (observed under k6 @100rps). Peak hashing memory is now GOMAXPROCS × 64 MB;
// excess requests queue here instead of dying.
var hashSlots = make(chan struct{}, runtime.GOMAXPROCS(0))

func acquireHashSlot() (release func()) {
	hashSlots <- struct{}{}
	return func() { <-hashSlots }
}

var (
	// ErrWeakPassword is returned when a password fails the policy check.
	ErrWeakPassword = errors.New("password too weak")
	// ErrHashMismatch is returned when a password does not match its hash.
	ErrHashMismatch = errors.New("password mismatch")
)

//go:embed common_passwords.txt
var commonPasswordsRaw string

var commonPasswords = func() map[string]struct{} {
	set := make(map[string]struct{}, 10000)
	for _, line := range strings.Split(commonPasswordsRaw, "\n") {
		if p := strings.TrimSpace(line); p != "" {
			set[p] = struct{}{}
		}
	}
	return set
}()

// ValidatePassword enforces the password policy: minimum length and absence
// from the embedded 10k most-common-passwords list.
func ValidatePassword(plain string) error {
	if len(plain) < MinPasswordLength {
		return fmt.Errorf("%w: minimum %d characters", ErrWeakPassword, MinPasswordLength)
	}
	if _, common := commonPasswords[strings.ToLower(plain)]; common {
		return fmt.Errorf("%w: appears in common password list", ErrWeakPassword)
	}
	return nil
}

// HashPassword hashes with argon2id and returns the PHC string form:
// $argon2id$v=19$m=65536,t=3,p=4$<salt-b64>$<hash-b64>
func HashPassword(plain string) (string, error) {
	salt := make([]byte, argonSaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("crypto.HashPassword: %w", err)
	}
	release := acquireHashSlot()
	key := argon2.IDKey([]byte(plain), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	release()
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, argonMemory, argonTime, argonThreads,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key),
	), nil
}

// VerifyPassword checks plain against an argon2id PHC hash, or transparently
// against a legacy bcrypt hash ($2a/$2b prefix) so pre-migration accounts can
// still log in. needsRehash is true when the stored hash should be upgraded
// to argon2id after a successful verification.
func VerifyPassword(hash, plain string) (ok bool, needsRehash bool, err error) {
	switch {
	case strings.HasPrefix(hash, "$argon2id$"):
		ok, err = verifyArgon2id(hash, plain)
		return ok, false, err
	case strings.HasPrefix(hash, "$2"):
		if bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)) != nil {
			return false, false, nil
		}
		return true, true, nil
	default:
		return false, false, fmt.Errorf("crypto.VerifyPassword: unrecognized hash format")
	}
}

func verifyArgon2id(hash, plain string) (bool, error) {
	parts := strings.Split(hash, "$")
	// ["", "argon2id", "v=19", "m=65536,t=3,p=4", salt, key]
	if len(parts) != 6 {
		return false, fmt.Errorf("crypto.verifyArgon2id: malformed hash")
	}
	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil {
		return false, fmt.Errorf("crypto.verifyArgon2id: version: %w", err)
	}
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil {
		return false, fmt.Errorf("crypto.verifyArgon2id: params: %w", err)
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false, fmt.Errorf("crypto.verifyArgon2id: salt: %w", err)
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		return false, fmt.Errorf("crypto.verifyArgon2id: key: %w", err)
	}
	// A stored hash never exceeds a few dozen bytes; anything huge is corrupt
	// input and would also make the int→uint32 conversion below unsafe.
	if len(want) == 0 || len(want) > 512 {
		return false, fmt.Errorf("crypto.verifyArgon2id: implausible key length %d", len(want))
	}
	release := acquireHashSlot()
	got := argon2.IDKey([]byte(plain), salt, t, m, p, uint32(len(want))) // #nosec G115 -- bounds-checked above
	release()
	return subtle.ConstantTimeCompare(got, want) == 1, nil
}

// dummyHash is a fixed argon2id hash of an unguessable random value. DummyVerify
// runs a full verification against it so the /login path costs the same whether
// or not the email exists (§6.2 anti-enumeration).
var dummyHash = func() string {
	h, err := HashPassword("dummy-timing-equalizer-cPq7fLmXw2")
	if err != nil {
		panic(err)
	}
	return h
}()

// DummyVerify burns one argon2id verification to equalize response timing.
func DummyVerify() {
	_, _, _ = VerifyPassword(dummyHash, "definitely-not-the-password")
}
