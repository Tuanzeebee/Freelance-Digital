//go:build linux && !soffice

package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// These tests run a fake soffice (a shell script) so they need no LibreOffice; the real one is
// exercised by soffice_test.go inside the image (build tag soffice).

func docx(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	for _, n := range []string{"[Content_Types].xml", "word/document.xml"} {
		w, _ := zw.Create(n)
		_, _ = w.Write([]byte("<x/>"))
	}
	_ = zw.Close()
	return b.Bytes()
}

// fake writes an executable soffice script; body runs with $out (the --outdir) and $in set.
func fake(t *testing.T, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "soffice")
	script := `#!/bin/sh
if [ "$1" = "--version" ]; then echo "LibreOffice 99.1.2.3 abc(Build:1)"; exit 0; fi
out=""; prev=""; in=""
for a in "$@"; do [ "$prev" = "--outdir" ] && out=$a; prev=$a; in=$a; done
` + body + "\n"
	if err := os.WriteFile(p, []byte(script), 0o700); err != nil { // #nosec G306 -- test script
		t.Fatal(err)
	}
	return p
}

func newTest(t *testing.T, soffice string, deadline time.Duration) (*server, string) {
	t.Helper()
	work := t.TempDir()
	s := newServer(soffice, work, deadline)
	if err := s.prepare(); err != nil {
		t.Fatal(err)
	}
	return s, work
}

const okPDF = `printf '%%PDF-1.7 fake' > "$out/in.pdf"`

func TestConvert_ValidFile_ReturnsPDFAndBuild(t *testing.T) {
	s, work := newTest(t, fake(t, okPDF), 5*time.Second)
	rec := call(s, http.MethodPost, "/convert?type=docx", docx(t))
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Body.String(), "%PDF-") {
		t.Fatalf("status %d body %q", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/pdf" {
		t.Errorf("content type %q", ct)
	}
	if b := rec.Header().Get("X-Renderer-Build"); b != "LibreOffice 99.1.2.3" {
		t.Errorf("build %q", b)
	}
	if left, _ := os.ReadDir(work); len(left) != 0 {
		t.Errorf("work dir not cleaned: %v", left)
	}
}

func TestConvert_Arguments_ForceFilterAndPageRange(t *testing.T) {
	s, _ := newTest(t, fake(t, `printf '%%PDF-' > "$out/in.pdf"; printf '%s\n' "$@" >> "$out/in.pdf"`), 5*time.Second)
	rec := call(s, http.MethodPost, "/convert?type=pptx", func() []byte {
		var b bytes.Buffer
		zw := zip.NewWriter(&b)
		for _, n := range []string{"[Content_Types].xml", "ppt/presentation.xml"} {
			w, _ := zw.Create(n)
			_, _ = w.Write([]byte("<x/>"))
		}
		_ = zw.Close()
		return b.Bytes()
	}())
	args := rec.Body.String()
	for _, want := range []string{"--headless", "--norestore", "--infilter=Impress MS PowerPoint 2007 XML",
		`pdf:impress_pdf_Export:{"PageRange":{"type":"string","value":"1-25"}}`, "-env:UserInstallation=file://"} {
		if !strings.Contains(args, want) {
			t.Errorf("missing %q in\n%s", want, args)
		}
	}
}

func TestConvert_ChildEnvironment_HasNothingFromParent(t *testing.T) {
	t.Setenv("PROVA_SECRET_X", "leak")
	s, _ := newTest(t, fake(t, `printf '%%PDF-\n' > "$out/in.pdf"; env >> "$out/in.pdf"`), 5*time.Second)
	rec := call(s, http.MethodPost, "/convert?type=docx", docx(t))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	var keys []string
	for _, l := range strings.Split(strings.TrimSpace(rec.Body.String()), "\n")[1:] {
		k, _, _ := strings.Cut(l, "=")
		keys = append(keys, k)
	}
	allowed := map[string]bool{"HOME": true, "TMPDIR": true, "PATH": true, "LANG": true, "SAL_USE_VCLPLUGIN": true, "PWD": true, "SHLVL": true}
	for _, k := range keys {
		if !allowed[k] {
			t.Errorf("unexpected variable %q in the child (all: %v)", k, keys)
		}
	}
}

func TestConvert_Profile_HardenedSettingsWritten(t *testing.T) {
	s, _ := newTest(t, fake(t, `printf '%%PDF-\n' > "$out/in.pdf"; cat "$out/profile/user/registrymodifications.xcu" >> "$out/in.pdf"`), 5*time.Second)
	body := call(s, http.MethodPost, "/convert?type=docx", docx(t)).Body.String()
	for _, want := range []string{`"MacroSecurityLevel"`, `"DisableMacrosExecution"`, `"BlockUntrustedRefererLinks"`, `"DisableActiveContent"`} {
		if !strings.Contains(body, want) {
			t.Errorf("profile lacks %s", want)
		}
	}
}

func TestConvert_Deadline_KillsWholeGroup(t *testing.T) {
	marker := "prova-office-stray-" + filepath.Base(t.TempDir())
	s, work := newTest(t, fake(t, `sh -c "exec -a `+marker+` sleep 300" & sleep 300`), 500*time.Millisecond)
	start := time.Now()
	rec := call(s, http.MethodPost, "/convert?type=docx", docx(t))
	if rec.Code != http.StatusUnprocessableEntity || codeOf(rec) != "OFFICE_LIMIT" {
		t.Fatalf("status %d code %q", rec.Code, codeOf(rec))
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Errorf("took %s", d)
	}
	time.Sleep(200 * time.Millisecond)
	if alive(marker) {
		t.Error("a process of the killed document is still running")
	}
	if left, _ := os.ReadDir(work); len(left) != 0 {
		t.Errorf("work dir not cleaned: %v", left)
	}
}

