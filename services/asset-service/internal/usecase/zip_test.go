package usecase

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

var testLimits = ZipLimits{
	MaxDeclaredBytes: 1 << 20, // 1MB
	MaxMemberBytes:   64 << 10,
	MaxFiles:         10,
}

// makeZip builds an in-memory zip with the given name→content entries, added
// in the order provided, with a fixed per-call timestamp offset so different
// calls produce different zip metadata.
func makeZip(t *testing.T, entries [][2]string, modified time.Time) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, e := range entries {
		w, err := zw.CreateHeader(&zip.FileHeader{Name: e[0], Modified: modified})
		if err != nil {
			t.Fatalf("create %s: %v", e[0], err)
		}
		if _, err := w.Write([]byte(e[1])); err != nil {
			t.Fatalf("write %s: %v", e[0], err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	return buf.Bytes()
}

func TestInspectZip_SameContentDifferentMetadata_SameHash(t *testing.T) {
	a := makeZip(t, [][2]string{{"src/main.go", "package main"}, {"README.md", "hello"}},
		time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC))
	b := makeZip(t, [][2]string{{"README.md", "hello"}, {"src/main.go", "package main"}},
		time.Date(2026, 6, 30, 12, 0, 0, 0, time.UTC))

	ia, err := InspectZip(a, testLimits)
	if err != nil {
		t.Fatalf("inspect a: %v", err)
	}
	ib, err := InspectZip(b, testLimits)
	if err != nil {
		t.Fatalf("inspect b: %v", err)
	}
	if ia.ContentHash != ib.ContentHash {
		t.Fatalf("canonical hash must ignore entry order + timestamps; got %s vs %s", ia.ContentHash, ib.ContentHash)
	}
	if ia.FileCount != 2 {
		t.Fatalf("expected 2 files; got %d", ia.FileCount)
	}
}

func TestInspectZip_DifferentContent_DifferentHash(t *testing.T) {
	a := makeZip(t, [][2]string{{"main.go", "package main"}}, time.Time{})
	b := makeZip(t, [][2]string{{"main.go", "package main // edited"}}, time.Time{})

	ia, _ := InspectZip(a, testLimits)
	ib, _ := InspectZip(b, testLimits)
	if ia.ContentHash == ib.ContentHash {
		t.Fatal("different content must produce different hashes")
	}
}

func TestInspectZip_NotAZip_Fails(t *testing.T) {
	if _, err := InspectZip([]byte("just some text, definitely not a zip"), testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

func TestInspectZip_EmptyArchive_Fails(t *testing.T) {
	data := makeZip(t, [][2]string{{"dir/", ""}}, time.Time{})
	if _, err := InspectZip(data, testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip for archive without file entries; got %v", err)
	}
}

func TestInspectZip_TooManyFiles_Fails(t *testing.T) {
	var entries [][2]string
	for i := 0; i < testLimits.MaxFiles+1; i++ {
		entries = append(entries, [2]string{string(rune('a'+i)) + ".txt", "x"})
	}
	if _, err := InspectZip(makeZip(t, entries, time.Time{}), testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

// A central directory with far more records than any limit (empty names, so the zip stays small)
// must be refused before zip.NewReader allocates a File per record.
func TestInspectZip_MillionRecordDirectory_RefusedWithoutAllocating(t *testing.T) {
	const records = 200_000
	data := makeZip(t, [][2]string{{"a.txt", "x"}}, time.Time{})
	// Replace the real directory with `records` empty-name headers and point the end record at them.
	end := bytes.LastIndex(data, []byte("PK\x05\x06"))
	hdr := make([]byte, 46)
	copy(hdr, "PK\x01\x02")
	dir := bytes.Repeat(hdr, records)
	out := append(append([]byte{}, data[:end]...), dir...)
	eocd := make([]byte, 22)
	copy(eocd, "PK\x05\x06")
	putLE := func(b []byte, v uint64, n int) {
		for i := 0; i < n; i++ {
			b[i] = byte(v >> (8 * i))
		}
	}
	putLE(eocd[10:], records%65536, 2)
	putLE(eocd[8:], records%65536, 2)
	putLE(eocd[12:], uint64(len(dir)), 4)
	putLE(eocd[16:], uint64(end), 4)
	out = append(out, eocd...)
	var err error
	allocs := testing.AllocsPerRun(1, func() { _, err = InspectZip(out, testLimits) })
	if !errors.Is(err, ErrInvalidZip) || !strings.Contains(err.Error(), "entries") {
		t.Fatalf("want an entry-count refusal, got %v", err)
	}
	if allocs > 100 {
		t.Fatalf("%v allocations: the count must be checked before zip.NewReader", allocs)
	}
}

func TestInspectZip_MemberTooBig_Fails(t *testing.T) {
	big := bytes.Repeat([]byte("A"), int(testLimits.MaxMemberBytes)+1)
	data := makeZip(t, [][2]string{{"big.bin", string(big)}}, time.Time{})
	if _, err := InspectZip(data, testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

// A forged zip64 header claiming ≥ 2^63 bytes must not wrap negative and slip
// past the per-member limit (gosec G115).
func TestInspectZip_HugeDeclaredSize_Fails(t *testing.T) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.CreateRaw(&zip.FileHeader{
		Name: "bomb.bin", Method: zip.Store, CRC32: 0,
		CompressedSize64: 1, UncompressedSize64: 1 << 63,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write([]byte("A")); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := InspectZip(buf.Bytes(), testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

func TestInspectZip_PathTraversal_Fails(t *testing.T) {
	data := makeZip(t, [][2]string{{"../../etc/passwd", "root"}}, time.Time{})
	if _, err := InspectZip(data, testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

func TestInspectZip_Preview_TreeReadmeLanguagesNoSource(t *testing.T) {
	data := makeZip(t, [][2]string{
		{"src/main.go", "package main // SECRET_SOURCE"},
		{"docs/README.md", "deep readme"},
		{"README.md", "# Top readme"},
		{"Makefile", "all:"},
	}, time.Time{})
	info, err := InspectZip(data, testLimits)
	if err != nil {
		t.Fatal(err)
	}
	p := info.Preview
	if len(p.Tree) != 4 || p.Readme == nil || p.Readme.Path != "README.md" || p.Readme.Text != "# Top readme" {
		t.Fatalf("unexpected preview: %+v", p)
	}
	if p.Languages["go"] != 1 || p.Languages["md"] != 2 || p.Languages["(none)"] != 1 {
		t.Fatalf("languages: %v", p.Languages)
	}
	raw, _ := json.Marshal(p)
	if strings.Contains(string(raw), "SECRET_SOURCE") {
		t.Fatal("preview must never contain source code")
	}
}

// A bidi override (U+202E) makes "src/a<RLO>gnp.go" render as "src/aog.png"
// in the buyer's preview; the tree and README path must show what is stored.
func TestInspectZip_BidiMemberName_Stripped(t *testing.T) {
	data := makeZip(t, [][2]string{{"src/a\u202egnp.go", "package a"}, {"x\u202e/README.md", "# hi"}}, time.Time{})
	info, err := InspectZip(data, testLimits)
	if err != nil {
		t.Fatal(err)
	}
	if got := info.Preview.Tree[0].Path; got != "src/agnp.go" {
		t.Fatalf("tree[0] = %q", got)
	}
	if r := info.Preview.Readme; r == nil || r.Path != "x/README.md" {
		t.Fatalf("readme = %+v", r)
	}
}

func TestReadmeText_TruncatesOnRuneBoundaryAndRejectsBinary(t *testing.T) {
	long := strings.Repeat("é", MaxReadmeBytes) // 2 bytes per rune
	text, ok := readmeText([]byte(long))
	if !ok || len(text) > MaxReadmeBytes || !utf8.ValidString(text) {
		t.Fatalf("bad truncation: ok=%v len=%d", ok, len(text))
	}
	if _, ok := readmeText([]byte{0x89, 'P', 'N', 'G', 0}); ok {
		t.Fatal("binary README must be rejected")
	}
}
