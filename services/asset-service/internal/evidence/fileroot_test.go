package evidence

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"testing"
)

type fileRootCase struct {
	Name  string      `json:"name"`
	Files [][2]string `json:"files"`
	Root  string      `json:"root"`
}

func loadFileRootCases(t *testing.T) []fileRootCase {
	t.Helper()
	b, err := os.ReadFile("testdata/fileroot.json")
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		Cases []fileRootCase `json:"cases"`
	}
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatal(err)
	}
	return v.Cases
}

func entries(files [][2]string) []FileEntry {
	out := make([]FileEntry, 0, len(files))
	for _, f := range files {
		out = append(out, FileEntry{Path: f[0], Size: int64(len(f[1])), SHA256: sha256.Sum256([]byte(f[1]))})
	}
	return out
}

// The same vectors are checked by the web app and scripts/verify_asset.mjs.
func TestFileRoot_GoldenVector(t *testing.T) {
	for _, c := range loadFileRootCases(t) {
		root := FileRoot(entries(c.Files))
		if got := hex.EncodeToString(root[:]); got != c.Root {
			t.Errorf("%s: root %s, want %s", c.Name, got, c.Root)
		}
	}
}

// A bundle zipped on Windows keeps its raw names: "kit\a" and "kit/a" are different files.
func TestFileRoot_BackslashName_UsesRawName(t *testing.T) {
	a := FileRoot(entries([][2]string{{`kit\a.txt`, "x"}}))
	b := FileRoot(entries([][2]string{{"kit/a.txt", "x"}}))
	if a == b {
		t.Fatal("backslash and slash names gave the same root")
	}
}

func TestFileRoot_OrderIndependent(t *testing.T) {
	a := FileRoot(entries([][2]string{{"a", "1"}, {"b", "2"}, {"c", "3"}}))
	b := FileRoot(entries([][2]string{{"c", "3"}, {"a", "1"}, {"b", "2"}}))
	if a != b {
		t.Fatal("entry order changed the root")
	}
}

func TestFileRoot_SizeAndContentBound(t *testing.T) {
	base := FileRoot(entries([][2]string{{"a", "1"}}))
	changed := []FileEntry{{Path: "a", Size: 2, SHA256: sha256.Sum256([]byte("1"))}}
	if FileRoot(changed) == base {
		t.Fatal("size is not part of the leaf")
	}
	if FileRoot(entries([][2]string{{"a", "2"}})) == base {
		t.Fatal("content is not part of the leaf")
	}
}
