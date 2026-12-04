// Package evidence holds what PE-1 receipts are made of: the file manifest and its root, the
// Merkle tree that anchors receipts on chain, and the signed claims (spec 2026-12-01 §5, §6).
package evidence

import (
	"bytes"
	"crypto/sha256"
)

// Merkle tree over receipt event hashes, the same tree escrow, dispute and job-service anchor
// (copied from job-service/internal/usecase/merkle.go; testdata/merkle.json holds its vectors):
//
//	leaf = SHA-256(0x00 || hash)
//	node = SHA-256(0x01 || left || right)
//
// An odd node at the end of a level is promoted unchanged.
//
// ponytail: fourth copy of this file (Part B plan, owner-approved); move all four to
// packages/go-merkle when one of them has to change.

// Step is one sibling on the path from a leaf to the root.
type Step struct {
	Hash []byte
	Left bool // the sibling is on the left: parent = node(sibling, current)
}

func sum(b []byte) [32]byte { return sha256.Sum256(b) }

func leafHash(h []byte) []byte {
	s := sum(append([]byte{0}, h...))
	return s[:]
}

func nodeHash(l, r []byte) []byte {
	b := make([]byte, 0, 65)
	b = append(append(append(b, 1), l...), r...)
	s := sum(b)
	return s[:]
}

// RootAndProofs returns the root of the hashes (in leaf order) and the proof of every leaf.
func RootAndProofs(hashes [][]byte) ([]byte, [][]Step) {
	if len(hashes) == 0 {
		return nil, nil
	}
	level := make([][]byte, len(hashes))
	pos := make([]int, len(hashes)) // each leaf's index in the current level
	for i, h := range hashes {
		level[i], pos[i] = leafHash(h), i
	}
	proofs := make([][]Step, len(hashes))
	for len(level) > 1 {
		for leaf, p := range pos {
			switch {
			case p%2 == 1:
				proofs[leaf] = append(proofs[leaf], Step{Hash: level[p-1], Left: true})
			case p+1 < len(level):
				proofs[leaf] = append(proofs[leaf], Step{Hash: level[p+1]})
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

// VerifyProof checks that hash is a leaf of root.
func VerifyProof(hash []byte, proof []Step, root []byte) bool {
	h := leafHash(hash)
	for _, s := range proof {
		if s.Left {
			h = nodeHash(s.Hash, h)
		} else {
			h = nodeHash(h, s.Hash)
		}
	}
	return bytes.Equal(h, root)
}
