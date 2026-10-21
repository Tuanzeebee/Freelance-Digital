package usecase

import (
	"strings"
	"testing"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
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
		"invoice\u202efdp.exe":   "invoicefdp.exe", // RTLO would render it as "invoiceexe.pdf"
		strings.Repeat("é", 250): strings.Repeat("é", 200),
	} {
		if got := filescan.CleanFilename(in); got != want {
			t.Errorf("CleanFilename(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestEvidenceParty_Admin_RecordedAsModerator(t *testing.T) {
	if evidenceParty(roleAdmin) != roleModerator || evidenceParty(roleBuyer) != roleBuyer {
		t.Fatal("evidence.party has no admin value")
	}
}
