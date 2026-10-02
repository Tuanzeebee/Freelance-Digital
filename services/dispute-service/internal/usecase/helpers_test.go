package usecase

import (
	"strings"
	"testing"
)

func TestCleanFilename_UntrustedNames_SafeDisplayName(t *testing.T) {
	for in, want := range map[string]string{
		"  report.pdf ":          "report.pdf",
		"../../etc/passwd":       "passwd",
		`C:\Users\x\shot.png`:    "shot.png",
		"a\x00b\r\n\"c\".txt":    "abc.txt",
		"/":                      "",
		"":                       "",
		"dir/":                   "dir",
		strings.Repeat("é", 250): strings.Repeat("é", 200),
	} {
		if got := cleanFilename(in); got != want {
			t.Errorf("cleanFilename(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestEvidenceParty_Admin_RecordedAsModerator(t *testing.T) {
	if evidenceParty(roleAdmin) != roleModerator || evidenceParty(roleBuyer) != roleBuyer {
		t.Fatal("evidence.party has no admin value")
	}
}
