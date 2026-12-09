package evidence

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"testing"
)

// testdata/merkle.json was written by job-service's MerkleRootAndProofs (leaves = SHA-256 of
// the byte i, i = 0..n-1): the receipts must anchor with exactly the same tree.
func TestMerkle_MatchesJobServiceVectors(t *testing.T) {
	b, err := os.ReadFile("testdata/merkle.json")
	if err != nil {
		t.Fatal(err)
	}
	var vecs []struct {
		N      int    `json:"n"`
		Root   string `json:"root"`
		Proofs [][]struct {
			Hash string `json:"hash"`
			Left bool   `json:"left"`
		} `json:"proofs"`
	}
	if err := json.Unmarshal(b, &vecs); err != nil {
		t.Fatal(err)
	}
	if len(vecs) != 33 {
		t.Fatalf("%d vectors", len(vecs))
	}
	for _, v := range vecs {
		leaves := make([][]byte, v.N)
		for i := range leaves {
			h := sum([]byte{byte(i)})
			leaves[i] = h[:]
		}
		root, proofs := RootAndProofs(leaves)
		if hex.EncodeToString(root) != v.Root {
			t.Fatalf("n=%d: root differs from job-service", v.N)
		}
		for i, leaf := range leaves {
			if !VerifyProof(leaf, proofs[i], root) {
				t.Fatalf("n=%d leaf %d: own proof does not verify", v.N, i)
			}
		}
		if v.Proofs == nil {
			continue
		}
		for i, p := range v.Proofs {
			if len(p) != len(proofs[i]) {
				t.Fatalf("n=%d leaf %d: proof length %d, job-service %d", v.N, i, len(proofs[i]), len(p))
			}
			for j, s := range p {
				if hex.EncodeToString(proofs[i][j].Hash) != s.Hash || proofs[i][j].Left != s.Left {
					t.Fatalf("n=%d leaf %d step %d differs from job-service", v.N, i, j)
				}
			}
		}
	}
}

func TestMerkle_WrongLeafOrRoot_Refused(t *testing.T) {
	a, b, c := sum([]byte("a")), sum([]byte("b")), sum([]byte("c"))
	root, proofs := RootAndProofs([][]byte{a[:], b[:], c[:]})
	if VerifyProof(b[:], proofs[0], root) {
		t.Fatal("leaf b verified with a's proof")
	}
	if VerifyProof(a[:], proofs[0], c[:]) {
		t.Fatal("verified against a wrong root")
	}
	if r, p := RootAndProofs(nil); r != nil || p != nil {
		t.Fatal("empty input must give no root")
	}
}
