package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"log"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

const manifestName = "manifest.sha256"

// warmPDF is a one-page document rendered once to fill the compilation cache.
const warmPDF = "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n" +
	"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n" +
	"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\n" +
	"trailer\n<< /Root 1 0 R >>\n%%EOF"

// prepare builds the compilation cache from scratch and records the hash of every file in it.
// Until it is done, /health and /render answer 503.
func (s *server) prepare() error {
	s.mu.Lock()
	s.ready = false
	s.mu.Unlock()
	if err := os.RemoveAll(s.cacheDir); err != nil {
		return fmt.Errorf("prepare: %w", err)
	}
	if err := os.MkdirAll(s.cacheDir, 0o700); err != nil {
		return fmt.Errorf("prepare: %w", err)
	}
	if _, code, _ := s.runChild(context.Background(), 2*time.Minute, []byte(warmPDF), 1, 200); code != exitOK {
		return fmt.Errorf("prepare: warm-up render exited %d", code)
	}
	sums, err := hashDir(s.cacheDir)
	if err != nil {
		return fmt.Errorf("prepare: %w", err)
	}
	var lines []string
	for _, p := range slices.Sorted(maps.Keys(sums)) {
		lines = append(lines, sums[p]+"  "+p)
	}
	if err := os.WriteFile(filepath.Join(s.cacheDir, manifestName), []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		return fmt.Errorf("prepare: %w", err)
	}
	s.mu.Lock()
	s.sums, s.ready = sums, true
	s.mu.Unlock()
	return nil
}

// verify checks the cache against the hashes taken by prepare; a changed, added or removed
// file makes the server unready until rebuild is done.
func (s *server) verify() error {
	sums, err := hashDir(s.cacheDir)
	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil || !maps.Equal(sums, s.sums) {
		s.ready = false
		if err == nil {
			err = fmt.Errorf("compilation cache changed")
		}
		return err
	}
	return nil
}

func (s *server) rebuild() {
	if err := s.prepare(); err != nil {
		log.Printf("pdf-renderer: rebuild: %v", err)
	}
}

// hashDir hashes every file of the cache through an os.Root, so a symlink planted in the cache
// cannot make the manifest check read, and vouch for, a file outside it.
func hashDir(dir string) (map[string]string, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	fsys := root.FS()
	sums := map[string]string{}
	err = fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || d.Name() == manifestName {
			return err
		}
		b, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		h := sha256.Sum256(b)
		sums[filepath.FromSlash(p)] = hex.EncodeToString(h[:])
		return nil
	})
	return sums, err
}
