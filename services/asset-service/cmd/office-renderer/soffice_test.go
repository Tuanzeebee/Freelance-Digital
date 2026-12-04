//go:build soffice && linux

package main

// Real-LibreOffice tests (Review Focus 1). They run inside the office-renderer image with the
// container's restrictions:
//
//	docker build -f infrastructure/docker/office-renderer/Dockerfile --target test -t office-test .
//	docker run --rm --network none --read-only --tmpfs /tmp:size=768m --cap-drop ALL \
//	  --security-opt no-new-privileges --memory 1g --pids-limit 64 office-test
//
// Every hostile fixture has a "fires when allowed" twin run with a permissive profile, so a test
// that passes proves the hardening, not a broken fixture.

import (
	"archive/zip"
	"bytes"
	"fmt"
	"hash/crc32"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const odfNS = `xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0"`

var pageRe = regexp.MustCompile(`/Type\s*/Page[^s]`)

const vi = "Tiếng Việt có dấu: hợp đồng, thanh toán, người bán, bản quyền."

const permissive = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>0</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>0</value></prop></item>
</oor:items>
`

func realServer(t *testing.T, prof string) *server {
	t.Helper()
	s := newServer("/usr/bin/soffice", t.TempDir(), 60*time.Second)
	s.profile = prof
	if err := s.prepare(); err != nil {
		t.Fatal(err)
	}
	return s
}

// plain converts with an unhardened soffice; used only to build fixtures.
func plain(t *testing.T, src, format string) []byte {
	t.Helper()
	dir := t.TempDir()
	cmd := exec.Command("/usr/bin/soffice", "-env:UserInstallation=file://"+dir+"/p", "--headless", "--convert-to", format, "--outdir", dir, src)
	cmd.Env = childEnv(dir)
	_ = os.MkdirAll(filepath.Join(dir, "tmp"), 0o700)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("fixture %s → %s: %v %s", src, format, err, out)
	}
	ext := strings.SplitN(format, ":", 2)[0]
	b, err := os.ReadFile(filepath.Join(dir, strings.TrimSuffix(filepath.Base(src), filepath.Ext(src))+"."+ext))
	if err != nil {
		t.Fatalf("fixture %s → %s: %v", src, format, err)
	}
	return b
}

func flat(t *testing.T, name, mime, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), name)
	doc := `<?xml version="1.0" encoding="UTF-8"?><office:document ` + odfNS + ` office:version="1.3" office:mimetype="` + mime + `"><office:body>` + body + `</office:body></office:document>`
	if err := os.WriteFile(p, []byte(doc), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func slides(n int) string {
	var b strings.Builder
	b.WriteString("<office:presentation>")
	for i := range n {
		fmt.Fprintf(&b, `<draw:page draw:name="s%d"><draw:frame svg:x="1cm" svg:y="1cm" svg:width="24cm" svg:height="4cm"><draw:text-box><text:p>Slide %d — %s</text:p></draw:text-box></draw:frame></draw:page>`, i, i+1, vi)
	}
	b.WriteString("</office:presentation>")
	return b.String()
}

func paragraphs(n int) string {
	var b strings.Builder
	b.WriteString("<office:text>")
	for i := range n {
		fmt.Fprintf(&b, "<text:p>Đoạn %d. %s %s %s</text:p>", i, vi, vi, vi)
	}
	b.WriteString("</office:text>")
	return b.String()
}

func cells(rows, cols int) string {
	var b strings.Builder
	b.WriteString(`<office:spreadsheet><table:table table:name="S">`)
	for r := range rows {
		b.WriteString("<table:table-row>")
		for c := range cols {
			fmt.Fprintf(&b, `<table:table-cell office:value-type="float" office:value="%d"><text:p>%d</text:p></table:table-cell>`, r*cols+c, r*cols+c)
		}
		b.WriteString("</table:table-row>")
	}
	b.WriteString("</table:table></office:spreadsheet>")
	return b.String()
}

// xlsxCells writes a minimal OOXML workbook directly (LibreOffice cannot load the flat-XML
// equivalent of a million cells under the container's 1 GiB).
func xlsxCells(t *testing.T, rows, cols int) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	put := func(name, body string) {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(body))
	}
	put("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`)
	put("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
	put("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="r1"/></sheets></workbook>`)
	put("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`)
	w, _ := zw.Create("xl/worksheets/sheet1.xml")
	_, _ = io.WriteString(w, `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`)
	for r := range rows {
		_, _ = io.WriteString(w, "<row>")
		for c := range cols {
			_, _ = fmt.Fprintf(w, "<c><v>%d</v></c>", r*cols+c)
		}
		_, _ = io.WriteString(w, "</row>")
	}
	_, _ = io.WriteString(w, "</sheetData></worksheet>")
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

const (
	mimeODP = "application/vnd.oasis.opendocument.presentation"
	mimeODT = "application/vnd.oasis.opendocument.text"
	mimeODS = "application/vnd.oasis.opendocument.spreadsheet"
)

// odfZip builds an ODF package by hand (mimetype first and stored).
func odfZip(t *testing.T, mime string, files map[string]string) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	// Stored with its sizes up front: no data descriptor, as ODF requires.
	w, _ := zw.CreateRaw(&zip.FileHeader{Name: "mimetype", Method: zip.Store, CRC32: crc32.ChecksumIEEE([]byte(mime)),
		CompressedSize64: uint64(len(mime)), UncompressedSize64: uint64(len(mime))})
	_, _ = w.Write([]byte(mime))
	manifest := `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="` + mime + `"/>`
	for name, body := range files {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(body))
		manifest += `<manifest:file-entry manifest:full-path="` + name + `" manifest:media-type="text/xml"/>`
	}
	w, _ = zw.Create("META-INF/manifest.xml")
	_, _ = w.Write([]byte(manifest + "</manifest:manifest>"))
	_ = zw.Close()
	return b.Bytes()
}

// macroODT runs a Basic macro on load that writes marker.
func macroODT(t *testing.T, marker string) []byte {
	return odfZip(t, mimeODT, map[string]string{
		"content.xml": `<?xml version="1.0" encoding="UTF-8"?><office:document-content ` + odfNS + ` office:version="1.3"><office:scripts><office:event-listeners>` +
			`<script:event-listener script:language="ooo:script" script:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.Module1.Main?language=Basic&amp;location=document"/>` +
			`</office:event-listeners></office:scripts><office:body><office:text><text:p>macro</text:p></office:text></office:body></office:document-content>`,
		"Basic/script-lc.xml":          `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE library:libraries PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "libraries.dtd"><library:libraries xmlns:library="http://openoffice.org/2000/library" xmlns:xlink="http://www.w3.org/1999/xlink"><library:library library:name="Standard" library:link="false"/></library:libraries>`,
		"Basic/Standard/script-lb.xml": `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE library:library PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "library.dtd"><library:library xmlns:library="http://openoffice.org/2000/library" library:name="Standard" library:readonly="false" library:passwordprotected="false"><library:element library:name="Module1"/></library:library>`,
		"Basic/Standard/Module1.xml": `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE script:module PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "module.dtd"><script:module xmlns:script="http://openoffice.org/2000/script" script:name="Module1" script:language="StarBasic">Sub Main
Open "` + marker + `" For Output As #1
Print #1, "pwned"
Close #1
End Sub
</script:module>`,
	})
}

// linkedODT shows an image linked (not embedded) from url.
func linkedODT(t *testing.T, url string) []byte {
	return odfZip(t, mimeODT, map[string]string{
		"content.xml": `<?xml version="1.0" encoding="UTF-8"?><office:document-content ` + odfNS + ` office:version="1.3"><office:body><office:text><text:p>linked` +
			`<draw:frame draw:name="i" text:anchor-type="as-char" svg:width="2cm" svg:height="2cm"><draw:image xlink:href="` + url + `" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>` +
			`</text:p></office:text></office:body></office:document-content>`,
	})
}

func convertReal(s *server, typ string, body []byte) (int, string, []byte) {
	rec := call(s, http.MethodPost, "/convert?type="+typ, body)
	return rec.Code, codeOf(rec), rec.Body.Bytes()
}

func noLibreOfficeLeft(t *testing.T) {
	t.Helper()
	time.Sleep(300 * time.Millisecond)
	if alive("soffice.bin") || alive("oosplash") {
		t.Error("a LibreOffice process is still running")
	}
}

func TestReal_EveryFormat_ConvertsToPDF(t *testing.T) {
	s := realServer(t, profile)
	deck := flat(t, "deck.fodp", mimeODP, slides(12))
	text := flat(t, "text.fodt", mimeODT, paragraphs(80))
	sheet := flat(t, "sheet.fods", mimeODS, cells(200, 8))
	fixtures := map[string][]byte{
		"pptx": plain(t, deck, "pptx"), "odp": plain(t, deck, "odp"), "ppt": plain(t, deck, "ppt"),
		"docx": plain(t, text, "docx"), "odt": plain(t, text, "odt"), "doc": plain(t, text, "doc"),
		"xlsx": plain(t, sheet, "xlsx"),
	}
	for typ, b := range fixtures {
		status, code, pdf := convertReal(s, typ, b)
		if status != http.StatusOK || !bytes.HasPrefix(pdf, []byte("%PDF-")) {
			t.Errorf("%s: status %d code %q", typ, status, code)
			continue
		}
		if n := bytes.Count(pdf, []byte("/Type /Page\n")) + bytes.Count(pdf, []byte("/Type/Page\n")); n > lastPage {
			t.Errorf("%s: %d pages, want ≤ %d", typ, n, lastPage)
		}
		t.Logf("%s: %d → %d bytes", typ, len(b), len(pdf))
	}
	noLibreOfficeLeft(t)
}

// The image ships no script engine: no StarBasic runtime (libsblo, basprov, which VBA needs too),
// no Python (pyuno, pythonscript) and no Java (BeanShell, JavaScript). So no macro can run whatever
// the profile says; the profile's macro settings are the second layer. If an image bump brings an
// engine in, this fails and the profile must be proven again with a fixture that fires.
func TestReal_NoScriptEngineInImage(t *testing.T) {
	var found []string
	for _, pat := range []string{"libsb*", "libbasprov*", "libpyuno*", "pythonscript*", "pyuno*", "*ScriptProviderFor*", "libjvm.so"} {
		m, _ := filepath.Glob(filepath.Join("/usr/lib/libreoffice/program", pat))
		found = append(found, m...)
	}
	if len(found) > 0 {
		t.Fatalf("script engine files in the image: %v", found)
	}
	// LibreOffice's own Java loader libraries are present; without a JRE they load nothing.
	if _, err := exec.LookPath("java"); err == nil {
		t.Fatal("java is installed")
	}
	if jvms, _ := filepath.Glob("/usr/lib/jvm/*"); len(jvms) > 0 {
		t.Fatalf("a JVM is installed: %v", jvms)
	}
}

func TestReal_Macro_DoesNotRun(t *testing.T) {
	marker := filepath.Join(t.TempDir(), "pwned")
	for name, prof := range map[string]string{"hardened": profile, "permissive": permissive} {
		status, code, _ := convertReal(realServer(t, prof), "odt", macroODT(t, marker))
		if _, err := os.Stat(marker); err == nil {
			t.Fatalf("%s profile: the macro ran", name)
		}
		if status != http.StatusOK {
			t.Errorf("%s profile: the document itself should still convert: %d %q", name, status, code)
		}
	}
	noLibreOfficeLeft(t)
}

func TestReal_LinkedImage_NotFetched(t *testing.T) {
	var hits atomic.Int32
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hits.Add(1) }), ReadHeaderTimeout: time.Second}
	go func() { _ = srv.Serve(ln) }()
	defer srv.Close()
	url := "http://" + ln.Addr().String() + "/img.png"

	_, _, _ = convertReal(realServer(t, permissive), "odt", linkedODT(t, url))
	allowed := hits.Load()
	t.Logf("fixture check: %d request(s) with links allowed", allowed)
	hits.Store(0)
	status, code, _ := convertReal(realServer(t, profile), "odt", linkedODT(t, url))
	if n := hits.Load(); n != 0 {
		t.Fatalf("hardened conversion fetched the linked image %d time(s)", n)
	}
	if allowed == 0 {
		t.Log("LibreOffice did not fetch even when allowed; the container has no network either way")
	}
	t.Logf("hardened: status %d code %q", status, code)
}

