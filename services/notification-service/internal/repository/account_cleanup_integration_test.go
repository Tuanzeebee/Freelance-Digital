package repository

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

func TestEraseAccountChat_BlanksOwnMessagesOnly_Repeatable(t *testing.T) {
	s, pool := safetyStore(t)
	ctx := context.Background()
	gone, other := safetyAccount(t, pool, "gone"), safetyAccount(t, pool, "other")
	conv, err := s.OpenChat(ctx, gone, other)
	if err != nil {
		t.Fatal(err)
	}
	attachment, key := uuid.New(), "chat/"+uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO chat.attachments(id,conversation_id,uploader_id,file_name,size_bytes,sha256,storage_key)
 VALUES($1,$2,$3,'a.pdf',1,decode(repeat('00',32),'hex'),$4)`, attachment, conv, gone, key); err != nil {
		t.Fatal(err)
	}
	insert := `INSERT INTO chat.messages(conversation_id,sequence,sender_id,client_id,body,attachment_id) VALUES($1,$2,$3,$4,$5,$6)`
	if _, err := pool.Exec(ctx, insert, conv, 1, gone, uuid.New(), "bí mật", attachment); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, insert, conv, 2, other, uuid.New(), "trả lời", nil); err != nil {
		t.Fatal(err)
	}
	if err := s.BlockChatUser(ctx, other, gone); err != nil {
		t.Fatal(err)
	}
	keys, err := s.AccountAttachmentKeys(ctx, gone)
	if err != nil || len(keys) != 1 || keys[0] != key {
		t.Fatalf("keys=%v err=%v", keys, err)
	}
	for i := 0; i < 2; i++ {
		if err := s.EraseAccountChat(ctx, gone); err != nil {
			t.Fatal(err)
		}
	}
	body := func(seq int) string {
		var out string
		if err := pool.QueryRow(ctx, `SELECT body FROM chat.messages WHERE conversation_id=$1 AND sequence=$2`, conv, seq).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	if body(1) != DeletedMessageBody || body(2) != "trả lời" {
		t.Fatalf("bodies %q %q", body(1), body(2))
	}
	if blocked, err := s.ChatBlocked(ctx, other, gone); err != nil || blocked {
		t.Fatalf("blocked=%v err=%v", blocked, err)
	}
	if keys, err := s.AccountAttachmentKeys(ctx, gone); err != nil || len(keys) != 0 {
		t.Fatalf("keys=%v err=%v", keys, err)
	}
}
