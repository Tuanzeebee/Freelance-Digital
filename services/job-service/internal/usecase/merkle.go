package usecase

import (
	"bytes"
	"crypto/sha256"
)

// Merkle tree over chain event hashes (spec 2026-10-21-dot2 D14), copied line for line from
// dispute-service (escrow-service has the same copy). Chosen to be re-implementable in a few lines
// (scripts/verify_contract_proof.py does):
//
// ponytail: third copy of this file; move it to packages/go-merkle when a fourth service needs it.
//
//	leaf = SHA-256(0x00 || event_hash)
//	node = SHA-256(0x01 || left || right)
//
// The prefixes keep a leaf from ever passing as an inner node. An odd node at
// the end of a level is promoted unchanged (never duplicated, which would let
// two different leaf lists share a root).

// ProofStep is one sibling on the path from a leaf to the root.
type ProofStep struct {
	Hash []byte
	Left bool // the sibling is on the left: parent = node(sibling, current)
}

func leafHash(eventHash []byte) []byte {
	h := sha256.Sum256(append([]byte{0}, eventHash...))
	return h[:]
}

func nodeHash(l, r []byte) []byte {
	b := make([]byte, 0, 65)
	b = append(append(append(b, 1), l...), r...)
	h := sha256.Sum256(b)
	return h[:]
}

// MerkleRootAndProofs returns the root of the event hashes (in leaf order)
// and the proof of every leaf.
func MerkleRootAndProofs(eventHashes [][]byte) ([]byte, [][]ProofStep) {
	if len(eventHashes) == 0 {
		return nil, nil
	}
	level := make([][]byte, len(eventHashes))
	pos := make([]int, len(eventHashes)) // each leaf's index in the current level
	for i, e := range eventHashes {
		level[i], pos[i] = leafHash(e), i
	}
	proofs := make([][]ProofStep, len(eventHashes))
	for len(level) > 1 {
		for leaf, p := range pos {
			switch {
			case p%2 == 1:
				proofs[leaf] = append(proofs[leaf], ProofStep{Hash: level[p-1], Left: true})
			case p+1 < len(level):
				proofs[leaf] = append(proofs[leaf], ProofStep{Hash: level[p+1]})
			} // last odd node: promoted, no step
			pos[leaf] = p / 2
		}
		next := make([][]byte, 0, (len(level)+1)/2)
		for i := 0; i < len(level); i += 2 {
			if i+1 < len(level) {
				next = append(next, nodeHash(level[i], level[i+1]))
			} else {
				next = append(next, level[i])
			}
		}
		level = next
	}
	return level[0], proofs
}

// VerifyMerkle checks that eventHash is a leaf of root.
func VerifyMerkle(eventHash []byte, proof []ProofStep, root []byte) bool {
	h := leafHash(eventHash)
	for _, s := range proof {
		if s.Left {
			h = nodeHash(s.Hash, h)
		} else {
			h = nodeHash(h, s.Hash)
		}
	}
	return bytes.Equal(h, root)
}