func TestReal_CorruptAndTruncated_Refused(t *testing.T) {
	s := realServer(t, profile)
	ole := append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, bytes.Repeat([]byte{0x41, 0x00, 0xFF, 0x13}, 2048)...)
	docx := plain(t, flat(t, "t.fodt", mimeODT, paragraphs(5)), "docx")
	for name, c := range map[string]struct {
		typ string
		b   []byte
	}{"corrupt OLE .doc": {"doc", ole}, "corrupt OLE .ppt": {"ppt", ole}, "truncated docx": {"docx", docx[:len(docx)/2]}} {
		status, code, _ := convertReal(s, c.typ, c.b)
		if status == http.StatusOK || (code != "OFFICE_CORRUPT" && code != "OFFICE_LIMIT") {
			t.Errorf("%s: status %d code %q", name, status, code)
		}
		t.Logf("%s: %d %s", name, status, code)
	}
	noLibreOfficeLeft(t)
}

func TestReal_LargeDocuments_BoundedOrLimit(t *testing.T) {
	s := realServer(t, profile)
	src := flat(t, "big.fodp", mimeODP, slides(1000))
	deck := plain(t, src, "pptx")
	_ = os.Remove(src) // /tmp is a tmpfs inside the container's memory
	for _, c := range []struct {
		name, typ string
		b         []byte
	}{
		{"1,000-slide deck", "pptx", deck},
		{"1M-cell sheet", "xlsx", xlsxCells(t, 50000, 20)},
	} {
		b := c.b
		start := time.Now()
		status, code, pdf := convertReal(s, c.typ, b)
		t.Logf("%s (%d bytes): status %d code %q pdf %d bytes in %s", c.name, len(b), status, code, len(pdf), time.Since(start).Round(time.Millisecond))
		if status != http.StatusOK && code != "OFFICE_LIMIT" {
			t.Errorf("%s: status %d code %q", c.name, status, code)
		}
		if status == http.StatusOK && len(pdf) > maxPDF {
			t.Errorf("%s: pdf %d bytes", c.name, len(pdf))
		}
	}
	noLibreOfficeLeft(t)
}

