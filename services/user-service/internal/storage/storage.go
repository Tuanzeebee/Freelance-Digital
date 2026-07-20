// Package storage abstracts the object store holding user media (02 spec
// §6.3: MinIO/S3, DB keeps only the key). Phase 2 ships a local-disk
// implementation for dev; the S3/MinIO implementation lands with the KYC
// private bucket (Phase 6), swapping behind the same interface.
package storage

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Storage stores immutable media blobs by key.
type Storage interface {
	// Put writes data under key (overwriting a previous version).
	Put(ctx context.Context, key string, contentType string, data []byte) error
	// PublicURL returns the URL clients use to fetch a public object.
	PublicURL(key string) string
}

// Private is the KYC bucket surface (§6.4): objects are written and read by
// the service only — there is NO public URL, and originals are deleted after
// review. Blobs are encrypted by the caller before Put.
type Private interface {
	Put(ctx context.Context, key string, contentType string, data []byte) error
	Get(ctx context.Context, key string) ([]byte, error)
	Delete(ctx context.Context, key string) error
}

// Disk is a filesystem-backed Storage for local development. Objects are
// served by the service itself under baseURL (fiber Static route).
type Disk struct {
	dir     string
	baseURL string
}

// NewDisk builds a Disk store rooted at dir; baseURL is the public prefix
// (e.g. http://localhost:8081/media).
func NewDisk(dir, baseURL string) (*Disk, error) {
	// 0700/0600 throughout: the same implementation backs the private KYC
	// bucket, and only this service ever reads the files it serves.
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("storage.NewDisk: %w", err)
	}
	return &Disk{dir: dir, baseURL: strings.TrimRight(baseURL, "/")}, nil
}

// Put writes the blob under dir/key. Keys are service-generated (never user
// input), but traversal is still rejected on principle.
func (d *Disk) Put(_ context.Context, key, _ string, data []byte) error {
	clean := filepath.Clean("/" + key) // forces the path under root
	full := filepath.Join(d.dir, clean)
	if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
		return fmt.Errorf("storage.Disk.Put: %w", err)
	}
	if err := os.WriteFile(full, data, 0o600); err != nil {
		return fmt.Errorf("storage.Disk.Put: %w", err)
	}
	return nil
}

func (d *Disk) PublicURL(key string) string {
	return d.baseURL + "/" + strings.TrimLeft(key, "/")
}

// Get reads a blob back (private-bucket read path).
func (d *Disk) Get(_ context.Context, key string) ([]byte, error) {
	data, err := os.ReadFile(filepath.Join(d.dir, filepath.Clean("/"+key)))
	if err != nil {
		return nil, fmt.Errorf("storage.Disk.Get: %w", err)
	}
	return data, nil
}

// Delete removes a blob (KYC retention-0 after review). Missing files are
// fine — deletes must be idempotent.
func (d *Disk) Delete(_ context.Context, key string) error {
	err := os.Remove(filepath.Join(d.dir, filepath.Clean("/"+key)))
	if err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("storage.Disk.Delete: %w", err)
	}
	return nil
}
