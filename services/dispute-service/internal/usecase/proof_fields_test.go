package usecase

import (
	"encoding/json"
	"reflect"
	"sort"
	"testing"
)

// jsonKeys collects every object key in v, nested ones as "parent.child".
func jsonKeys(t *testing.T, v any) []string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	var m any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	var walk func(prefix string, x any)
	walk = func(prefix string, x any) {
		switch y := x.(type) {
		case map[string]any:
			for k, val := range y {
				seen[prefix+k] = true
				walk(prefix+k+".", val)
			}
		case []any:
			for _, val := range y {
				walk(prefix, val)
			}
		}
	}
	walk("", m)
	out := make([]string, 0, len(seen))
	for k := range seen {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// The public GET /cases/:no/proof carries hashes, Merkle proof, root and tx
// plus the enum fields and fixed summaries the event hash covers: no actor
// id, name, amount, evidence or message. A new field must be added here on purpose.
func TestProof_PublicFields_HashesOnly(t *testing.T) {
	p := Proof{CaseID: "c", CaseNo: "n", Scheme: "s", Events: []ProofEvent{{Anchor: &EventAnchor{
		Proof: []ProofNode{{Hash: "h", Side: "left"}}, ChainID: 1, TxHash: "t", BlockNumber: 1, AnchoredBy: "a", ExplorerURL: "u"}}}}
	want := []string{"case_id", "case_no", "events", "events.action", "events.actor_role", "events.anchor",
		"events.anchor.anchored_by", "events.anchor.batch_id", "events.anchor.block_number", "events.anchor.chain_id",
		"events.anchor.explorer_url", "events.anchor.leaf_count", "events.anchor.leaf_index", "events.anchor.merkle_root",
		"events.anchor.proof", "events.anchor.proof.hash", "events.anchor.proof.side", "events.anchor.status",
		"events.anchor.tx_hash", "events.created_at", "events.event_hash", "events.from_status", "events.payload_hash",
		"events.public_summary", "events.seq", "events.to_status", "scheme"}
	if got := jsonKeys(t, p); !reflect.DeepEqual(got, want) {
		t.Fatalf("public proof fields changed:\n got %v\nwant %v", got, want)
	}
}
