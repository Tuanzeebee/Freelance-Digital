package site

import (
	"slices"
	"testing"
)

func TestContentType_AllowlistOnly_FixedTypes(t *testing.T) {
	for p, want := range map[string]string{
		"index.html": "text/html; charset=utf-8", "a/B.HTM": "text/html; charset=utf-8", "app.js": "text/javascript; charset=utf-8",
		"m.mjs": "text/javascript; charset=utf-8", "s.css": "text/css; charset=utf-8", "d.json": "application/json",
		"i.svg": "image/svg+xml", "x.wasm": "application/wasm", "f.woff2": "font/woff2", "v.mp4": "video/mp4",
	} {
		if got, ok := ContentType(p); !ok || got != want {
			t.Errorf("ContentType(%q) = %q %v, want %q", p, got, ok, want)
		}
	}
	for _, p := range []string{"a.php", "b.exe", "c.map", "README", "x.html.bak", "y.sh", ".env", "z.key"} {
		if got, ok := ContentType(p); ok {
			t.Errorf("ContentType(%q) = %q, want refused", p, got)
		}
	}
}

func TestDrop_ReasonsForSecretsMapsHiddenAndUnknown(t *testing.T) {
	for p, want := range map[string]string{
		"index.html": "", "assets/app.js": "", "img/logo.png": "",
		".env": "hidden", ".env.production": "hidden", ".git/config": "hidden", "a/.DS_Store": "hidden", ".well-known/x.txt": "hidden",
		"id_rsa": "secret", "keys/id_ed25519.pub": "secret", "cert.pem": "secret", "tls.key": "secret", "store.p12": "secret", "a.pfx": "secret",
		"app.js.map": "source_map", "s.css.MAP": "source_map",
		"server.php": "not_allowed", "Makefile": "not_allowed", "run.sh": "not_allowed",
	} {
		if got := Drop(p); got != want {
			t.Errorf("Drop(%q) = %q, want %q", p, got, want)
		}
	}
}

func TestStripSourceMaps_RemovesOnlyTheDirectiveLines(t *testing.T) {
	in := "a();\n//# sourceMappingURL=app.js.map\nb();\r\n  //@ sourceMappingURL=x.map\r\n/*# sourceMappingURL=s.css.map */\nc(); // sourceMappingURL in text stays\n"
	want := "a();\nb();\r\nc(); // sourceMappingURL in text stays\n"
	if got := string(StripSourceMaps([]byte(in))); got != want {
		t.Fatalf("StripSourceMaps = %q, want %q", got, want)
	}
	if got := string(StripSourceMaps([]byte("x"))); got != "x" {
		t.Fatalf("no newline: %q", got)
	}
}

func TestNeedsStrip_ScriptsAndStylesOnly(t *testing.T) {
	for p, want := range map[string]bool{"a.js": true, "a.MJS": true, "a.css": true, "a.html": false, "a.json": false} {
		if NeedsStrip(p) != want {
			t.Errorf("NeedsStrip(%q) != %v", p, want)
		}
	}
}

func TestRoots_DirectoriesHoldingIndexHTML_ShallowFirst(t *testing.T) {
	got := Roots([]string{"src/index.ts", "dist/index.html", "index.html", "public/index.html", "a/b/index.html", "docs/INDEX.HTML", "x/index.htm", "dist/app.js"})
	want := []string{"/", "dist/", "public/", "a/b/"}
	if !slices.Equal(got, want) {
		t.Fatalf("Roots = %v, want %v", got, want)
	}
	if Roots([]string{"a.txt"}) != nil {
		t.Fatal("no root expected")
	}
}

func TestUnder_RelativePathWithinRoot(t *testing.T) {
	for _, c := range []struct {
		root, path, rel string
		ok              bool
	}{
		{"/", "index.html", "index.html", true}, {"/", "dist/a.js", "dist/a.js", true},
		{"dist/", "dist/a.js", "a.js", true}, {"dist/", "dist2/a.js", "", false}, {"dist/", "a.js", "", false},
	} {
		rel, ok := Under(c.root, c.path)
		if rel != c.rel || ok != c.ok {
			t.Errorf("Under(%q,%q) = %q %v", c.root, c.path, rel, ok)
		}
	}
}
