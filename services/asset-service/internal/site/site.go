// Package site holds the rules of interactive static-site previews (PE-2 Part B, ADR-065): which
// files of a seller's site are shipped, under which fixed content type, and how a session label is
// made and read. asset-service, asset-worker and preview-gateway share it, so the three agree.
package site

import (
	"bytes"
	"path"
	"slices"
	"strings"
)

// Limits (D-23 R-3): what one site may hold once packaged.
const (
	MaxFiles     = 2000
	MaxBytes     = 50 << 20
	MaxFileBytes = 10 << 20
	// ConsentVersion names the opt-in text the seller ticked (spec 4.2); a new text gets a new value.
	ConsentVersion = "site-v1"
)

// types: the only extensions shipped, each with a fixed content type (never sniffed).
var types = map[string]string{
	".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".json": "application/json", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
	".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
	".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon",
	".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf",
	".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wasm": "application/wasm",
}

// ContentType is the type a shipped file is served with; false when its extension is not allowed.
func ContentType(p string) (string, bool) {
	t, ok := types[strings.ToLower(path.Ext(p))]
	return t, ok
}

// secretExts are key and certificate files; secretNames are private key files by name.
var (
	secretExts  = []string{".pem", ".key", ".p12", ".pfx", ".keystore", ".jks"}
	secretNames = []string{"id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"}
)

// Drop says why a file (path relative to the site root) is not shipped, "" when it is: "hidden"
// (a dotfile or anything under a dot directory: .env, .git), "secret" (keys, certificates),
// "source_map", "not_allowed" (outside the allowlist).
func Drop(rel string) string {
	for _, seg := range strings.Split(rel, "/") {
		if strings.HasPrefix(seg, ".") {
			return "hidden"
		}
	}
	base, ext := strings.ToLower(path.Base(rel)), strings.ToLower(path.Ext(rel))
	if slices.Contains(secretExts, ext) || slices.ContainsFunc(secretNames, func(n string) bool { return strings.HasPrefix(base, n) }) {
		return "secret"
	}
	if ext == ".map" {
		return "source_map"
	}
	if _, ok := types[ext]; !ok {
		return "not_allowed"
	}
	return ""
}

// NeedsStrip: scripts and styles lose their sourceMappingURL lines before they are shipped.
func NeedsStrip(p string) bool {
	return slices.Contains([]string{".js", ".mjs", ".css"}, strings.ToLower(path.Ext(p)))
}

// StripSourceMaps removes every line that is only a sourceMappingURL directive (//# , //@ or /*#),
// so a shipped file never points the browser at a source map.
func StripSourceMaps(b []byte) []byte {
	out := make([]byte, 0, len(b))
	for _, l := range bytes.SplitAfter(b, []byte("\n")) {
		t := bytes.TrimSpace(l)
		if bytes.HasPrefix(t, []byte("//# sourceMappingURL=")) || bytes.HasPrefix(t, []byte("//@ sourceMappingURL=")) ||
			bytes.HasPrefix(t, []byte("/*# sourceMappingURL=")) {
			continue
		}
		out = append(out, l...)
	}
	return out
}

// Roots lists the directories that hold an index.html at their top: "/" for the bundle's top,
// "dist/" and so on, shallowest first. paths are normalised bundle names.
func Roots(paths []string) []string {
	var out []string
	for _, p := range paths {
		if path.Base(p) != "index.html" {
			continue
		}
		root := "/"
		if d := path.Dir(p); d != "." {
			root = d + "/"
		}
		if !slices.Contains(out, root) {
			out = append(out, root)
		}
	}
	slices.SortFunc(out, func(a, b string) int {
		if da, db := strings.Count(a, "/"), strings.Count(b, "/"); da != db {
			return da - db
		}
		return strings.Compare(a, b)
	})
	return out
}

// Under returns p relative to root ("/" or "dir/"), false when p is not inside it.
func Under(root, p string) (string, bool) {
	if root == "/" {
		return p, true
	}
	rel, ok := strings.CutPrefix(p, root)
	if !ok || rel == "" {
		return "", false
	}
	return rel, true
}
