package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/storage"
	"github.com/google/uuid"
)

type blobFake struct {
	objects map[string][]byte
	removed []string
}

func (b *blobFake) PresignPut(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "https://minio.test/" + bucket + "/" + key + "?sig", nil
}
func (b *blobFake) Get(_ context.Context, bucket, key string, _ int64) ([]byte, error) {
	d, ok := b.objects[bucket+"/"+key]
	if !ok {
		return nil, storage.ErrNotFound
	}
	return d, nil
}
func (b *blobFake) Put(_ context.Context, bucket, key string, data []byte) error {
	b.objects[bucket+"/"+key] = data
	return nil
}
func (b *blobFake) Remove(_ context.Context, bucket, key string) error {
	b.removed = append(b.removed, bucket+"/"+key)
	delete(b.objects, bucket+"/"+key)
	return nil
}

type scanFake struct {
	res filescan.Result
	err error
	n   int
}

func (s *scanFake) Scan(context.Context, io.Reader) (filescan.Result, error) { s.n++; return s.res, s.err }

// attachStore keeps one attachment row in memory.
type attachStore struct {
	*chatFake
	row      *entity.ChatAttachment
	finished string
}

func (s *attachStore) CreateChatAttachment(_ context.Context, a entity.ChatAttachment) (*entity.ChatAttachment, error) {
	if s.err != nil {
		return nil, s.err
	}
	a.Status = "pending"
	s.row = &a
	return &a, nil
}
func (s *attachStore) ChatAttachment(_ context.Context, _, _, id uuid.UUID) (*entity.ChatAttachment, error) {
	if s.row == nil || s.row.ID != id {
		return nil, repository.ErrNotFound
	}
	c := *s.row
	return &c, nil
}
func (s *attachStore) FinishChatAttachment(_ context.Context, _ uuid.UUID, status, mime, reason string) (*entity.ChatAttachment, error) {
	s.finished = status
	s.row.Status, s.row.MIME, s.row.RejectReason = status, mime, reason
	c := *s.row
	return &c, nil
}

var pngBytes = append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 64)...)

func hexSum(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

func attachSetup() (*ChatUsecase, *attachStore, *blobFake, *scanFake) {
	st := &attachStore{chatFake: &chatFake{peer: uuid.New()}}
	b := &blobFake{objects: map[string][]byte{}}
	sc := &scanFake{}
	u := NewChatUsecase(st, nil).WithAttachments(b, sc, AttachmentConfig{StagingBucket: "stage", Bucket: "files", MaxBytes: 1 << 20, UploadTTL: time.Minute})
	return u, st, b, sc
}

func upload(t *testing.T, u *ChatUsecase, b *blobFake, self, conv uuid.UUID, name string, data []byte) *AttachmentUpload {
	t.Helper()
	up, err := u.StartAttachment(context.Background(), self, conv, name, int64(len(data)), hexSum(data))
	if err != nil {
		t.Fatal(err)
	}
	b.objects["stage/"+up.Attachment.StorageKey] = data
	return up
}

func TestChatAttachment_CleanImage_ReadyWithSniffedMIME(t *testing.T) {
	u, st, b, sc := attachSetup()
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "photo.png", pngBytes)
	if !strings.HasPrefix(up.UploadURL, "https://minio.test/stage/conversations/"+conv.String()+"/") {
		t.Fatalf("upload url %s", up.UploadURL)
	}
	a, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID)
	if err != nil || a.Status != "ready" || a.MIME != "image/png" || sc.n != 1 {
		t.Fatalf("complete: %+v %v", a, err)
	}
	if _, ok := b.objects["files/"+a.StorageKey]; !ok || len(b.removed) != 1 {
		t.Fatal("clean file not moved out of staging")
	}
	got, data, err := u.AttachmentContent(context.Background(), st.peer, conv, a.ID)
	if err != nil || got.ID != a.ID || !bytes.Equal(data, pngBytes) {
		t.Fatalf("content: %v", err)
	}
	// a retried complete is harmless
	if again, err := u.CompleteAttachment(context.Background(), self, conv, a.ID); err != nil || again.Status != "ready" || sc.n != 1 {
		t.Fatalf("retry: %v", err)
	}
}

func TestChatAttachment_BadDeclaration_ValidationNoRow(t *testing.T) {
	u, st, _, _ := attachSetup()
	for _, c := range []struct {
		name string
		size int64
		sum  string
	}{
		{"run.exe", 10, hexSum([]byte("x"))},
		{"no-extension", 10, hexSum([]byte("x"))},
		{"a.png", 0, hexSum([]byte("x"))},
		{"a.png", 2 << 20, hexSum([]byte("x"))},
		{"a.png", 10, "nothex"},
	} {
		if _, err := u.StartAttachment(context.Background(), uuid.New(), uuid.New(), c.name, c.size, c.sum); !errors.Is(err, ErrValidation) || st.row != nil {
			t.Fatalf("%+v accepted: %v", c, err)
		}
	}
}

