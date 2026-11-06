// Package storage wraps MinIO for job attachments: clients upload straight to
// the private staging bucket with a presigned PUT; job-service reads the
// staging object, scans it and writes it sealed to the attachments bucket.
package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// ErrNotFound is returned when an object does not exist.
var ErrNotFound = errors.New("storage: object not found")

// Config for the MinIO adapter.
type Config struct {
	Endpoint       string // internal, e.g. minio:9000
	PublicEndpoint string // host browsers reach (signatures bind the host)
	AccessKey      string
	SecretKey      string
	UseSSL         bool
}

// MinIO implements usecase.Blob.
type MinIO struct {
	client *minio.Client // internal endpoint: every real request
	signer *minio.Client // public endpoint: presigning only, never sends
}

// New builds the adapter. Region is fixed so no bucket-location lookup runs.
func New(cfg Config) (*MinIO, error) {
	opts := func() *minio.Options {
		return &minio.Options{Creds: credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
			Secure: cfg.UseSSL, Region: "us-east-1"}
	}
	client, err := minio.New(cfg.Endpoint, opts())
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
	return &MinIO{client: client, signer: signer}, nil
}

// PresignPut returns a URL the browser PUTs the file to.
func (m *MinIO) PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) {
	u, err := m.signer.PresignedPutObject(ctx, bucket, key, ttl)
	if err != nil {
		return "", fmt.Errorf("storage.PresignPut: %w", err)
	}
	return u.String(), nil
}

// PresignGet returns a GET URL on the internal endpoint, for services inside the stack
// (ai-service fetches the moderation copy of an image, ADR-035).
func (m *MinIO) PresignGet(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) {
	u, err := m.client.PresignedGetObject(ctx, bucket, key, ttl, nil)
	if err != nil {
		return "", fmt.Errorf("storage.PresignGet: %w", err)
	}
	return u.String(), nil
}

// Get reads a whole object, refusing anything larger than max bytes.
func (m *MinIO) Get(ctx context.Context, bucket, key string, max int64) ([]byte, error) {
	obj, err := m.client.GetObject(ctx, bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, fmt.Errorf("storage.Get: %w", err)
	}
	defer obj.Close()
	b, err := io.ReadAll(io.LimitReader(obj, max+1))
	if err != nil {
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("storage.Get: %w", err)
	}
	return b, nil
}

// Put writes an object.
func (m *MinIO) Put(ctx context.Context, bucket, key string, data []byte) error {
	if _, err := m.client.PutObject(ctx, bucket, key, bytes.NewReader(data), int64(len(data)),
		minio.PutObjectOptions{ContentType: "application/octet-stream"}); err != nil {
		return fmt.Errorf("storage.Put: %w", err)
	}
	return nil
}

// Remove deletes an object (idempotent).
func (m *MinIO) Remove(ctx context.Context, bucket, key string) error {
	if err := m.client.RemoveObject(ctx, bucket, key, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("storage.Remove: %w", err)
	}
	return nil
}
