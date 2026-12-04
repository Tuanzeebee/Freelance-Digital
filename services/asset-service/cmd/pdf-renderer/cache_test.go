package main

import (
	"os"
	"path/filepath"
	"testing"
)

// The cache directory is the renderer's own, but a symlink planted in it must not make the
// manifest check read (and so vouch for) a file outside it.
func TestHashDir_SymlinkOutsideCache_Refused(t *testing.T) {
	dir, outside := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "module.bin"), []byte("compiled"), 0o600); err != nil {
		t.Fatal(err)
	}
	secret := filepath.Join(outside, "secret")
	if err := os.WriteFile(secret, []byte("host file"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(secret, filepath.Join(dir, "link.bin")); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	if sums, err := hashDir(dir); err == nil {
		t.Fatalf("followed a link out of the cache: %v", sums)
	}
}

func TestHashDir_RegularFiles_Hashed(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"a.bin", "sub/b.bin", manifestName} {
		if err := os.WriteFile(filepath.Join(dir, p), []byte(p), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	sums, err := hashDir(dir)
	if err != nil || len(sums) != 2 || sums["a.bin"] == "" || sums[filepath.Join("sub", "b.bin")] == "" {
		t.Fatalf("%v %v", sums, err)
	}
}
