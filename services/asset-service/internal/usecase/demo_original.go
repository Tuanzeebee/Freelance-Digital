package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"

	"github.com/google/uuid"
)

// SealDemoOriginal gives a seeded demo listing (ADR-054) a small real file, so
// that buying it ends in a working download. Only listings of sandbox accounts
// qualify. It returns nil when the asset already has an original.
func (w *WorkerUsecase) SealDemoOriginal(ctx context.Context, sandbox SandboxStore, id uuid.UUID) (*ZipInfo, error) {
	a, err := w.assets.GetByID(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", err)
	}
	demo, err := sandbox.IsSandboxAccount(ctx, a.OwnerID)
	if err != nil {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", err)
	}
	if !demo {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", ErrForbidden)
	}
	if a.OriginalKey != "" {
		return nil, nil
	}
	bundle, err := demoBundle(id)
	if err != nil {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", err)
	}
	info, err := InspectZipReader(bytes.NewReader(bundle), int64(len(bundle)), w.limits)
	if err != nil {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", err)
	}
	sealed, err := w.sealFrom(ctx, a, bytes.NewReader(bundle))
	if err != nil {
		return nil, fmt.Errorf("WorkerUsecase.SealDemoOriginal: %w", err)
	}
	if !sealed {
		return nil, nil
	}
	return info, nil
}

// demoBundle names the asset inside the file: content hashes are unique per asset.
func demoBundle(id uuid.UUID) ([]byte, error) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	f, err := zw.Create("README.txt")
	if err != nil {
		return nil, err
	}
	text := "Tep mau cua tai san demo tren Prova, dung de thu luong mua bang token testnet.\n" +
		"Sample file of a Prova demo asset, used to try the testnet purchase flow.\n" +
		"Asset: " + id.String() + "\n"
	if _, err := f.Write([]byte(text)); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
