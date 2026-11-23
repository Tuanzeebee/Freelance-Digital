package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// StatsRange is a half-open [From, To) range of instants; From nil = no lower bound.
type StatsRange struct {
	From  *time.Time
	To    time.Time
	Limit int
}

// ClientJobStats are the client side of GET /me/job-stats. Money here is contract
// value, never paid through Prova (spec D2).
type ClientJobStats struct {
	JobsOpen         int   `json:"jobs_open"`
	JobsInProgress   int   `json:"jobs_in_progress"`
	JobsClosed       int   `json:"jobs_closed"`
	ContractValueVND int64 `json:"contract_value_vnd"`
	AcceptedValueVND int64 `json:"accepted_value_vnd"`
}

// FreelancerJobStats are the freelancer side.
type FreelancerJobStats struct {
	ProposalsSent     int   `json:"proposals_sent"`
	ProposalsAccepted int   `json:"proposals_accepted"`
	ContractsActive   int   `json:"contracts_active"`
	AcceptedValueVND  int64 `json:"accepted_value_vnd"`
	OpenValueVND      int64 `json:"open_value_vnd"`
}

// MonthlyJob is one VN month of accepted milestone value.
type MonthlyJob struct {
	Month                 string `json:"month"`
	ClientAcceptedVND     int64  `json:"client_accepted_vnd"`
	FreelancerAcceptedVND int64  `json:"freelancer_accepted_vnd"`
}

// DashboardStats is GET /me/job-stats.
type DashboardStats struct {
	AsOf       time.Time          `json:"as_of"`
	Client     ClientJobStats     `json:"client"`
	Freelancer FreelancerJobStats `json:"freelancer"`
	Monthly    []MonthlyJob       `json:"monthly"`
}

// inRange is the flow filter on a timestamp column; $2 = from (nullable), $3 = to.
func inRange(col string) string {
	return col + ` >= coalesce($2::timestamptz, '-infinity') AND ` + col + ` < $3`
}

// acceptedMilestones are milestones with an accepted or auto-accepted review, dated by it (spec V6:
// once accepted nothing more can be delivered, so there is at most one such review).
const acceptedMilestones = `
	SELECT c.client_id, c.freelancer_id, m.amount_vnd, r.at
	FROM job.contracts c
	JOIN job.contract_milestones m ON m.contract_id = c.id
	JOIN LATERAL (SELECT min(dr.at) AS at FROM job.delivery_reviews dr JOIN job.deliveries d ON d.id = dr.delivery_id
		WHERE d.contract_id = m.contract_id AND d.milestone_seq = m.seq
		  AND dr.decision IN ('accepted','auto_accepted')) r ON r.at IS NOT NULL
	WHERE c.signed_at IS NOT NULL AND (c.client_id = $1 OR c.freelancer_id = $1)`

// DashboardStats reads the account's job figures in one consistent snapshot.
func (s *Store) DashboardStats(ctx context.Context, accountID uuid.UUID, r StatsRange) (*DashboardStats, error) {
	st := &DashboardStats{Monthly: []MonthlyJob{}}
	args := []any{accountID, r.From, r.To}
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly},
		func(tx pgx.Tx) error {
			c, f := &st.Client, &st.Freelancer
			if err := tx.QueryRow(ctx, `
				WITH acc AS (`+acceptedMilestones+`),
				mine AS (SELECT j.id, j.status, EXISTS (SELECT 1 FROM job.contracts k
						WHERE k.job_id = j.id AND k.status = 'signed') busy
					FROM job.jobs j WHERE j.client_id = $1 AND j.deleted_at IS NULL)
				SELECT now(),
					(SELECT count(*) FROM mine WHERE NOT busy AND status = 'open'),
					(SELECT count(*) FROM mine WHERE busy),
					(SELECT count(*) FROM mine WHERE NOT busy AND status = 'closed'),
					(SELECT coalesce(sum(m.amount_vnd), 0)::bigint FROM job.contracts k
						JOIN job.contract_milestones m ON m.contract_id = k.id
						WHERE k.client_id = $1 AND k.signed_at IS NOT NULL AND `+inRange("k.signed_at")+`),
					(SELECT coalesce(sum(amount_vnd), 0)::bigint FROM acc WHERE client_id = $1 AND `+inRange("at")+`),
					(SELECT count(*) FROM job.proposals p WHERE p.freelancer_id = $1 AND `+inRange("p.created_at")+`),
					(SELECT count(*) FROM job.proposals p WHERE p.freelancer_id = $1 AND `+inRange("p.created_at")+`
						AND EXISTS (SELECT 1 FROM job.contracts k WHERE k.proposal_id = p.id AND k.signed_at IS NOT NULL)),
					(SELECT count(*) FROM job.contracts k WHERE k.freelancer_id = $1 AND k.status = 'signed'),
					(SELECT coalesce(sum(amount_vnd), 0)::bigint FROM acc WHERE freelancer_id = $1 AND `+inRange("at")+`),
					(SELECT coalesce(sum(m.amount_vnd), 0)::bigint FROM job.contracts k
						JOIN job.contract_milestones m ON m.contract_id = k.id
						WHERE k.freelancer_id = $1 AND k.status = 'signed'
						  AND NOT EXISTS (SELECT 1 FROM job.delivery_reviews dr JOIN job.deliveries d ON d.id = dr.delivery_id
							WHERE d.contract_id = m.contract_id AND d.milestone_seq = m.seq
							  AND dr.decision IN ('accepted','auto_accepted')))`, args...).
				Scan(&st.AsOf, &c.JobsOpen, &c.JobsInProgress, &c.JobsClosed, &c.ContractValueVND, &c.AcceptedValueVND,
					&f.ProposalsSent, &f.ProposalsAccepted, &f.ContractsActive, &f.AcceptedValueVND, &f.OpenValueVND); err != nil {
				return fmt.Errorf("totals: %w", err)
			}
			rows, err := tx.Query(ctx, `
				WITH acc AS (`+acceptedMilestones+`)
				SELECT to_char(at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') m,
					coalesce(sum(amount_vnd) FILTER (WHERE client_id = $1), 0)::bigint,
					coalesce(sum(amount_vnd) FILTER (WHERE freelancer_id = $1), 0)::bigint
				FROM acc WHERE `+inRange("at")+` GROUP BY m ORDER BY m`, args...)
			if err != nil {
				return fmt.Errorf("monthly: %w", err)
			}
			st.Monthly, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (MonthlyJob, error) {
				var m MonthlyJob
				return m, r.Scan(&m.Month, &m.ClientAcceptedVND, &m.FreelancerAcceptedVND)
			})
			if err != nil {
				return fmt.Errorf("monthly: %w", err)
			}
			return nil
		})
	if err != nil {
		return nil, fmt.Errorf("Store.DashboardStats: %w", err)
	}
	return st, nil
}
