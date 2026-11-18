package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// DeletedMessageBody replaces what a deleted account wrote; the other person keeps the thread.
const DeletedMessageBody = "Tin nhắn đã bị xoá"

// DeleteAccountDevices stops phone pushes to an account.
func (s *Store) DeleteAccountDevices(ctx context.Context, account uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM notification.devices WHERE account_id=$1`, account); err != nil {
		return fmt.Errorf("repository.DeleteAccountDevices: %w", err)
	}
	return nil
}

// AccountAttachmentKeys lists the stored chat files an account uploaded.
func (s *Store) AccountAttachmentKeys(ctx context.Context, account uuid.UUID) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT storage_key FROM chat.attachments WHERE uploader_id=$1`, account)
	if err != nil {
		return nil, fmt.Errorf("repository.AccountAttachmentKeys: %w", err)
	}
	defer rows.Close()
	var keys []string
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, fmt.Errorf("repository.AccountAttachmentKeys: scan: %w", err)
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.AccountAttachmentKeys: %w", err)
	}
	return keys, nil
}

// EraseAccountChat removes the account's blocks and attachments and blanks its messages.
// Safety reports keep their snapshot for moderators.
func (s *Store) EraseAccountChat(ctx context.Context, account uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("repository.EraseAccountChat: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM chat.blocks WHERE blocker_id=$1 OR blocked_id=$1`, account); err != nil {
		return fmt.Errorf("repository.EraseAccountChat: blocks: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE chat.messages SET body=$2, attachment_id=NULL WHERE sender_id=$1`, account, DeletedMessageBody); err != nil {
		return fmt.Errorf("repository.EraseAccountChat: messages: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM chat.attachments WHERE uploader_id=$1`, account); err != nil {
		return fmt.Errorf("repository.EraseAccountChat: attachments: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("repository.EraseAccountChat: commit: %w", err)
	}
	return nil
}
