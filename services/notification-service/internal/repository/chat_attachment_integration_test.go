package repository

import (
	"context"
	"crypto/sha256"
	"errors"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
)

func TestChatAttachments_Lifecycle_SendOnceParticipantsOnly(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	sum := sha256.Sum256([]byte("file"))
	newAttachment := func(uploader uuid.UUID) entity.ChatAttachment {
		id := uuid.New()
		return entity.ChatAttachment{ID: id, ConversationID: p.conv, UploaderID: uploader, FileName: "photo.png", SizeBytes: 4, SHA256: sum[:], StorageKey: "conversations/" + p.conv.String() + "/" + id.String()}
	}
	if _, err := s.CreateChatAttachment(ctx, newAttachment(uuid.New())); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider created an attachment: %v", err)
	}
	a, err := s.CreateChatAttachment(ctx, newAttachment(p.a))
	if err != nil || a.Status != "pending" {
		t.Fatalf("create: %+v %v", a, err)
	}
	// A pending file cannot be sent.
	if _, err := s.SendChat(ctx, entity.ChatSend{Sender: p.a, ConversationID: p.conv, ClientID: uuid.New(), AttachmentID: &a.ID}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("pending sent: %v", err)
	}
	ready, err := s.FinishChatAttachment(ctx, a.ID, "ready", "image/png", "")
	if err != nil || ready.Status != "ready" || ready.MIME != "image/png" {
		t.Fatalf("finish: %+v %v", ready, err)
	}
	// Finishing again leaves it as it is.
	if again, err := s.FinishChatAttachment(ctx, a.ID, "rejected", "", "late"); err != nil || again.Status != "ready" {
		t.Fatalf("second finish changed it: %+v %v", again, err)
	}
	// Only the uploader can send it, and only once; a retry of the same send is fine.
	if _, err := s.SendChat(ctx, entity.ChatSend{Sender: p.b, ConversationID: p.conv, ClientID: uuid.New(), AttachmentID: &a.ID}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("peer sent the uploader's file: %v", err)
	}
	client := uuid.New()
	m, err := s.SendChat(ctx, entity.ChatSend{Sender: p.a, ConversationID: p.conv, ClientID: client, AttachmentID: &a.ID})
	if err != nil || m.Body != "" || m.Attachment == nil || m.Attachment.FileName != "photo.png" || m.Attachment.MIME != "image/png" {
		t.Fatalf("send file: %+v %v", m, err)
	}
	if retry, err := s.SendChat(ctx, entity.ChatSend{Sender: p.a, ConversationID: p.conv, ClientID: client, AttachmentID: &a.ID}); err != nil || retry.ID != m.ID {
		t.Fatalf("retry: %v", err)
	}
	if _, err := s.SendChat(ctx, entity.ChatSend{Sender: p.a, ConversationID: p.conv, ClientID: uuid.New(), Body: "again", AttachmentID: &a.ID}); !errors.Is(err, ErrChatConflict) {
		t.Fatalf("attachment sent twice: %v", err)
	}
	// History and the inbox preview show the file.
	h, err := s.ChatHistory(ctx, p.b, p.conv, 0, nil)
	if err != nil || len(h) != 1 || h[0].Attachment == nil || h[0].Attachment.ID != a.ID {
		t.Fatalf("history: %+v %v", h, err)
	}
	list, err := s.Chats(ctx, p.b, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range list {
		if c.ID == p.conv && c.LastMessage != "📎 photo.png" {
			t.Fatalf("inbox preview %q", c.LastMessage)
		}
	}
	// Both participants can read it, nobody else.
	for _, viewer := range []uuid.UUID{p.a, p.b} {
		if got, err := s.ChatAttachment(ctx, viewer, p.conv, a.ID); err != nil || got.StorageKey != a.StorageKey {
			t.Fatalf("participant read: %v", err)
		}
	}
	if _, err := s.ChatAttachment(ctx, uuid.New(), p.conv, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider read: %v", err)
	}
	// A text message still needs text.
	if _, err := sendChat(s, ctx, p.a, p.conv, uuid.New(), "", nil, ""); err == nil {
		t.Fatal("empty text message stored")
	}
}
