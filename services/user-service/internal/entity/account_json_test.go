package entity

import (
	"encoding/json"
	"strings"
	"testing"
)

// Clients tell a server that records terms from one that does not by the key
// (ADR-055), so it is sent even before the first acceptance.
func TestAccountJSON_NoAcceptance_KeepsTermsKey(t *testing.T) {
	raw, err := json.Marshal(Account{})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"terms_accepted_version":""`) {
		t.Fatalf("terms_accepted_version missing: %s", raw)
	}
}
