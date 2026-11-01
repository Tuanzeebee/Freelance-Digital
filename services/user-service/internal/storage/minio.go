package storage

import (
	"bytes"
	"context"
	"fmt"
	"io"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// MinIOConfig points a private store at one bucket. The bucket must exist and
// have no anonymous access.
type MinIOConfig struct {
	Endpoint  string
	AccessKey string
	SecretKey string
	Bucket    string
	UseSSL    bool
}

// MinIO is the production Private store. Callers encrypt before Put, so the
// bucket only ever holds ciphertext.
type MinIO struct {
	client *minio.Client
	bucket string
}

// NewMinIO builds a store for cfg.Bucket; it sends no request yet.
func NewMinIO(cfg MinIOConfig) (*MinIO, error) {
	client, err := minio.New(cfg.Endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
		Secure: cfg.UseSSL,
		Region: "us-east-1", // fixed, so no bucket-location lookup happens
	})
	if err != nil {
		return nil, fmt.Errorf("storage.NewMinIO: %w", err)
	}
	return &MinIO{client: client, bucket: cfg.Bucket}, nil
}

// Put writes data under key, replacing any previous object.
func (m *MinIO) Put(ctx context.Context, key, contentType string, data []byte) error {
	_, err := m.client.PutObject(ctx, m.bucket, key, bytes.NewReader(data), int64(len(data)),
		minio.PutObjectOptions{ContentType: contentType})
	if err != nil {
		return fmt.Errorf("storage.MinIO.Put: %w", err)
	}
	return nil
}

// Get reads a whole object. A missing object is an error, as on disk.
func (m *MinIO) Get(ctx context.Context, key string) ([]byte, error) {
	obj, err := m.client.GetObject(ctx, m.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, fmt.Errorf("storage.MinIO.Get: %w", err)
	}
	defer obj.Close()
	data, err := io.ReadAll(obj)
	if err != nil {
		return nil, fmt.Errorf("storage.MinIO.Get: %w", err)
	}
	return data, nil
}

// Delete removes an object; a missing one is not an error.
func (m *MinIO) Delete(ctx context.Context, key string) error {
	if err := m.client.RemoveObject(ctx, m.bucket, key, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("storage.MinIO.Delete: %w", err)
	}
	return nil
}