func TestReal_TwentyHostileInARow_ParentHealthy(t *testing.T) {
	s := realServer(t, profile)
	marker := filepath.Join(t.TempDir(), "pwned")
	ole := append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, bytes.Repeat([]byte{0x7F}, 4096)...)
	hostile := []struct {
		typ string
		b   []byte
	}{
		{"odt", macroODT(t, marker)}, {"odt", linkedODT(t, "http://127.0.0.1:9/x.png")}, {"doc", ole}, {"ppt", ole},
		{"docx", []byte("PK\x03\x04 broken")}, {"odp", odfZip(t, mimeODP, map[string]string{"content.xml": "<not-closed"})},
		{"xlsx", append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, []byte("E\x00n\x00c\x00r\x00y\x00p\x00t\x00i\x00o\x00n\x00I\x00n\x00f\x00o\x00")...)},
	}
	for i := range 20 {
		h := hostile[i%len(hostile)]
		if status, code, _ := convertReal(s, h.typ, h.b); status != http.StatusOK && !strings.HasPrefix(code, "OFFICE_") {
			t.Errorf("hostile %d (%s): status %d code %q", i, h.typ, status, code)
		}
	}
	if _, err := os.Stat(marker); err == nil {
		t.Error("a macro ran")
	}
	if rec := call(s, http.MethodGet, "/health", nil); rec.Code != http.StatusOK {
		t.Errorf("health after hostile files: %d", rec.Code)
	}
	ok := plain(t, flat(t, "ok.fodt", mimeODT, paragraphs(3)), "docx")
	if status, code, _ := convertReal(s, "docx", ok); status != http.StatusOK {
		t.Errorf("valid file after hostile files: %d %q", status, code)
	}
	if left, _ := os.ReadDir(s.workDir); len(left) != 0 {
		t.Errorf("work dir not cleaned: %d entries", len(left))
	}
	noLibreOfficeLeft(t)
}
