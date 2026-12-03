package evidence

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"testing"
)

// The same vectors are checked by the web app and scripts/verify_asset.mjs.
func TestEventHash_GoldenVector(t *testing.T) {
	b, err := os.ReadFile("testdata/eventhash.json")
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		Cases []struct {
			Prev      string `json:"prev"`
			JWS       string `json:"jws"`
			EventHash string `json:"event_hash"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(b, &v); err != nil || len(v.Cases) != 2 {
		t.Fatalf("%v %d", err, len(v.Cases))
	}
	for _, c := range v.Cases {
		prev, _ := hex.DecodeString(c.Prev)
		if len(prev) == 0 {
			prev = nil
		}
		h := EventHash(prev, c.JWS)
		if hex.EncodeToString(h[:]) != c.EventHash {
			t.Errorf("prev %q: %x, want %s", c.Prev, h, c.EventHash)
		}
	}
}
