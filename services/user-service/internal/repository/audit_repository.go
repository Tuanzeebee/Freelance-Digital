package repository

import (
	"context"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// AuditRepository persists audit_logs rows. The Insert is fire-and-forget from
// the caller's perspective — callers should invoke it from a goroutine.
type AuditRepository interface {
	Insert(ctx context.Context, log *entity.AuditLog) error
	// EnsurePartitions creates the monthly audit_logs partitions of the current
	// month and the next monthsAhead months; returns how many were created.
	EnsurePartitions(ctx context.Context, monthsAhead int) (int, error)
}

type pgAuditRepository struct {
	pool Querier
}

// NewAuditRepository returns a Postgres-backed AuditRepository.
func NewAuditRepository(pool Querier) AuditRepository {
	return &pgAuditRepository{pool: pool}
}

func (r *pgAuditRepository) Insert(ctx context.Context, log *entity.AuditLog) error {
	if log.Status == "" {
		log.Status = entity.AuditStatusSuccess
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO audit_logs (
			account_id, wallet_address, ip_address, user_agent,
			action, resource_type, resource_id,
			old_value, new_value, metadata,
			tx_hash, status, error_message
		) VALUES (
			$1, NULLIF($2,''), NULLIF($3,'')::inet, NULLIF($4,''),
			$5, NULLIF($6,''), NULLIF($7,''),
			$8, $9, $10,
			NULLIF($11,''), $12, NULLIF($13,'')
		)`,
		log.AccountID, log.WalletAddress, log.IPAddress, log.UserAgent,
		log.Action, log.ResourceType, log.ResourceID,
		nullIfEmpty(log.OldValue), nullIfEmpty(log.NewValue), nullIfEmpty(log.Metadata),
		log.TxHash, log.Status, log.ErrorMessage,
	)
	if err != nil {
		return fmt.Errorf("pgAuditRepository.Insert: %w", err)
	}
	return nil
}

func (r *pgAuditRepository) EnsurePartitions(ctx context.Context, monthsAhead int) (int, error) {
	var created int
	if err := r.pool.QueryRow(ctx, `SELECT ensure_audit_log_partitions($1)`, monthsAhead).Scan(&created); err != nil {
		return 0, fmt.Errorf("pgAuditRepository.EnsurePartitions: %w", err)
	}
	return created, nil
}

func nullIfEmpty(b []byte) []byte {
	if len(b) == 0 {
		return nil
	}
	return b
}
