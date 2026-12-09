package usecase

import (
	"archive/zip"
	"bytes"
	"testing"
)

// Recorded from the code before the file manifest was added (PE-1 Part B, Task B1): the
// canonical content hash is on chain for every registered asset and must never move.
var contentHashGolden = []struct {
	name  string
	files [][2]string
	want  string
}{
	{"plain", [][2]string{{"README.md", "# Kit\n"}, {"src/app.ts", "export const x = 1\n"}, {"src/b/c.go", "package c\n"}}, "8acefd30dc858517a9db2c684c29de0540436636d1927c0f9b36e6c2372e5997"},
	{"backslash names", [][2]string{{`kit\README.md`, "# Kit"}, {`kit\src\main.py`, "print(1)"}, {"Kit/readme.md", "x"}}, "665c2fbbc5bfaad3ab0fde2e9ba798c87187c00f05d94c275a8160e4b9ce9feb"},
	{"empty file", [][2]string{{"a.txt", ""}, {"b.bin", "\x00\x01\x02"}}, "e59605d0c226b26aac831edb10d24c185760ca1c2ee79c6fcf2cd269c95f506f"},
}

func goldenZip(t *testing.T, files [][2]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for _, f := range files {
		fw, err := w.CreateHeader(&zip.FileHeader{Name: f[0], Method: zip.Deflate})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := fw.Write([]byte(f[1])); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestInspectZip_ContentHashUnchanged(t *testing.T) {
	for _, c := range contentHashGolden {
		info, err := InspectZip(goldenZip(t, c.files), testLimits)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if info.ContentHash != c.want {
			t.Errorf("%s: content hash %s, recorded %s", c.name, info.ContentHash, c.want)
		}
	}
}
