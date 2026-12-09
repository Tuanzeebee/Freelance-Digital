package usecase

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

func TestChatSend_OffensiveWords_StoredMasked(t *testing.T) {
	f := &chatFake{peer: uuid.New()}
	m, err := NewChatUsecase(f, nil).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), " Đ.M sao chưa gửi file, đồ ngu ", nil, nil)
	if err != nil || f.body != "*** sao chưa gửi file, ** ***" || m.Body != f.body {
		t.Fatalf("body = %q, %v (ADR-067)", f.body, err)
	}
}

func TestChatSend_OrdinaryText_Unchanged(t *testing.T) {
	f := &chatFake{peer: uuid.New()}
	if _, err := NewChatUsecase(f, nil).Send(context.Background(), uuid.New(), uuid.New(), uuid.New(), "DM mình file các bản, cảm ơn", nil, nil); err != nil || f.body != "DM mình file các bản, cảm ơn" {
		t.Fatalf("body = %q, %v", f.body, err)
	}
}
