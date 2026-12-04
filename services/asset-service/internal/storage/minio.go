// Package storage wraps MinIO/S3 for asset bundles (spec v2 §7): browsers
// upload straight to the private staging bucket through presigned multipart
// URLs, the worker reads staging objects and writes sealed originals.
package storage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// ErrNotFound is returned when an object does not exist.
var ErrNotFound = errors.New("storage: object not found")

// ErrInvalidParts means the client's part list does not match what was
// uploaded (missing/unknown part, wrong ETag, part too small, no upload).
var ErrInvalidParts = errors.New("storage: invalid multipart parts")

// Object is a random-access view of a stored object (zip needs ReaderAt).
type Object interface {
	io.ReadSeekCloser
	io.ReaderAt
}

// Config for the MinIO adapter.
type Config struct {
	Endpoint       string // internal, e.g. minio:9000
	PublicEndpoint string // host browsers reach, e.g. localhost:9000 (signatures bind the host)
	AccessKey      string
	SecretKey      string
	UseSSL         bool
	Region         string
}

// Part is one completed multipart part reported by the client.
type Part struct {
	Number int
	ETag   string
}

// MinIO implements the storage operations asset-service needs.
type MinIO struct {
	core   *minio.Core // internal endpoint: every real request
	signer *minio.Client
}

// New builds the adapter. The signer client never sends requests: it only
// computes presigned URLs for the public host (region is fixed so no
// bucket-location lookup happens).
func New(cfg Config) (*MinIO, error) {
	if cfg.Region == "" {
		cfg.Region = "us-east-1"
	}
	opts := func() *minio.Options {
		return &minio.Options{
			Creds:  credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
			Secure: cfg.UseSSL,
			Region: cfg.Region,
		}
	}
	core, err := minio.NewCore(cfg.Endpoint, opts())
	if err != nil {
		return nil, fmt.Errorf("storage.New: %w", err)
	}
	// "https://host" signs https URLs while the internal hop stays plain (TLS ends at the proxy).
	public, signOpts := cfg.PublicEndpoint, opts()
	if host, ok := strings.CutPrefix(public, "https://"); ok {
		public, signOpts.Secure = host, true
	}
	if public == "" {
		public = cfg.Endpoint
	}
	signer, err := minio.New(public, signOpts)
	if err != nil {
		return nil, fmt.Errorf("storage.New: signer: %w", err)
	}
	return &MinIO{core: core, signer: signer}, nil
}

// StartMultipart opens a multipart upload and returns its upload id.
func (m *MinIO) StartMultipart(ctx context.Context, bucket, key string) (string, error) {
	id, err := m.core.NewMultipartUpload(ctx, bucket, key, minio.PutObjectOptions{ContentType: "application/zip"})
	if err != nil {
		return "", fmt.Errorf("storage.StartMultipart: %w", err)
	}
	return id, nil
}

// PresignParts returns one presigned PUT URL per part (1-based numbers).
func (m *MinIO) PresignParts(ctx context.Context, bucket, key, uploadID string, parts int, ttl time.Duration) ([]string, error) {
	urls := make([]string, parts)
	for i := 0; i < parts; i++ {
		q := url.Values{}
		q.Set("partNumber", strconv.Itoa(i+1))
		q.Set("uploadId", uploadID)
		u, err := m.signer.Presign(ctx, "PUT", bucket, key, ttl, q)
		if err != nil {
			return nil, fmt.Errorf("storage.PresignParts: %w", err)
		}
		urls[i] = u.String()
	}
	return urls, nil
}

// PresignPut returns a single-PUT URL on the public host (small objects such
// as preview images; bundles use multipart).
func (m *MinIO) PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) {
	u, err := m.signer.PresignedPutObject(ctx, bucket, key, ttl)
	if err != nil {
		return "", fmt.Errorf("storage.PresignPut: %w", err)
	}
	return u.String(), nil
}

// CompleteMultipart stitches the uploaded parts into the final object.
func (m *MinIO) CompleteMultipart(ctx context.Context, bucket, key, uploadID string, parts []Part) error {
	cp := make([]minio.CompletePart, len(parts))
	for i, p := range parts {
		cp[i] = minio.CompletePart{PartNumber: p.Number, ETag: p.ETag}
	}
	if _, err := m.core.CompleteMultipartUpload(ctx, bucket, key, uploadID, cp, minio.PutObjectOptions{}); err != nil {
		switch minio.ToErrorResponse(err).Code {
		case "InvalidPart", "InvalidPartOrder", "EntityTooSmall", "NoSuchUpload":
			return fmt.Errorf("storage.CompleteMultipart: %w: %v", ErrInvalidParts, err)
		}
		return fmt.Errorf("storage.CompleteMultipart: %w", err)
	}
	return nil
}

// AbortMultipart discards an unfinished upload (idempotent).
func (m *MinIO) AbortMultipart(ctx context.Context, bucket, key, uploadID string) error {
	err := m.core.AbortMultipartUpload(ctx, bucket, key, uploadID)
	if err != nil && minio.ToErrorResponse(err).Code != "NoSuchUpload" {
		return fmt.Errorf("storage.AbortMultipart: %w", err)
	}
	return nil
}

// Size returns the object size, or ErrNotFound.
func (m *MinIO) Size(ctx context.Context, bucket, key string) (int64, error) {
	info, err := m.core.StatObject(ctx, bucket, key, minio.StatObjectOptions{})
	if err != nil {
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			return 0, ErrNotFound
		}
		return 0, fmt.Errorf("storage.Size: %w", err)
	}
	return info.Size, nil
}

// Open returns a random-access reader over the object (zip needs ReaderAt).
func (m *MinIO) Open(ctx context.Context, bucket, key string) (Object, error) {
	obj, err := m.core.Client.GetObject(ctx, bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, fmt.Errorf("storage.Open: %w", err)
	}
	return obj, nil
}

// Put streams r into bucket/key (size -1 = unknown, uses multipart).
func (m *MinIO) Put(ctx context.Context, bucket, key string, r io.Reader) error {
	_, err := m.core.Client.PutObject(ctx, bucket, key, r, -1, minio.PutObjectOptions{
		ContentType: "application/octet-stream",
		PartSize:    16 << 20,
	})
	if err != nil {
		return fmt.Errorf("storage.Put: %w", err)
	}
	return nil
}

// PresignGetInternal returns a time-limited GET URL on the internal endpoint
// (for service consumers such as ai-service, never for browsers).
func (m *MinIO) PresignGetInternal(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) {
	u, err := m.core.Client.PresignedGetObject(ctx, bucket, key, ttl, nil)
	if err != nil {
		return "", fmt.Errorf("storage.PresignGetInternal: %w", err)
	}
	return u.String(), nil
}

// DeletePrefix removes every object whose key starts with prefix (idempotent).
func (m *MinIO) DeletePrefix(ctx context.Context, bucket, prefix string) error {
	objs := m.core.Client.ListObjects(ctx, bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true})
	for e := range m.core.Client.RemoveObjects(ctx, bucket, objs, minio.RemoveObjectsOptions{}) {
		if e.Err != nil {
			return fmt.Errorf("storage.DeletePrefix: %w", e.Err)
		}
	}
	return nil
}

// Delete removes an object (idempotent).
func (m *MinIO) Delete(ctx context.Context, bucket, key string) error {
	if err := m.core.Client.RemoveObject(ctx, bucket, key, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("storage.Delete: %w", err)
	}
	return nil
}
