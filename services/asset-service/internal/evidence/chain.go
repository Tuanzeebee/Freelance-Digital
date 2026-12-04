package evidence

import "crypto/sha256"

// EventHash links a receipt to the one before it (spec §6):
// SHA-256(prev_hash || SHA-256(jws)), prev_hash empty for the first receipt of an asset.
// The JWS bytes as stored are hashed; nothing is re-serialised.
func EventHash(prev []byte, jws string) [32]byte {
	inner := sha256.Sum256([]byte(jws))
	return sha256.Sum256(append(append([]byte{}, prev...), inner[:]...))
}
