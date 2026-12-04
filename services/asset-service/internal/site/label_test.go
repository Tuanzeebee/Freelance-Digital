package site

import (
	"errors"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

var testKey = []byte("0123456789abcdef0123456789abcdef")

func TestLabel_RoundTrip_DNSSafe58(t *testing.T) {
	id, now := uuid.New(), time.Unix(1_800_000_000, 0)
	l := NewLabel(testKey, id, 7, now.Add(15*time.Minute))
	if len(l) != LabelLen || !regexp.MustCompile(`^[a-z2-7]+$`).MatchString(l) {
		t.Fatalf("label %q (%d chars)", l, len(l))
	}
	g, err := ParseLabel(testKey, l, now)
	if err != nil || g.PreviewID != id || g.Publication != 7 || !g.Expires.Equal(now.Add(15*time.Minute)) {
		t.Fatalf("%+v %v", g, err)
	}
	if _, err := ParseLabel(testKey, strings.ToUpper(l), now); err != nil {
		t.Fatalf("hosts are case-insensitive: %v", err)
	}
}

// Two viewers who open the same preview in the same second still get two origins (D1 load run:
// 40 sessions minted in a few seconds came out as 3 labels, so viewers shared storage and a bucket).
func TestLabel_SameInputs_DistinctOrigins(t *testing.T) {
	id, now := uuid.New(), time.Unix(1_800_000_000, 0)
	seen := map[string]bool{}
	for range 1000 {
		l := NewLabel(testKey, id, 1, now.Add(15*time.Minute))
		if seen[l] {
			t.Fatalf("label repeated for one second: %q", l)
		}
		seen[l] = true
		if g, err := ParseLabel(testKey, l, now); err != nil || g.PreviewID != id {
			t.Fatalf("%+v %v", g, err)
		}
	}
}

// Review Focus 2: tampered, foreign-key, overlong or expired labels are refused.
func TestLabel_Refusals(t *testing.T) {
	id, now := uuid.New(), time.Unix(1_800_000_000, 0)
	l := NewLabel(testKey, id, 3, now.Add(time.Minute))
	flip := []byte(l)
	flip[5] = map[bool]byte{true: 'b', false: 'a'}[flip[5] == 'a']
	for name, bad := range map[string]string{
		"tampered":   string(flip),
		"other key":  NewLabel([]byte("another key another key another k"), id, 3, now.Add(time.Minute)),
		"overlong":   l + "a",
		"short":      l[:LabelLen-1],
		"not base32": l[:LabelLen-1] + "1",
		"empty":      "",
		"other pub":  swapPublication(t, l, 4),
	} {
		if _, err := ParseLabel(testKey, bad, now); !errors.Is(err, ErrLabel) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := ParseLabel(testKey, l, now.Add(time.Minute)); !errors.Is(err, ErrExpired) {
		t.Fatalf("expired: %v", err)
	}
}

// swapPublication re-encodes the label with another publication but the old MAC.
func swapPublication(t *testing.T, l string, pub uint32) string {
	t.Helper()
	raw, err := labelEncoding.DecodeString(strings.ToUpper(l))
	if err != nil {
		t.Fatal(err)
	}
	raw[16], raw[17], raw[18], raw[19] = byte(pub>>24), byte(pub>>16), byte(pub>>8), byte(pub)
	return strings.ToLower(labelEncoding.EncodeToString(raw))
}

func TestCleanPath_RefusesTraversalAndOddEncodings(t *testing.T) {
	for raw, want := range map[string]string{
		"/": "index.html", "": "index.html", "/app.js": "app.js", "/docs/": "docs/index.html", "/img/a%20b.png": "img/a b.png",
		"/assets/logo.png": "assets/logo.png",
	} {
		if got, ok := CleanPath(raw); !ok || got != want {
			t.Errorf("CleanPath(%q) = %q %v, want %q", raw, got, ok, want)
		}
	}
	for _, raw := range []string{"/../x", "/a/../b", "/%2e%2e/x", "/%2E%2e/x", "/a%2fb", "/a%5cb", "/a\\b", "/a%00b", "//etc/passwd", "/a//b",
		"/.env", "/.git/config", "/x.map", "/x.php", "/%zz", "/a/./b"} {
		if got, ok := CleanPath(raw); ok {
			t.Errorf("CleanPath(%q) accepted as %q", raw, got)
		}
	}
}
