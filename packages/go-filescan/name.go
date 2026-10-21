package filescan

import (
	"path"
	"strings"
	"unicode"
)

// StripFormat drops Unicode format runes (category Cf): bidi overrides such as
// U+202E, zero-width characters such as U+200B, BOM. They are invisible but
// let "invoice<RLO>fdp.exe" render as "invoiceexe.pdf".
func StripFormat(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, s)
}

// CleanFilename keeps a safe display name: base name, no control or format
// characters, no double quotes, at most 200 runes. Returns "" when nothing is
// left; callers must reject or replace an empty name.
func CleanFilename(s string) string {
	s = path.Base(strings.ReplaceAll(strings.TrimSpace(StripFormat(s)), "\\", "/"))
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == '"' {
			return -1
		}
		return r
	}, s)
	if s == "." || s == "/" {
		return ""
	}
	if r := []rune(s); len(r) > 200 {
		s = string(r[:200])
	}
	return s
}
