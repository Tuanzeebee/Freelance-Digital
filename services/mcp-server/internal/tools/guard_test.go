package tools

import (
	"strings"
	"testing"
)

func TestScrubText_OwnSecretAndFormatsRedacted(t *testing.T) {
	own := []byte("this-is-the-confirm-secret-value")
	in := "err: " + string(own) + " amqp://guest:guest@rabbitmq:5672/ whsec_abcdefgh1234 AKIAABCDEFGHIJKLMNOP"
	got := scrubText(in, [][]byte{own})
	for _, leak := range []string{string(own), "guest:guest", "whsec_abcdefgh1234", "AKIAABCDEFGHIJKLMNOP"} {
		if strings.Contains(got, leak) {
			t.Fatalf("leaked %q in %q", leak, got)
		}
	}
}

func TestScrubText_PublicDataKept(t *testing.T) {
	in := "tx 0x" + strings.Repeat("a1", 32) + " https://provaspace.app/jobs/1 sk-short Figma, React"
	if got := scrubText(in, nil); got != in {
		t.Fatalf("public data changed: %q", got)
	}
}

func TestUsernameArg(t *testing.T) {
	for _, ok := range []string{"alice", "nguyen-van-a", "Bob_1"} {
		if !usernameArgOK(ok) {
			t.Fatalf("%q refused", ok)
		}
	}
	for _, bad := range []string{"", "me", "Me", "a/b", "a..b", "-x", "a b"} {
		if usernameArgOK(bad) {
			t.Fatalf("%q accepted", bad)
		}
	}
}
