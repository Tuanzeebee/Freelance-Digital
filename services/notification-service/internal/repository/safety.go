package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ChatBlocked reports whether either account has blocked the other.
func (s *Store) ChatBlocked(ctx context.Context, a, b uuid.UUID) (bool, error) {
	var blocked bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM chat.blocks
 WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1))`, a, b).Scan(&blocked)
	if err != nil {
		return false, fmt.Errorf("repository.ChatBlocked: %w", err)
	}
	return blocked, nil
}

// ChatAccountExists: a live account, the same rule conversations use.
func (s *Store) ChatAccountExists(ctx context.Context, id uuid.UUID) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM accounts
 WHERE id=$1 AND deleted_at IS NULL AND is_active AND NOT is_banned)`, id).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("repository.ChatAccountExists: %w", err)
	}
	return ok, nil
}

// BlockChatUser is idempotent.
func (s *Store) BlockChatUser(ctx context.Context, blocker, blocked uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO chat.blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, blocker, blocked)
	return wrapChat("BlockChatUser", err)
}

// UnblockChatUser is idempotent.
func (s *Store) UnblockChatUser(ctx context.Context, blocker, blocked uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM chat.blocks WHERE blocker_id=$1 AND blocked_id=$2`, blocker, blocked)
	return wrapChat("UnblockChatUser", err)
}

// ChatBlocks lists who the caller has blocked, newest first.
func (s *Store) ChatBlocks(ctx context.Context, blocker uuid.UUID) ([]entity.ChatBlock, error) {
	rows, err := s.pool.Query(ctx, `SELECT a.id,COALESCE(NULLIF(a.display_name,''),a.username,''),COALESCE(a.username,''),
 CASE WHEN a.avatar_url ~ '^https?://' THEN a.avatar_url ELSE '' END,b.created_at
 FROM chat.blocks b JOIN accounts a ON a.id=b.blocked_id
 WHERE b.blocker_id=$1 AND a.deleted_at IS NULL ORDER BY b.created_at DESC,a.id LIMIT 200`, blocker)
	if err != nil {
		return nil, fmt.Errorf("repository.ChatBlocks: %w", err)
	}
	defer rows.Close()
	out := []entity.ChatBlock{}
	for rows.Next() {
		var b entity.ChatBlock
		if err := rows.Scan(&b.User.ID, &b.User.Name, &b.User.Username, &b.User.AvatarURL, &b.BlockedAt); err != nil {
			return nil, fmt.Errorf("repository.ChatBlocks: %w", err)
		}
		out = append(out, b)
	}
	return out, wrapChat("ChatBlocks", rows.Err())
}

// ChatMessageForReport returns a message of a conversation the caller belongs to.
func (s *Store) ChatMessageForReport(ctx context.Context, self, messageID uuid.UUID) (*entity.ChatMessage, error) {
	var m entity.ChatMessage
	err := s.pool.QueryRow(ctx, `SELECT m.id,m.conversation_id,m.sender_id,m.body
 FROM chat.messages m JOIN chat.conversations c ON c.id=m.conversation_id
 WHERE m.id=$1 AND (c.first_user=$2 OR c.second_user=$2)`, messageID, self).Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.Body)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.ChatMessageForReport: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.ChatMessageForReport: %w", err)
	}
	return &m, nil
}

// SafetyReportID finds the caller's earlier report of the same target.
func (s *Store) SafetyReportID(ctx context.Context, reporter uuid.UUID, kind, target string) (uuid.UUID, bool, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT id FROM chat.safety_reports WHERE reporter_id=$1 AND target_kind=$2 AND target_id=$3`, reporter, kind, target).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, false, nil
	}
	if err != nil {
		return uuid.Nil, false, fmt.Errorf("repository.SafetyReportID: %w", err)
	}
	return id, true, nil
}

// SafetyReportsToday counts the caller's reports in the last 24 hours.
func (s *Store) SafetyReportsToday(ctx context.Context, reporter uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM chat.safety_reports WHERE reporter_id=$1 AND created_at>now()-interval '24 hours'`, reporter).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("repository.SafetyReportsToday: %w", err)
	}
	return n, nil
}

// InsertSafetyReport stores r, or returns the existing report of the same target (created=false).
func (s *Store) InsertSafetyReport(ctx context.Context, r entity.SafetyReport) (uuid.UUID, bool, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `INSERT INTO chat.safety_reports
 (id,reporter_id,target_kind,target_id,target_account_id,conversation_id,message_snapshot,reason,note)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
 ON CONFLICT(reporter_id,target_kind,target_id) DO NOTHING RETURNING id`,
		r.ID, r.ReporterID, r.TargetKind, r.TargetID, r.TargetAccountID, r.ConversationID, r.MessageSnapshot, r.Reason, r.Note).Scan(&id)
	if err == nil {
		return id, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, false, fmt.Errorf("repository.InsertSafetyReport: %w", err)
	}
	id, _, err = s.SafetyReportID(ctx, r.ReporterID, r.TargetKind, r.TargetID)
	return id, false, err
}
