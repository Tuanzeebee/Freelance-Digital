package usecase

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"path"
	"regexp"
	"slices"
	"sort"
	"strings"
)

var (
	errFigmaLink = errors.New("not a valid figma.com link")
	figmaKinds   = []string{"file", "design", "proto", "board", "slides"}
	figmaKey     = regexp.MustCompile(`^[A-Za-z0-9]{10,}$`)
)

// NormalizeFigmaURL accepts only https links on figma.com / www.figma.com that
// point at a file, and returns the canonical https://www.figma.com/<kind>/<key>
// (plus ?node-id=<v> when present). Everything else, including any extra query
// parameter, is dropped so the stored value can never carry a redirect or tracker.
func NormalizeFigmaURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if len(raw) > 2048 {
		return "", fmt.Errorf("usecase.NormalizeFigmaURL: %w", errFigmaLink)
	}
	u, err := url.Parse(raw)
	if err != nil {
		return "", fmt.Errorf("usecase.NormalizeFigmaURL: %w", err)
	}
	host := strings.ToLower(u.Host) // u.Host still contains any port, so ":8443" fails the match below
	seg := strings.Split(strings.TrimPrefix(u.Path, "/"), "/")
	if u.Scheme != "https" || u.User != nil || (host != "figma.com" && host != "www.figma.com") ||
		len(seg) < 2 || !slices.Contains(figmaKinds, seg[0]) || !figmaKey.MatchString(seg[1]) {
		return "", fmt.Errorf("usecase.NormalizeFigmaURL: %w", errFigmaLink)
	}
	out := "https://www.figma.com/" + seg[0] + "/" + seg[1]
	if n := u.Query().Get("node-id"); n != "" {
		out += "?" + url.Values{"node-id": {n}}.Encode()
	}
	return out, nil
}

var (
	contactHosts = []string{"t.me", "telegram.me", "zalo.me", "wa.me", "m.me", "discord.gg"}
	shorteners   = []string{"bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy"}
	executables  = strings.Fields(".exe .dll .scr .com .bat .cmd .ps1 .vbs .vbe .js .jse .wsf .wsh .hta .jar .msi .apk .lnk .sh .app .dmg")

	urlRe = regexp.MustCompile(`(?i)https?://[^\s<>"']+`)
	// Contact domains written without a scheme ("liên hệ t.me/abc") and skype: links.
	contactRe = regexp.MustCompile(`(?i)(?:^|[^a-z0-9.-])(?:` + strings.ReplaceAll(strings.Join(contactHosts, "|"), ".", `\.`) + `)/|(?i:\bskype:)`)
	phoneRe   = regexp.MustCompile(`(?:\+84[ .-]?|\b0)(?:\d[ .-]?){8,9}\d`)
	// Browsers read "2130706433" and "0x7f.0.0.1" as IPv4; a real host never has an all-numeric label set.
	numericHostRe = regexp.MustCompile(`^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+))*$`)
)

// LinkFlags returns the sorted, de-duplicated risk codes found in the given
// texts, or nil when they are clean. ponytail: heuristic only (scheme-less
// links other than the contact domains are not scanned); moderation decides.
func LinkFlags(texts ...string) []string {
	found := map[string]bool{}
	for _, text := range texts {
		if phoneRe.MatchString(text) {
			found["phone"] = true
		}
		if contactRe.MatchString(text) {
			found["off_platform_contact"] = true
		}
		for _, m := range urlRe.FindAllString(text, -1) {
			// Trailing punctuation is prose, not part of the link: "(https://x.com/a.exe)".
			urlFlags(strings.TrimRight(m, ".,;:!?)"), found)
		}
	}
	if len(found) == 0 {
		return nil
	}
	flags := make([]string, 0, len(found))
	for f := range found {
		flags = append(flags, f)
	}
	sort.Strings(flags)
	return flags
}

func urlFlags(raw string, found map[string]bool) {
	u, err := url.Parse(raw)
	if err != nil {
		return
	}
	host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".") // "bit.ly." resolves like "bit.ly"
	if net.ParseIP(host) != nil || numericHostRe.MatchString(host) {
		found["ip_host"] = true
	}
	if strings.Contains(host, "xn--") || !isASCII(host) {
		found["punycode"] = true
	}
	if u.User != nil {
		found["userinfo"] = true
	}
	if p := u.Port(); p != "" && p != "443" && p != "80" {
		found["port"] = true
	}
	if hostIn(host, shorteners) {
		found["shortener"] = true
	}
	if hostIn(host, contactHosts) {
		found["off_platform_contact"] = true
	}
	last := u.Path[strings.LastIndex(u.Path, "/")+1:]
	// Windows ignores trailing dots and spaces, so "setup.exe." still runs.
	if slices.Contains(executables, strings.ToLower(path.Ext(strings.TrimRight(last, ". ")))) {
		found["download_link"] = true
	}
}

func hostIn(host string, domains []string) bool {
	for _, d := range domains {
		if host == d || strings.HasSuffix(host, "."+d) {
			return true
		}
	}
	return false
}

func isASCII(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] >= 0x80 {
			return false
		}
	}
	return true
}
