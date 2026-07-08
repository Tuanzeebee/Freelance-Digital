package usecase

import (
	"archive/zip"
	"bytes"
	"errors"
	"testing"
	"time"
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

func TestInspectZip_MemberTooBig_Fails(t *testing.T) {
	big := bytes.Repeat([]byte("A"), int(testLimits.MaxMemberBytes)+1)
	data := makeZip(t, [][2]string{{"big.bin", string(big)}}, time.Time{})
	if _, err := InspectZip(data, testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}

func TestInspectZip_PathTraversal_Fails(t *testing.T) {
	data := makeZip(t, [][2]string{{"../../etc/passwd", "root"}}, time.Time{})
	if _, err := InspectZip(data, testLimits); !errors.Is(err, ErrInvalidZip) {
		t.Fatalf("expected ErrInvalidZip; got %v", err)
	}
}
