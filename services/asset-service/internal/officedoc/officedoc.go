// Package officedoc confirms an Office file's type from its bytes before anything parses it
// (PE-2, ADR-065). asset-worker uses it to pick and refuse files; office-renderer runs it again
// before LibreOffice sees the bytes. It reads zip directories and OLE2 headers only; it never
// decompresses a document body.
package officedoc

import (
	"archive/zip"
	"bytes"
	"errors"
	"io"
	"strings"
	"unicode/utf16"
)

// Closed set of failure codes (asset previewFailureCodes).
var (
	ErrCorrupt   = errors.New("OFFICE_CORRUPT")
	ErrEncrypted = errors.New("OFFICE_ENCRYPTED")
	ErrLimit     = errors.New("OFFICE_LIMIT")
)

const (
	MaxBytes    = 20 << 20  // source file (R-3)
	maxUnzipped = 200 << 20 // declared total inside a zip container, like bundles
	maxRatio    = 100
	maxEntries  = 10000
)

// Types is every accepted type (Q4), by lower-case extension without the dot.
var Types = []string{"pptx", "docx", "xlsx", "odp", "odt", "ppt", "doc"}

type kind struct{ filter, family, part, mime string }

// The LibreOffice import filter is forced per type, so a file can only reach the parser of the
// type it claims, never a fallback (text, HTML, another suite's format).
var kinds = map[string]kind{
	"pptx": {"Impress MS PowerPoint 2007 XML", "impress", "ppt/", ""},
	"docx": {"MS Word 2007 XML", "writer", "word/", ""},
	"xlsx": {"Calc MS Excel 2007 XML", "calc", "xl/", ""},
	"odp":  {"impress8", "impress", "", "application/vnd.oasis.opendocument.presentation"},
	"odt":  {"writer8", "writer", "", "application/vnd.oasis.opendocument.text"},
	"ppt":  {"MS PowerPoint 97", "impress", "", ""},
	"doc":  {"MS Word 97", "writer", "", ""},
}

// Filter is the LibreOffice import filter of typ, "" when typ is not accepted.
func Filter(typ string) string { return kinds[typ].filter }

// Family is the LibreOffice application of typ (impress, writer, calc), used for the PDF export filter.
func Family(typ string) string { return kinds[typ].family }

// Code maps an error of Check (or anything else) to its failure code.
func Code(err error) string {
	switch {
	case errors.Is(err, ErrEncrypted):
		return ErrEncrypted.Error()
	case errors.Is(err, ErrLimit):
		return ErrLimit.Error()
	}
	return ErrCorrupt.Error()
}

var ole2Magic = []byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}

func utf16le(s string) []byte {
	var b []byte
	for _, u := range utf16.Encode([]rune(s)) {
		b = append(b, byte(u), byte(u>>8))
	}
	return b
}

// Check confirms that b is a file of type typ. ErrEncrypted: password protected. ErrLimit: too
// large or a zip that declares too much. ErrCorrupt: anything else that is not typ.
func Check(typ string, b []byte) error {
	k, ok := kinds[typ]
	if !ok {
		return ErrCorrupt
	}
	if len(b) > MaxBytes {
		return ErrLimit
	}
	if bytes.HasPrefix(b, ole2Magic) {
		// Encrypted OOXML is an OLE2 container (EncryptionInfo); encrypted PowerPoint 97 has
		// EncryptedSummary. Directory names are UTF-16LE. A match in content is refused too.
		if bytes.Contains(b, utf16le("EncryptionInfo")) || bytes.Contains(b, utf16le("EncryptedSummary")) {
			return ErrEncrypted
		}
		if (typ == "ppt" || typ == "doc") && len(b) >= 512 {
			return nil
		}
		return ErrCorrupt
	}
	if typ == "ppt" || typ == "doc" {
		return ErrCorrupt
	}
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil || len(zr.File) == 0 {
		return ErrCorrupt
	}
	if len(zr.File) > maxEntries {
		return ErrLimit
	}
	var total uint64
	for _, f := range zr.File {
		total += f.UncompressedSize64
		if total > maxUnzipped {
			return ErrLimit
		}
	}
	if total/uint64(len(b)) > maxRatio {
		return ErrLimit
	}
	if k.mime != "" {
		return checkODF(zr, k.mime)
	}
	var types, part bool
	for _, f := range zr.File {
		types = types || f.Name == "[Content_Types].xml"
		part = part || strings.HasPrefix(f.Name, k.part)
	}
	if !types || !part {
		return ErrCorrupt
	}
	return nil
}

// checkODF: the first entry is a stored "mimetype" naming the type; an encrypted package lists
// encryption-data in its manifest.
func checkODF(zr *zip.Reader, mime string) error {
	first := zr.File[0]
	if first.Name != "mimetype" || first.Method != zip.Store || first.UncompressedSize64 != uint64(len(mime)) {
		return ErrCorrupt
	}
	got, err := readCapped(first, len(mime))
	if err != nil || string(got) != mime {
		return ErrCorrupt
	}
	for _, f := range zr.File {
		if f.Name != "META-INF/manifest.xml" {
			continue
		}
		m, err := readCapped(f, 1<<20)
		if err != nil {
			return ErrCorrupt
		}
		if bytes.Contains(m, []byte("encryption-data")) {
			return ErrEncrypted
		}
	}
	return nil
}

func readCapped(f *zip.File, limit int) ([]byte, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, int64(limit)+1))
	if err != nil {
		return nil, err
	}
	if len(b) > limit {
		return nil, ErrLimit
	}
	return b, nil
}
