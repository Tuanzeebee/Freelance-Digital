package usecase

import (
	"crypto/sha256"
	"testing"
)

// Every entry the canonical hash covers is listed once, with its raw name, size and SHA-256:
// the evidence job derives the file root and the catalogue file check from this list.
func TestInspectZip_FilesMatchEntries(t *testing.T) {
	files := [][2]string{{"src/b.go", "package b\n"}, {`kit\README.md`, "# Kit"}, {"a.txt", ""}}
	info, err := InspectZip(goldenZip(t, files), testLimits)
	if err != nil {
		t.Fatal(err)
	}
	if len(info.Files) != 3 {
		t.Fatalf("%d files", len(info.Files))
	}
	want := map[string]string{"a.txt": "", `kit\README.md`: "# Kit", "src/b.go": "package b\n"}
	prev := ""
	for _, f := range info.Files {
		content, ok := want[f.Path]
		if !ok {
			t.Fatalf("unexpected path %q (names must stay raw)", f.Path)
		}
		if f.Size != int64(len(content)) || f.SHA256 != sha256.Sum256([]byte(content)) {
			t.Errorf("%s: size %d / hash differ", f.Path, f.Size)
		}
		if f.Path < prev {
			t.Errorf("files not in canonical order: %q after %q", f.Path, prev)
		}
		prev = f.Path
	}
}
