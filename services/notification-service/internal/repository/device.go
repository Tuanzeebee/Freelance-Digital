package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// MaxDevicesPerAccount bounds notification.devices per account (ADR-046): the 11th drops the oldest.
const MaxDevicesPerAccount = 10

// SaveDevice registers token for account, moving it from any other account, and keeps only the
// newest MaxDevicesPerAccount tokens of the account. One transaction.
func (s *Store) SaveDevice(ctx context.Context, account uuid.UUID, token, platform string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("repository.SaveDevice: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, `INSERT INTO notification.devices(token,account_id,platform) VALUES($1,$2,$3)
 ON CONFLICT(token) DO UPDATE SET account_id=EXCLUDED.account_id,platform=EXCLUDED.platform,updated_at=now()`,
		token, account, platform); err != nil {
		return fmt.Errorf("repository.SaveDevice: %w", err)
	}
	if _, err = tx.Exec(ctx, `DELETE FROM notification.devices WHERE account_id=$1 AND token NOT IN
 (SELECT token FROM notification.devices WHERE account_id=$1 ORDER BY updated_at DESC LIMIT $2)`,
		account, MaxDevicesPerAccount); err != nil {
		return fmt.Errorf("repository.SaveDevice: trim: %w", err)
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("repository.SaveDevice: %w", err)
	}
	return nil
}

// DeleteDevice removes the caller's token; someone else's token is left alone.
func (s *Store) DeleteDevice(ctx context.Context, account uuid.UUID, token string) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM notification.devices WHERE token=$1 AND account_id=$2`, token, account); err != nil {
		return fmt.Errorf("repository.DeleteDevice: %w", err)
	}
	return nil
}

// ForgetDevice removes a token FCM no longer accepts.
func (s *Store) ForgetDevice(ctx context.Context, token string) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM notification.devices WHERE token=$1`, token); err != nil {
		return fmt.Errorf("repository.ForgetDevice: %w", err)
	}
	return nil
}

// Devices lists the account's push tokens.
func (s *Store) Devices(ctx context.Context, account uuid.UUID) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT token FROM notification.devices WHERE account_id=$1`, account)
	if err != nil {
		return nil, fmt.Errorf("repository.Devices: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var t string
		if err := rows.Scan(&t); err != nil {
			return nil, fmt.Errorf("repository.Devices: %w", err)
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.Devices: %w", err)
	}
	return out, nil
}
