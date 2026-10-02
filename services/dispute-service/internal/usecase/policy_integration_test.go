package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"os"
	"strings"
	"testing"
)

// DoD §15: decisions cite a policy_version that points at a written document,
// and the stored hash is that document's (LF line endings, as in git). Editing
// the text without a new version fails here.
func TestPolicy_InForceVersionMatchesItsDocument(t *testing.T) {
	e := newEnv(t)
	var version, url string
	var hash []byte
	if err := e.pool.QueryRow(context.Background(), `SELECT version, document_url, document_hash FROM dispute.policy_versions
		WHERE effective_from <= now() ORDER BY effective_from DESC LIMIT 1`).Scan(&version, &url, &hash); err != nil {
		t.Fatal(err)
	}
	path, ok := strings.CutPrefix(url, "repo:")
	if !ok {
		t.Fatalf("policy %s does not point at a repo document: %s", version, url)
	}
	body, err := os.ReadFile("../../../../" + path)
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(bytes.ReplaceAll(body, []byte("\r\n"), []byte("\n")))
	if !bytes.Equal(sum[:], hash) {
		t.Fatalf("policy %s: document changed without a new version", version)
	}
}
