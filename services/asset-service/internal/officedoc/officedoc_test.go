package officedoc

import (
	"archive/zip"
	"bytes"
	"errors"
	"testing"
	"unicode/utf16"
)

func zipOf(t *testing.T, files ...[2]string) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	for _, f := range files {
		method := zip.Deflate
		if f[0] == "mimetype" {
			method = zip.Store
		}
		w, err := zw.CreateHeader(&zip.FileHeader{Name: f[0], Method: method})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(f[1])); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func ole2(names ...string) []byte {
	b := append([]byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}, make([]byte, 1024)...)
	for _, n := range names {
		for _, u := range utf16.Encode([]rune(n)) {
			b = append(b, byte(u), byte(u>>8))
		}
	}
	return b
}

const ct = "[Content_Types].xml"

func TestCheck_ValidFormats_Accepted(t *testing.T) {
	cases := map[string][]byte{
		"pptx": zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"ppt/presentation.xml", "<p/>"}),
		"docx": zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"word/document.xml", "<w/>"}),
		"xlsx": zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"xl/workbook.xml", "<x/>"}),
		"odp":  zipOf(t, [2]string{"mimetype", "application/vnd.oasis.opendocument.presentation"}, [2]string{"content.xml", "<c/>"}),
		"odt":  zipOf(t, [2]string{"mimetype", "application/vnd.oasis.opendocument.text"}, [2]string{"content.xml", "<c/>"}),
		"ppt":  ole2("PowerPoint Document"),
		"doc":  ole2("WordDocument"),
	}
	for typ, b := range cases {
		if err := Check(typ, b); err != nil {
			t.Errorf("%s: %v", typ, err)
		}
	}
}

func TestCheck_SpoofedOrWrongType_Corrupt(t *testing.T) {
	docx := zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"word/document.xml", "<w/>"})
	odt := zipOf(t, [2]string{"mimetype", "application/vnd.oasis.opendocument.text"}, [2]string{"content.xml", "<c/>"})
	cases := []struct {
		typ string
		b   []byte
	}{
		{"pptx", docx},                          // docx renamed .pptx
		{"xlsx", []byte("%PDF-1.7 not office")}, // pdf renamed
		{"odp", odt},                            // odt renamed .odp
		{"odt", zipOf(t, [2]string{"content.xml", "<c/>"}, [2]string{"mimetype", "application/vnd.oasis.opendocument.text"})}, // mimetype not first
		{"doc", []byte("<html>not ole2</html>")},
		{"ppt", ole2("PowerPoint Document")[:100]}, // truncated
		{"docx", ole2("WordDocument")},             // legacy renamed .docx
		{"rtf", []byte("{\\rtf1}")},                // not an office type at all
		{"docx", []byte("PK\x03\x04garbage")},      // broken zip
	}
	for i, c := range cases {
		if err := Check(c.typ, c.b); !errors.Is(err, ErrCorrupt) {
			t.Errorf("case %d (%s): got %v, want ErrCorrupt", i, c.typ, err)
		}
	}
}

func TestCheck_Encrypted_Refused(t *testing.T) {
	// An encrypted OOXML file is an OLE2 container with EncryptionInfo/EncryptedPackage.
	for _, typ := range []string{"docx", "pptx", "xlsx", "doc"} {
		if err := Check(typ, ole2("EncryptionInfo", "EncryptedPackage")); !errors.Is(err, ErrEncrypted) {
			t.Errorf("%s: got %v, want ErrEncrypted", typ, err)
		}
	}
	if err := Check("ppt", ole2("PowerPoint Document", "EncryptedSummary")); !errors.Is(err, ErrEncrypted) {
		t.Errorf("ppt EncryptedSummary: got %v", err)
	}
	odt := zipOf(t, [2]string{"mimetype", "application/vnd.oasis.opendocument.text"},
		[2]string{"META-INF/manifest.xml", `<manifest:manifest><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>`})
	if err := Check("odt", odt); !errors.Is(err, ErrEncrypted) {
		t.Errorf("odt: got %v, want ErrEncrypted", err)
	}
}

func TestCheck_ZipBombAndSize_Limit(t *testing.T) {
	bomb := zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"word/document.xml", string(make([]byte, 201<<20))})
	if err := Check("docx", bomb); !errors.Is(err, ErrLimit) {
		t.Errorf("201 MiB inside: got %v, want ErrLimit", err)
	}
	ratio := zipOf(t, [2]string{ct, "<Types/>"}, [2]string{"word/document.xml", string(make([]byte, 8<<20))})
	if err := Check("docx", ratio); !errors.Is(err, ErrLimit) {
		t.Errorf("ratio > 100: got %v, want ErrLimit", err)
	}
	if err := Check("doc", append(ole2("WordDocument"), make([]byte, MaxBytes)...)); !errors.Is(err, ErrLimit) {
		t.Errorf("over MaxBytes: got %v, want ErrLimit", err)
	}
}

func TestCode_MapsErrors(t *testing.T) {
	for err, want := range map[error]string{ErrCorrupt: "OFFICE_CORRUPT", ErrEncrypted: "OFFICE_ENCRYPTED", ErrLimit: "OFFICE_LIMIT", errors.New("x"): "OFFICE_CORRUPT"} {
		if got := Code(err); got != want {
			t.Errorf("Code(%v) = %q, want %q", err, got, want)
		}
	}
}

func TestFilterAndExport_EveryType(t *testing.T) {
	for _, typ := range Types {
		if Filter(typ) == "" || Family(typ) == "" {
			t.Errorf("%s has no filter or family", typ)
		}
	}
	if Family("pptx") != "impress" || Family("doc") != "writer" || Family("xlsx") != "calc" {
		t.Error("families")
	}
	if Filter("exe") != "" {
		t.Error("unknown type has a filter")
	}
}