func TestChatAttachment_NonMember_NotFound(t *testing.T) {
	u, st, _, _ := attachSetup()
	st.err = repository.ErrNotFound
	if _, err := u.StartAttachment(context.Background(), uuid.New(), uuid.New(), "a.png", 10, hexSum([]byte("x"))); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal(err)
	}
}

func TestChatAttachment_DisguisedType_RejectedAndRemoved(t *testing.T) {
	u, st, b, sc := attachSetup()
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "invoice.pdf", []byte("MZ\x90\x00 this is an executable"))
	_, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID)
	if !errors.Is(err, ErrAttachmentRejected) || st.finished != "rejected" || st.row.RejectReason != string(filescan.RejectType) || sc.n != 0 {
		t.Fatalf("disguised file: %v %+v", err, st.row)
	}
	if _, ok := b.objects["stage/"+up.Attachment.StorageKey]; ok {
		t.Fatal("rejected file left in staging")
	}
}

func TestChatAttachment_ZipWithExecutable_Rejected(t *testing.T) {
	u, st, b, _ := attachSetup()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	f, _ := w.Create("setup.exe")
	_, _ = f.Write([]byte("MZ"))
	_ = w.Close()
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "files.zip", buf.Bytes())
	if _, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrAttachmentRejected) || st.row.RejectReason != string(filescan.RejectArchive) {
		t.Fatalf("zip: %v %+v", err, st.row)
	}
}

func TestChatAttachment_Infected_Rejected(t *testing.T) {
	u, st, b, sc := attachSetup()
	sc.res = filescan.Result{Infected: true, Signature: "Eicar-Test-Signature"}
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "photo.png", pngBytes)
	if _, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrAttachmentRejected) || st.row.RejectReason != "infected" {
		t.Fatalf("infected: %v", err)
	}
	if _, ok := b.objects["files/"+st.row.StorageKey]; ok {
		t.Fatal("infected file stored")
	}
}

func TestChatAttachment_ScannerDown_StaysPending503(t *testing.T) {
	u, st, b, sc := attachSetup()
	sc.err = errors.New("dial clamd: refused")
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "photo.png", pngBytes)
	if _, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrAttachmentsOff) || st.row.Status != "pending" {
		t.Fatalf("scanner down: %v %s", err, st.row.Status)
	}
}

func TestChatAttachment_MismatchOrMissing_StaysPending(t *testing.T) {
	u, st, b, _ := attachSetup()
	self, conv := uuid.New(), uuid.New()
	up, err := u.StartAttachment(context.Background(), self, conv, "photo.png", int64(len(pngBytes)), hexSum(pngBytes))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrUploadMismatch) {
		t.Fatalf("missing: %v", err)
	}
	b.objects["stage/"+up.Attachment.StorageKey] = append([]byte{}, pngBytes[:len(pngBytes)-1]...)
	if _, err := u.CompleteAttachment(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrUploadMismatch) || st.row.Status != "pending" {
		t.Fatalf("mismatch: %v", err)
	}
}

func TestChatAttachment_OnlyUploaderCompletes_PendingNeverServed(t *testing.T) {
	u, st, b, _ := attachSetup()
	self, conv := uuid.New(), uuid.New()
	up := upload(t, u, b, self, conv, "photo.png", pngBytes)
	if _, err := u.CompleteAttachment(context.Background(), st.peer, conv, up.Attachment.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("peer completed: %v", err)
	}
	if _, _, err := u.AttachmentContent(context.Background(), self, conv, up.Attachment.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("pending served: %v", err)
	}
}

func TestChatAttachment_Disabled_Unavailable(t *testing.T) {
	u := NewChatUsecase(&chatFake{}, nil)
	if _, err := u.StartAttachment(context.Background(), uuid.New(), uuid.New(), "a.png", 1, hexSum([]byte("x"))); !errors.Is(err, ErrAttachmentsOff) {
		t.Fatal(err)
	}
	if _, err := u.CompleteAttachment(context.Background(), uuid.New(), uuid.New(), uuid.New()); !errors.Is(err, ErrAttachmentsOff) {
		t.Fatal(err)
	}
	if _, _, err := u.AttachmentContent(context.Background(), uuid.New(), uuid.New(), uuid.New()); !errors.Is(err, ErrAttachmentsOff) {
		t.Fatal(err)
	}
}

func TestChatSend_AttachmentWithoutCaption_Allowed(t *testing.T) {
	f := &chatFake{peer: uuid.New()}
	id := uuid.New()
	if _, err := NewChatUsecase(f, nil).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), "  ", nil, &id); err != nil || f.attachment == nil || *f.attachment != id {
		t.Fatalf("file-only send: %v", err)
	}
	nilID := uuid.Nil
	if _, err := NewChatUsecase(f, nil).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), "x", nil, &nilID); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
	if _, err := NewChatUsecase(f, nil).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), " ", nil, nil); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
}
