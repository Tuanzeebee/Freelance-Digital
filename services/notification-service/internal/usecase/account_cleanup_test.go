package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
)

type cleanupFake struct {
	devices, erased int
	keys            []string
}

func (f *cleanupFake) DeleteAccountDevices(context.Context, uuid.UUID) error {
	f.devices++
	return nil
}
func (f *cleanupFake) AccountAttachmentKeys(context.Context, uuid.UUID) ([]string, error) {
	return f.keys, nil
}
func (f *cleanupFake) EraseAccountChat(context.Context, uuid.UUID) error {
	f.erased++
	f.keys = nil
	return nil
}

type cleanupBlobFake struct {
	err     error
	removed []string
}

func (b *cleanupBlobFake) PresignPut(context.Context, string, string, time.Duration) (string, error) {
	return "", nil
}
func (b *cleanupBlobFake) Get(context.Context, string, string, int64) ([]byte, error) { return nil, nil }
func (b *cleanupBlobFake) Put(context.Context, string, string, []byte) error          { return nil }
func (b *cleanupBlobFake) Remove(_ context.Context, bucket, key string) error {
	if b.err != nil {
		return b.err
	}
	b.removed = append(b.removed, bucket+"/"+key)
	return nil
}

func accountEvent(t *testing.T) []byte {
	t.Helper()
	body, err := json.Marshal(map[string]any{"account_id": uuid.New()})
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func TestIngest_DeletionRequested_RemovesDevicesOnly(t *testing.T) {
	uc, _, _ := newUC()
	f := &cleanupFake{keys: []string{"k"}}
	uc.WithAccountCleanup(f, &cleanupBlobFake{}, "chat")
	body := accountEvent(t)
	for i := 0; i < 2; i++ {
		if err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicAccountDeletionRequested, body, "m"); err != nil {
			t.Fatal(err)
		}
	}
	if f.devices != 2 || f.erased != 0 {
		t.Fatalf("devices=%d erased=%d", f.devices, f.erased)
	}
}

func TestIngest_AccountDeleted_RemovesFilesThenErases_Repeatable(t *testing.T) {
	uc, _, _ := newUC()
	f, blob := &cleanupFake{keys: []string{"k"}}, &cleanupBlobFake{}
	uc.WithAccountCleanup(f, blob, "staging", "chat")
	body := accountEvent(t)
	for i := 0; i < 2; i++ {
		if err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicAccountDeleted, body, "m"); err != nil {
			t.Fatal(err)
		}
	}
	if !slices.Equal(blob.removed, []string{"staging/k", "chat/k"}) || f.erased != 2 {
		t.Fatalf("removed=%v erased=%d", blob.removed, f.erased)
	}
}

func TestIngest_AccountDeleted_FileError_KeepsRowsForRetry(t *testing.T) {
	uc, _, _ := newUC()
	f := &cleanupFake{keys: []string{"k"}}
	uc.WithAccountCleanup(f, &cleanupBlobFake{err: errors.New("storage down")}, "chat")
	err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicAccountDeleted, accountEvent(t), "m")
	if err == nil || errors.Is(err, ErrPermanent) {
		t.Fatalf("got %v", err)
	}
	if f.erased != 0 {
		t.Fatal("rows erased while files remain")
	}
}

func TestIngest_AccountEvent_BadPayload_Permanent(t *testing.T) {
	uc, _, _ := newUC()
	uc.WithAccountCleanup(&cleanupFake{}, nil)
	err := uc.Ingest(context.Background(), ExchangePlatformEvents, TopicAccountDeleted, []byte(`{}`), "m")
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("got %v", err)
	}
}