func TestConvert_StrayAfterNormalExit_Killed(t *testing.T) {
	marker := "prova-office-daemon-" + filepath.Base(t.TempDir())
	s, _ := newTest(t, fake(t, `sh -c "exec -a `+marker+` sleep 300" & `+okPDF), 5*time.Second)
	if rec := call(s, http.MethodPost, "/convert?type=docx", docx(t)); rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	time.Sleep(200 * time.Millisecond)
	if alive(marker) {
		t.Error("a process left behind by a finished document is still running")
	}
}

func TestConvert_Outcomes(t *testing.T) {
	cases := []struct {
		name, script, typ string
		body              []byte
		status            int
		code              string
	}{
		{"no output means LibreOffice could not load it", `echo "Error: source file could not be loaded" >&2`, "docx", nil, 422, "OFFICE_CORRUPT"},
		{"output that is not a PDF", `echo hello > "$out/in.pdf"`, "docx", nil, 422, "OFFICE_LIMIT"},
		{"PDF over 10 MiB", `printf '%%PDF-' > "$out/in.pdf"; head -c 10485800 /dev/zero >> "$out/in.pdf"`, "docx", nil, 422, "OFFICE_LIMIT"},
		{"killed by a signal (out of memory)", `kill -9 $$`, "docx", nil, 422, "OFFICE_LIMIT"},
		{"encrypted is refused before LibreOffice", `touch /proc/self/fail; exit 1`, "docx",
			append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, []byte("E\x00n\x00c\x00r\x00y\x00p\x00t\x00i\x00o\x00n\x00I\x00n\x00f\x00o\x00")...), 422, "OFFICE_ENCRYPTED"},
		{"spoofed extension", okPDF, "pptx", nil, 422, "OFFICE_CORRUPT"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s, _ := newTest(t, fake(t, c.script), 5*time.Second)
			body := c.body
			if body == nil {
				body = docx(t)
			}
			rec := call(s, http.MethodPost, "/convert?type="+c.typ, body)
			if rec.Code != c.status || codeOf(rec) != c.code {
				t.Errorf("status %d code %q, want %d %q", rec.Code, codeOf(rec), c.status, c.code)
			}
		})
	}
}

// oosplash survives when the kernel kills soffice.bin for memory and exits normally with no PDF;
// the container's oom_kill counter tells that apart from a file LibreOffice could not load.
func TestConvert_OOMKillOfGrandchild_Limit(t *testing.T) {
	events := filepath.Join(t.TempDir(), "memory.events")
	if err := os.WriteFile(events, []byte("low 0\nhigh 0\nmax 3\noom 1\noom_kill 1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	// The fake "LibreOffice" bumps the counter the way the kernel would, then exits 1 with no PDF.
	s, _ := newTest(t, fake(t, `printf 'low 0\nhigh 0\nmax 4\noom 2\noom_kill 2\n' > `+events+`; exit 1`), 5*time.Second)
	s.oomEvents = events
	rec := call(s, http.MethodPost, "/convert?type=docx", docx(t))
	if codeOf(rec) != "OFFICE_LIMIT" {
		t.Errorf("code %q, want OFFICE_LIMIT", codeOf(rec))
	}
	s2, _ := newTest(t, fake(t, `exit 1`), 5*time.Second)
	s2.oomEvents = events
	if rec := call(s2, http.MethodPost, "/convert?type=docx", docx(t)); codeOf(rec) != "OFFICE_CORRUPT" {
		t.Errorf("no new oom_kill: code %q, want OFFICE_CORRUPT", codeOf(rec))
	}
}

func TestConvert_RequestChecks(t *testing.T) {
	s, _ := newTest(t, fake(t, okPDF), 5*time.Second)
	if rec := call(s, http.MethodGet, "/convert?type=docx", nil); rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("GET: %d", rec.Code)
	}
	for _, typ := range []string{"", "exe", "pdf", "../x", "DOCX"} {
		if rec := call(s, http.MethodPost, "/convert?type="+typ, docx(t)); rec.Code != http.StatusBadRequest {
			t.Errorf("type %q: %d", typ, rec.Code)
		}
	}
	if rec := call(s, http.MethodPost, "/convert?type=docx", make([]byte, 20<<20+1)); rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("over 20 MiB: %d", rec.Code)
	}
}

func TestConvert_Busy_503(t *testing.T) {
	s, _ := newTest(t, fake(t, okPDF), 5*time.Second)
	s.busy <- struct{}{}
	defer func() { <-s.busy }()
	if rec := call(s, http.MethodPost, "/convert?type=docx", docx(t)); rec.Code != http.StatusServiceUnavailable {
		t.Errorf("busy: %d", rec.Code)
	}
}

func TestHealth_ReadyOnlyAfterVersion(t *testing.T) {
	s := newServer(fake(t, okPDF), t.TempDir(), time.Second)
	if rec := call(s, http.MethodGet, "/health", nil); rec.Code != http.StatusServiceUnavailable {
		t.Errorf("before prepare: %d", rec.Code)
	}
	if err := s.prepare(); err != nil {
		t.Fatal(err)
	}
	if rec := call(s, http.MethodGet, "/health", nil); rec.Code != http.StatusOK {
		t.Errorf("after prepare: %d", rec.Code)
	}
	broken := newServer(filepath.Join(t.TempDir(), "missing"), t.TempDir(), time.Second)
	if err := broken.prepare(); err == nil {
		t.Error("prepare with no soffice succeeded")
	}
}
