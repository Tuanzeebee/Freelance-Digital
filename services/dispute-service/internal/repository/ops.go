package repository

import (
	"context"
	"fmt"
	"time"
)

// OpsStats feeds dispute-worker's gauges (ADR-006 Phase 9): backlog, SLA,
// freezes, AI–human agreement, anchoring, outbox.
type OpsStats struct {
	Open          map[string]int // by status
	SLAOverdue    int
	OldestOverdue float64 // seconds
	Frozen        int
	AIComparable  int
	AIAgreement   float64 // 0..1
	AnchorLag     float64 // seconds
	AnchorFailed  int
	OutboxBacklog int
	// ArbiterWallets counts staff signing wallets by state (0 when none).
	ArbiterWallets map[string]int
}

// OpenStatuses are the statuses the backlog gauge reports (0 when empty).
var OpenStatuses = []string{"AWAITING_SELLER", "NEGOTIATING", "ANALYZING", "IN_REVIEW", "AWAITING_APPROVAL",
	"AWAITING_INFO", "CONFIRMED", "APPEAL_WINDOW", "APPEALED", "IN_APPEAL_REVIEW"}

// OpsStats reads the gauges at now (the business clock: deadlines and event
// times are written on it, so the demo clock does not skew the gauges).
func (s *Store) OpsStats(ctx context.Context, now time.Time) (OpsStats, error) {
	st := OpsStats{Open: map[string]int{}}
	for _, status := range OpenStatuses {
		st.Open[status] = 0
	}
	rows, err := s.pool.Query(ctx, `SELECT status, count(*) FROM dispute.cases WHERE status = ANY($1) GROUP BY status`, OpenStatuses)
	if err != nil {
		return st, fmt.Errorf("Store.OpsStats: %w", err)
	}
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			rows.Close()
			return st, fmt.Errorf("Store.OpsStats: %w", err)
		}
		st.Open[status] = n
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return st, fmt.Errorf("Store.OpsStats: %w", err)
	}
	err = s.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM dispute.cases WHERE status IN ('IN_REVIEW','AWAITING_APPROVAL','APPEALED','IN_APPEAL_REVIEW')
			AND sla_due_at < $1),
		coalesce((SELECT extract(epoch FROM $1 - min(sla_due_at)) FROM dispute.cases
			WHERE status IN ('IN_REVIEW','AWAITING_APPROVAL','APPEALED','IN_APPEAL_REVIEW') AND sla_due_at < $1), 0)::float8,
		(SELECT count(*) FROM dispute.cases WHERE frozen_until > $1),
		(SELECT count(*) FROM dispute.decisions WHERE ai_agreed IS NOT NULL),
		coalesce((SELECT avg(ai_agreed::int) FROM dispute.decisions WHERE ai_agreed IS NOT NULL), 0)::float8,
		coalesce((SELECT extract(epoch FROM $1 - min(e.created_at)) FROM dispute.case_events e
			WHERE NOT EXISTS (SELECT 1 FROM dispute.anchor_leaves l JOIN dispute.anchor_batches b ON b.id = l.batch_id
				WHERE l.event_id = e.id AND b.status = 'ANCHORED')), 0)::float8,
		(SELECT count(*) FROM dispute.anchor_batches WHERE status = 'FAILED'),
		(SELECT count(*) FROM dispute.outbox WHERE published_at IS NULL)`, now).
		Scan(&st.SLAOverdue, &st.OldestOverdue, &st.Frozen, &st.AIComparable, &st.AIAgreement, &st.AnchorLag,
			&st.AnchorFailed, &st.OutboxBacklog)
	if err != nil {
		return st, fmt.Errorf("Store.OpsStats: %w", err)
	}
	var pending, active, revoked int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE revoked_at IS NULL AND valid_from IS NULL),
		count(*) FILTER (WHERE revoked_at IS NULL AND valid_from IS NOT NULL), count(*) FILTER (WHERE revoked_at IS NOT NULL)
		FROM dispute.arbiter_wallets`).Scan(&pending, &active, &revoked); err != nil {
		return st, fmt.Errorf("Store.OpsStats: %w", err)
	}
	st.ArbiterWallets = map[string]int{"pending": pending, "active": active, "revoked": revoked}
	return st, nil
}
