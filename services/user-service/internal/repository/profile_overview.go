package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"time"
)

type OverviewCursor struct {
	At time.Time `json:"at"`
	ID string    `json:"id"`
}
type OverviewRepository interface {
	Get(context.Context, uuid.UUID, *OverviewCursor) (*entity.ProfileOverview, error)
}
type pgOverviewRepository struct{ db Querier }

func NewOverviewRepository(db Querier) OverviewRepository { return &pgOverviewRepository{db: db} }

// One SQL statement gives statistics, history and badges a consistent snapshot. All sources are
// owned by user-service; cross-service facts arrive in the existing escrow event projection.
const overviewSQL = `WITH verified AS (
 SELECT r.* FROM reviews r JOIN review_eligibility e ON e.escrow_id=r.escrow_id
 WHERE r.reviewee_id=$1 AND NOT r.is_hidden AND
 ((r.role_of_reviewer='buyer' AND e.buyer_id=r.reviewer_id AND e.seller_id=r.reviewee_id)
 OR (r.role_of_reviewer='seller' AND e.seller_id=r.reviewer_id AND e.buyer_id=r.reviewee_id))
), daily AS (
 SELECT date_trunc('day',created_at) AS day,max(created_at) AS at,sum(rating) AS total,count(*) AS n FROM verified GROUP BY 1
), trend AS (
 SELECT at,round(20*sum(total) OVER(ORDER BY day)/sum(n) OVER(ORDER BY day))::int AS score FROM daily
), activity AS (
 SELECT 'audit:'||id::text AS id,action AS kind,COALESCE(metadata->>'title','') AS title,created_at AS at,COALESCE(tx_hash,'') AS tx_hash,
 CASE WHEN metadata->>'chain_id' ~ '^[0-9]{1,10}$' THEN (metadata->>'chain_id')::bigint ELSE 0 END AS chain_id
 FROM audit_logs WHERE account_id=$1 AND action LIKE 'PROFILE_%' AND action IN ('PROFILE_UPDATED','PROFILE_PORTFOLIO_ADDED','PROFILE_PORTFOLIO_REMOVED') AND status='SUCCESS'
 UNION ALL SELECT 'review:'||id::text,'review.received',COALESCE(comment,''),created_at,'',0 FROM verified
 UNION ALL SELECT 'escrow:'||escrow_id::text,'escrow.completed','',completed_at,'',0 FROM review_eligibility WHERE buyer_id=$1 OR seller_id=$1
), page AS (
 SELECT * FROM activity WHERE ($2::timestamptz IS NULL OR (at,id)<($2,$3)) ORDER BY at DESC,id DESC LIMIT 21
)
SELECT jsonb_build_object(
 'rating_average',COALESCE((SELECT round(avg(rating),2)::text FROM verified),'0'),
 'review_count',(SELECT count(*) FROM verified),
 'completed_projects',(SELECT count(*) FROM review_eligibility WHERE seller_id=$1),
 'nfts_owned',(SELECT count(*) FROM portfolio_items WHERE profile_id=$1 AND kind='nft_owned'),
 'assets_registered',(SELECT count(*) FROM portfolio_items WHERE profile_id=$1 AND kind='asset_registered'),
 'linked_wallets',(SELECT count(*) FROM account_wallets WHERE account_id=$1),
 'totp_enabled',a.totp_enabled,
 'earnings',COALESCE((SELECT jsonb_agg(x) FROM (SELECT currency,sum(seller_net)::text AS amount FROM review_eligibility WHERE seller_id=$1 AND seller_net IS NOT NULL AND currency IS NOT NULL GROUP BY currency ORDER BY currency)x),'[]'::jsonb),
 'unknown_earnings',(SELECT count(*) FROM review_eligibility WHERE seller_id=$1 AND (currency IS NULL OR seller_net IS NULL)),
 'reputation_history',COALESCE((SELECT jsonb_agg(x ORDER BY at) FROM (SELECT * FROM trend ORDER BY at DESC LIMIT 90)x),'[]'::jsonb),
 'activities',COALESCE((SELECT jsonb_agg(page ORDER BY at DESC,id DESC) FROM page),'[]'::jsonb)
) FROM profiles p JOIN accounts a ON a.id=p.id WHERE p.id=$1 AND a.deleted_at IS NULL`

func (r *pgOverviewRepository) Get(ctx context.Context, id uuid.UUID, after *OverviewCursor) (*entity.ProfileOverview, error) {
	var at *time.Time
	cursorID := ""
	if after != nil {
		at = &after.At
		cursorID = after.ID
	}
	var raw []byte
	if err := r.db.QueryRow(ctx, overviewSQL, id, at, cursorID).Scan(&raw); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("repository.Overview.Get: %w", ErrNotFound)
		}
		return nil, fmt.Errorf("repository.Overview.Get: %w", err)
	}
	var result entity.ProfileOverview
	if err := json.Unmarshal(raw, &result); err != nil {
		return nil, fmt.Errorf("repository.Overview.Get: decode: %w", err)
	}
	return &result, nil
}
