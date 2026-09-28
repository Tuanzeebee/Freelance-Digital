package usecase

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"testing"
)

func hashes(n int) [][]byte {
	out := make([][]byte, n)
	for i := range out {
		h := sha256.Sum256([]byte(fmt.Sprint("event", i)))
		out[i] = h[:]
	}
	return out
}

func TestMerkle_EveryLeafProvesForEverySize(t *testing.T) {
	for n := 1; n <= 33; n++ {
		hs := hashes(n)
		root, proofs := MerkleRootAndProofs(hs)
		for i := range hs {
			if !VerifyMerkle(hs[i], proofs[i], root) {
				t.Fatalf("n=%d leaf %d does not verify", n, i)
			}
			if VerifyMerkle(hashes(n + 1)[n], proofs[i], root) {
				t.Fatalf("n=%d: a foreign hash verified", n)
			}
		}
	}
}

func TestMerkle_KnownShapes(t *testing.T) {
	hs := hashes(3)
	root, _ := MerkleRootAndProofs(hs[:1])
	if !bytes.Equal(root, leafHash(hs[0])) {
		t.Fatal("one leaf: root = leaf hash")
	}
	root, _ = MerkleRootAndProofs(hs)
	// three leaves: the third is promoted, never paired with itself
	if want := nodeHash(nodeHash(leafHash(hs[0]), leafHash(hs[1])), leafHash(hs[2])); !bytes.Equal(root, want) {
		t.Fatal("odd node must be promoted unchanged")
	}
	dup, _ := MerkleRootAndProofs(append(hs, hs[2]))
	if bytes.Equal(root, dup) {
		t.Fatal("[a b c] and [a b c c] must not share a root")
	}
}

func TestMerkle_TamperedLeafOrProofFails(t *testing.T) {
	hs := hashes(10)
	root, proofs := MerkleRootAndProofs(hs)
	bad := append([]byte{}, hs[4]...)
	bad[0] ^= 1
	if VerifyMerkle(bad, proofs[4], root) {
		t.Fatal("edited event hash verified")
	}
	p := append([]ProofStep{}, proofs[4]...)
	p[0].Left = !p[0].Left
	if VerifyMerkle(hs[4], p, root) {
		t.Fatal("proof with a flipped side verified")
	}
	// an inner node must not pass as a leaf
	if VerifyMerkle(nodeHash(leafHash(hs[0]), leafHash(hs[1])), proofs[0][1:], root) {
		t.Fatal("inner node accepted as a leaf")
	}
}
