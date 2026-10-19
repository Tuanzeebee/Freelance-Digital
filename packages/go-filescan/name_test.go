package filescan

import (
	"strings"
	"testing"
)

func TestCleanFilename_BidiAndControls_Stripped(t *testing.T) {
	for in, want := range map[string]string{
		"invoice\u202efdp.exe": "invoicefdp.exe", // RTLO
		"a\u200bb.pdf":         "ab.pdf",         // zero-width space
		`..\..\evil.png`:       "evil.png",
		"  report\x00.pdf ":    "report.pdf",
		".":                    "",
		`x"y.pdf`:              "xy.pdf",
	} {
		if got := CleanFilename(in); got != want {
			t.Errorf("%q: got %q want %q", in, got, want)
		}
	}
	if n := len([]rune(CleanFilename(strings.Repeat("á", 300)))); n != 200 {
		t.Fatalf("len %d", n)
	}
}

func TestStripFormat_FormatRunesOnly_Removed(t *testing.T) {
	if got := StripFormat("a\u202eb\u200bc\u2066d\ufeffe"); got != "abcde" {
		t.Fatalf("got %q", got)
	}
	if got := StripFormat("tiếng Việt.pdf"); got != "tiếng Việt.pdf" {
		t.Fatalf("visible text altered: %q", got)
	}
}
