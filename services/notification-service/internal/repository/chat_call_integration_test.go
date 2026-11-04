package repository

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestChatCalls_AnswerAndHangUp_EndedMessageWithDuration(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	if _, err := s.StartChatCall(ctx, uuid.New(), p.conv, uuid.New(), "audio"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider called: %v", err)
	}
	c, err := s.StartChatCall(ctx, p.a, p.conv, uuid.New(), "video")
	if err != nil || c.CalleeID != p.b || c.Status != "ringing" {
		t.Fatalf("start: %+v %v", c, err)
	}
	if _, err := s.AnswerChatCall(ctx, p.a, p.conv, c.ID, 45); !errors.Is(err, ErrNotFound) {
		t.Fatalf("caller answered own call: %v", err)
	}
	if a, err := s.AnswerChatCall(ctx, p.b, p.conv, c.ID, 45); err != nil || a.Status != "active" || a.AnsweredAt == nil {
		t.Fatalf("answer: %+v %v", a, err)
	}
	if _, err := s.AnswerChatCall(ctx, p.b, p.conv, c.ID, 45); !errors.Is(err, ErrCallOver) {
		t.Fatalf("answered twice: %v", err)
	}
	mustExec(t, ctx, pool, `UPDATE chat.calls SET answered_at=now()-interval '125 seconds' WHERE id=$1`, c.ID)
	m, done, err := s.FinishChatCall(ctx, p.b, p.conv, c.ID)
	if err != nil || done.Status != "ended" || m == nil || m.SenderID != p.a || m.Call == nil || m.Call.DurationSeconds < 125 || m.Notification != nil {
		t.Fatalf("finish: %+v %+v %v", m, done, err)
	}
	// hanging up again changes nothing and adds no message
	if m2, again, err := s.FinishChatCall(ctx, p.a, p.conv, c.ID); err != nil || m2 != nil || again.Status != "ended" {
		t.Fatalf("second finish: %+v %v", m2, err)
	}
	h, err := s.ChatHistory(ctx, p.a, p.conv, 0, nil)
	if err != nil || len(h) != 1 || h[0].Call == nil || h[0].Call.Media != "video" {
		t.Fatalf("history: %+v %v", h, err)
	}
	if _, _, err := s.FinishChatCall(ctx, uuid.New(), p.conv, c.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider ended: %v", err)
	}
}

func TestChatCalls_CallerGivesUp_MissedWithBellUntilRead(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	c, err := s.StartChatCall(ctx, p.a, p.conv, uuid.New(), "audio")
	if err != nil {
		t.Fatal(err)
	}
	m, done, err := s.FinishChatCall(ctx, p.a, p.conv, c.ID)
	if err != nil || done.Status != "missed" || m.Notification == nil || m.Notification.RecipientID != p.b || m.Notification.Kind != "chat.call_missed" {
		t.Fatalf("missed: %+v %v", m, err)
	}
	var unread int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE recipient_id=$1 AND kind='chat.call_missed' AND read_at IS NULL`, p.b).Scan(&unread); err != nil || unread != 1 {
		t.Fatalf("missed bell: %d %v", unread, err)
	}
	if err := s.ReadChat(ctx, p.b, p.conv, m.Sequence); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM notification.notifications WHERE recipient_id=$1 AND kind='chat.call_missed' AND read_at IS NULL`, p.b).Scan(&unread); err != nil || unread != 0 {
		t.Fatalf("reading the chat did not clear the missed call: %d %v", unread, err)
	}
}

func TestChatCalls_CalleeDeclines_DeclinedNoBell(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	c, _ := s.StartChatCall(ctx, p.a, p.conv, uuid.New(), "audio")
	m, done, err := s.FinishChatCall(ctx, p.b, p.conv, c.ID)
	if err != nil || done.Status != "declined" || m.Notification != nil {
		t.Fatalf("decline: %+v %v", done, err)
	}
}

func TestChatCalls_RangOutOrSuperseded_CannotBeAnswered(t *testing.T) {
	pool := chatTestPool(t)
	ctx := context.Background()
	s := NewStore(pool)
	p := newChatPair(t, ctx, pool, s)
	old, _ := s.StartChatCall(ctx, p.a, p.conv, uuid.New(), "audio")
	mustExec(t, ctx, pool, `UPDATE chat.calls SET created_at=now()-interval '2 minutes' WHERE id=$1`, old.ID)
	if _, err := s.AnswerChatCall(ctx, p.b, p.conv, old.ID, 45); !errors.Is(err, ErrCallOver) {
		t.Fatalf("rang-out call answered: %v", err)
	}
	stale, _ := s.StartChatCall(ctx, p.a, p.conv, uuid.New(), "audio")
	fresh, err := s.StartChatCall(ctx, p.b, p.conv, uuid.New(), "audio")
	if err != nil || fresh.CallerID != p.b {
		t.Fatal(err)
	}
	if _, err := s.AnswerChatCall(ctx, p.b, p.conv, stale.ID, 45); !errors.Is(err, ErrCallOver) {
		t.Fatalf("superseded call answered: %v", err)
	}
	if a, err := s.AnswerChatCall(ctx, p.a, p.conv, fresh.ID, 45); err != nil || a.Status != "active" {
		t.Fatalf("new call: %v", err)
	}
}
