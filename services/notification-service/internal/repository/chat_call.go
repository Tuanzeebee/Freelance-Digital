package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ErrCallOver: the call is no longer ringing (answered elsewhere, ended, or rang out).
var ErrCallOver = errors.New("call is over")

const callColumns = `id,conversation_id,caller_id,callee_id,media,status,created_at,answered_at,ended_at`

func scanCall(r pgx.Row) (*entity.ChatCall, error) {
	var c entity.ChatCall
	if err := r.Scan(&c.ID, &c.ConversationID, &c.CallerID, &c.CalleeID, &c.Media, &c.Status, &c.CreatedAt, &c.AnsweredAt, &c.EndedAt); err != nil {
		return nil, err
	}
	if c.AnsweredAt != nil && c.EndedAt != nil {
		c.DurationSeconds = int64(c.EndedAt.Sub(*c.AnsweredAt).Seconds())
	}
	return &c, nil
}

// StartChatCall rings the peer. A new call supersedes any call of this conversation that is still
// open (a crashed tab never answered or hung up), so a stale row cannot block calling again.
func (s *Store) StartChatCall(ctx context.Context, caller, id, callID uuid.UUID, media string) (*entity.ChatCall, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("repository.StartChatCall: %w", err)
	}
	defer tx.Rollback(ctx)
	var callee uuid.UUID
	err = tx.QueryRow(ctx, `SELECT CASE WHEN first_user=$2 THEN second_user ELSE first_user END FROM chat.conversations WHERE id=$1 AND (first_user=$2 OR second_user=$2) FOR UPDATE`, id, caller).Scan(&callee)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.StartChatCall: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.StartChatCall: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE chat.calls SET status=CASE WHEN status='active' THEN 'ended' ELSE 'missed' END,ended_at=now() WHERE conversation_id=$1 AND status IN ('ringing','active')`, id); err != nil {
		return nil, fmt.Errorf("repository.StartChatCall: close stale: %w", err)
	}
	c, err := scanCall(tx.QueryRow(ctx, `INSERT INTO chat.calls(id,conversation_id,caller_id,callee_id,media) VALUES($1,$2,$3,$4,$5) RETURNING `+callColumns, callID, id, caller, callee, media))
	if err != nil {
		return nil, fmt.Errorf("repository.StartChatCall: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("repository.StartChatCall: %w", err)
	}
	return c, nil
}

// AnswerChatCall: only the callee, only while it rings, and only within ringFor seconds.
func (s *Store) AnswerChatCall(ctx context.Context, self, id, callID uuid.UUID, ringFor int) (*entity.ChatCall, error) {
	c, err := scanCall(s.pool.QueryRow(ctx, `UPDATE chat.calls SET status='active',answered_at=now()
 WHERE id=$1 AND conversation_id=$2 AND callee_id=$3 AND status='ringing' AND created_at > now()-make_interval(secs=>$4)
 RETURNING `+callColumns, callID, id, self, ringFor))
	if err == nil {
		return c, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.AnswerChatCall: %w", err)
	}
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM chat.calls WHERE id=$1 AND conversation_id=$2 AND callee_id=$3)`, callID, id, self).Scan(&exists); err != nil {
		return nil, fmt.Errorf("repository.AnswerChatCall: %w", err)
	}
	if !exists {
		return nil, fmt.Errorf("repository.AnswerChatCall: %w", ErrNotFound)
	}
	return nil, fmt.Errorf("repository.AnswerChatCall: %w", ErrCallOver)
}

// FinishChatCall ends a call for either participant and leaves its message in the conversation
// (sent by the caller, client_id = call id, so it exists once). Outcome: hung up while active is
// "ended"; the callee refusing a ringing call is "declined"; the caller giving up is "missed",
// which also puts a missed-call notification in the callee's bell. A finished call is returned as
// it is, with no new message (idempotent).
func (s *Store) FinishChatCall(ctx context.Context, self, id, callID uuid.UUID) (*entity.ChatMessage, *entity.ChatCall, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	defer tx.Rollback(ctx)
	var seq int64
	err = tx.QueryRow(ctx, `SELECT last_sequence FROM chat.conversations WHERE id=$1 AND (first_user=$2 OR second_user=$2) FOR UPDATE`, id, self).Scan(&seq)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", ErrNotFound)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	c, err := scanCall(tx.QueryRow(ctx, `SELECT `+callColumns+` FROM chat.calls WHERE id=$1 AND conversation_id=$2 FOR UPDATE`, callID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", ErrNotFound)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	if c.Status != "ringing" && c.Status != "active" {
		return nil, c, nil
	}
	outcome := "ended"
	if c.Status == "ringing" {
		outcome = "missed"
		if self == c.CalleeID {
			outcome = "declined"
		}
	}
	if c, err = scanCall(tx.QueryRow(ctx, `UPDATE chat.calls SET status=$2,ended_at=now() WHERE id=$1 RETURNING `+callColumns, callID, outcome)); err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	var msgID uuid.UUID
	if err := tx.QueryRow(ctx, `INSERT INTO chat.messages(conversation_id,sender_id,client_id,sequence,body,call_id) VALUES($1,$2,$3,$4,'',$3) RETURNING id`, id, c.CallerID, c.ID, seq+1).Scan(&msgID); err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: message: %w", err)
	}
	m, err := scanMessage(tx.QueryRow(ctx, messageSelect+` WHERE m.id=$1`, msgID))
	if err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE chat.conversations SET last_sequence=$2,updated_at=$3,first_archived_at=NULL,second_archived_at=NULL WHERE id=$1`, id, m.Sequence, m.CreatedAt); err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	if outcome == "missed" {
		var caller string
		if err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(display_name,''),username,'') FROM accounts WHERE id=$1`, c.CallerID).Scan(&caller); err != nil {
			return nil, nil, fmt.Errorf("repository.FinishChatCall: caller: %w", err)
		}
		data, err := json.Marshal(map[string]string{"conversation_id": id.String(), "caller_name": caller, "media": c.Media, "sequence": fmt.Sprint(m.Sequence)})
		if err != nil {
			return nil, nil, fmt.Errorf("repository.FinishChatCall: notification data: %w", err)
		}
		n, err := scan(tx.QueryRow(ctx, `INSERT INTO notification.notifications(recipient_id,kind,data,source_event_id) VALUES($1,'chat.call_missed',$2::jsonb,$3) RETURNING `+columns, c.CalleeID, string(data), "chat.call_missed:"+c.ID.String()))
		if err != nil {
			return nil, nil, fmt.Errorf("repository.FinishChatCall: notification: %w", err)
		}
		m.Notification = n
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, nil, fmt.Errorf("repository.FinishChatCall: %w", err)
	}
	return m, c, nil
}
