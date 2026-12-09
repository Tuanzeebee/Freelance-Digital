package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// Violation reports, freeze facts and the projections they rely on (Phase 5).

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func isReporter(ctx context.Context, q querier, caseID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM dispute.violation_reports
		WHERE case_id = $1 AND reporter_id = $2)`, caseID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("isReporter: %w", err)
	}
	return ok, nil
}

// IsReporter reports whether an account filed a report merged into the case.
func (t *Tx) IsReporter(ctx context.Context, caseID, accountID uuid.UUID) (bool, error) {
	return isReporter(ctx, t.tx, caseID, accountID)
}

// IsReporter reports whether an account filed a report merged into the case.
func (s *Store) IsReporter(ctx context.Context, caseID, accountID uuid.UUID) (bool, error) {
	return isReporter(ctx, s.pool, caseID, accountID)
}

// --- projections (ADR-006 Q1: events only)

// UpsertAsset records an asset's seller from asset.listed / asset.delisted.
func (s *Store) UpsertAsset(ctx context.Context, assetID, sellerID uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO dispute.assets (asset_id, seller_id) VALUES ($1,$2)
		ON CONFLICT (asset_id) DO UPDATE SET seller_id = excluded.seller_id, updated_at = now()`, assetID, sellerID); err != nil {
		return fmt.Errorf("Store.UpsertAsset: %w", err)
	}
	return nil
}

// AssetSeller is the seller of a known asset (ErrNotFound: never listed).
func (s *Store) AssetSeller(ctx context.Context, assetID uuid.UUID) (uuid.UUID, error) {
	return assetSeller(ctx, s.pool, assetID)
}

// AssetSeller is Store.AssetSeller on the transaction's own connection.
func (t *Tx) AssetSeller(ctx context.Context, assetID uuid.UUID) (uuid.UUID, error) {
	return assetSeller(ctx, t.tx, assetID)
}

func assetSeller(ctx context.Context, q querier, assetID uuid.UUID) (uuid.UUID, error) {
	var seller uuid.UUID
	err := q.QueryRow(ctx, `SELECT seller_id FROM dispute.assets WHERE asset_id = $1`, assetID).Scan(&seller)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, fmt.Errorf("repository.assetSeller: %w", ErrNotFound)
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("repository.assetSeller: %w", err)
	}
	return seller, nil
}

// UpsertKYC records a KYC review from profile.kyc_reviewed; an older review
// arriving late never overwrites a newer one.
func (s *Store) UpsertKYC(ctx context.Context, accountID uuid.UUID, verified bool, at time.Time) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO dispute.kyc_accounts (account_id, verified, reviewed_at) VALUES ($1,$2,$3)
		ON CONFLICT (account_id) DO UPDATE SET verified = excluded.verified, reviewed_at = excluded.reviewed_at
		WHERE dispute.kyc_accounts.reviewed_at < excluded.reviewed_at`, accountID, verified, at); err != nil {
		return fmt.Errorf("Store.UpsertKYC: %w", err)
	}
	return nil
}

// HasOpenDisputeAsBuyer: the account has an open order dispute on the asset
// (it must use that channel, not a report — spec §7.2).
func (s *Store) HasOpenDisputeAsBuyer(ctx context.Context, assetID, buyerID uuid.UUID) (bool, error) {
	var ok bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM dispute.cases WHERE asset_id = $1 AND buyer_id = $2
		AND kind IN ('order_dispute','post_release') AND status NOT IN ('CLOSED','FINAL','WITHDRAWN'))`, assetID, buyerID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Store.HasOpenDisputeAsBuyer: %w", err)
	}
	return ok, nil
}

// --- reports

const reportColumns = `id, case_id, asset_id, reporter_id, reporter_email_hash, reporter_email_enc, email_verified_at,
	ip_hash, verify_token_hash, verify_expires_at, claim_type, is_rights_holder, coalesce(original_url,''), statement,
	bad_faith_at, created_at`

func scanReport(row pgx.Row) (*entity.Report, error) {
	var r entity.Report
	err := row.Scan(&r.ID, &r.CaseID, &r.AssetID, &r.ReporterID, &r.EmailHash, &r.EmailSealed, &r.EmailVerifiedAt,
		&r.IPHash, &r.VerifyTokenHash, &r.VerifyExpiresAt, &r.ClaimType, &r.IsRightsHolder, &r.OriginalURL, &r.Statement,
		&r.BadFaithAt, &r.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &r, err
}

// InsertReport stores a report (CaseID nil until triage).
func (t *Tx) InsertReport(ctx context.Context, r *entity.Report) error {
	if _, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.violation_reports (id, case_id, asset_id, reporter_id, reporter_email_hash, reporter_email_enc,
			email_verified_at, ip_hash, verify_token_hash, verify_expires_at, claim_type, is_rights_holder, original_url,
			statement, good_faith_ack, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,nullif($13,''),$14,true,$15)`,
		r.ID, r.CaseID, r.AssetID, r.ReporterID, r.EmailHash, r.EmailSealed, r.EmailVerifiedAt, r.IPHash,
		r.VerifyTokenHash, r.VerifyExpiresAt, r.ClaimType, r.IsRightsHolder, r.OriginalURL, r.Statement, r.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertReport: %w", err)
	}
	return nil
}

// LockReportByToken reads the unverified report behind an email link FOR UPDATE.
func (t *Tx) LockReportByToken(ctx context.Context, tokenHash []byte) (*entity.Report, error) {
	r, err := scanReport(t.tx.QueryRow(ctx, `SELECT `+reportColumns+` FROM dispute.violation_reports
		WHERE verify_token_hash = $1 FOR UPDATE`, tokenHash))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockReportByToken: %w", err)
	}
	return r, nil
}

// AttachReport links a report to its case; a verified email burns the link.
func (t *Tx) AttachReport(ctx context.Context, reportID, caseID uuid.UUID, verifiedAt *time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE dispute.violation_reports SET case_id = $2,
			email_verified_at = coalesce($3, email_verified_at),
			verify_token_hash = CASE WHEN $3::timestamptz IS NULL THEN verify_token_hash END,
			verify_expires_at = CASE WHEN $3::timestamptz IS NULL THEN verify_expires_at END
		WHERE id = $1`, reportID, caseID, verifiedAt); err != nil {
		return fmt.Errorf("Tx.AttachReport: %w", err)
	}
	return nil
}

// LockAsset serialises triage per asset: two first reports for one asset
// must not both create a case.
func (t *Tx) LockAsset(ctx context.Context, assetID uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 6))`, assetID); err != nil {
		return fmt.Errorf("Tx.LockAsset: %w", err)
	}
	return nil
}

// LockOpenViolation reads the asset's open violation case FOR UPDATE.
func (t *Tx) LockOpenViolation(ctx context.Context, assetID uuid.UUID) (*entity.Case, error) {
	c, err := scanCase(t.tx.QueryRow(ctx, `SELECT `+caseColumns+` FROM dispute.cases
		WHERE asset_id = $1 AND kind = 'violation' AND status NOT IN ('REJECTED','CLOSED','FINAL') FOR UPDATE`, assetID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockOpenViolation: %w", err)
	}
	return c, nil
}

// Reports lists a case's reports, oldest first.
func (s *Store) Reports(ctx context.Context, caseID uuid.UUID) ([]*entity.Report, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+reportColumns+` FROM dispute.violation_reports
		WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Reports: %w", err)
	}
	rs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Report, error) { return scanReport(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.Reports: %w", err)
	}
	return rs, nil
}

// HasRegisteredReporter: someone with an account reported this case (only
// they can be asked for more information; guests have no inbox here).
func (t *Tx) HasRegisteredReporter(ctx context.Context, caseID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM dispute.violation_reports
		WHERE case_id = $1 AND reporter_id IS NOT NULL)`, caseID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasRegisteredReporter: %w", err)
	}
	return ok, nil
}

// MarkBadFaith flags reports of the case as made in bad faith and returns
// them; ids that are not reports of this case are ignored.
func (t *Tx) MarkBadFaith(ctx context.Context, caseID uuid.UUID, ids []uuid.UUID, at time.Time) ([]*entity.Report, error) {
	rows, err := t.tx.Query(ctx, `UPDATE dispute.violation_reports SET bad_faith_at = coalesce(bad_faith_at, $3)
		WHERE case_id = $1 AND id = ANY($2) RETURNING `+reportColumns, caseID, ids, at)
	if err != nil {
		return nil, fmt.Errorf("Tx.MarkBadFaith: %w", err)
	}
	rs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Report, error) { return scanReport(r) })
	if err != nil {
		return nil, fmt.Errorf("Tx.MarkBadFaith: %w", err)
	}
	return rs, nil
}

// Strike is one penalty row (table dispute.strikes); AccountID or EmailHash.
type Strike struct {
	AccountID *uuid.UUID
	EmailHash []byte
	Subject   string
	CaseID    uuid.UUID
	Severity  int
	ExpiresAt time.Time
}

// InsertStrike records a strike once per (who, case, subject): a retried
// decision never doubles it.
func (t *Tx) InsertStrike(ctx context.Context, s Strike) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO dispute.strikes (id, account_id, email_hash, subject, case_id, severity, expires_at)
		VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
		s.AccountID, s.EmailHash, s.Subject, s.CaseID, s.Severity, s.ExpiresAt); err != nil {
		return fmt.Errorf("Tx.InsertStrike: %w", err)
	}
	return nil
}

// ActiveStrikeSeverity sums an account's unexpired, unrevoked strikes of a subject.
func (t *Tx) ActiveStrikeSeverity(ctx context.Context, accountID uuid.UUID, subject string, now time.Time) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT coalesce(sum(severity), 0) FROM dispute.strikes
		WHERE account_id = $1 AND subject = $2 AND revoked_at IS NULL AND expires_at > $3`, accountID, subject, now).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.ActiveStrikeSeverity: %w", err)
	}
	return n, nil
}

// FreezeInputs are the facts the freeze policy reads (spec §7.1). Reports of
// reporters with 3+ active bad-faith strikes do not count (spec §7.2).
type FreezeInputs struct {
	MalwareConfirmed   bool
	RightsHolderKYC    bool
	MaxSimilarity      float64
	IndependentReports int
}

// FreezeInputs gathers the freeze facts of a case at now.
func (t *Tx) FreezeInputs(ctx context.Context, caseID uuid.UUID, now time.Time) (*FreezeInputs, error) {
	var f FreezeInputs
	err := t.tx.QueryRow(ctx, `
		WITH good AS (
			SELECT r.reporter_id, r.reporter_email_hash, r.ip_hash, r.is_rights_holder
			FROM dispute.violation_reports r
			WHERE r.case_id = $1 AND (SELECT count(*) FROM dispute.strikes s
				WHERE s.subject = 'reporter_bad_faith' AND s.revoked_at IS NULL AND s.expires_at > $2
					AND (s.account_id = r.reporter_id OR s.email_hash = r.reporter_email_hash)) < 3)
		SELECT
			EXISTS (SELECT 1 FROM dispute.analyses a WHERE a.case_id = $1 AND a.source = 'deterministic_rules'
				AND (a.findings->>'scan_ok')::boolean AND (a.findings->>'malware')::boolean),
			EXISTS (SELECT 1 FROM good g JOIN dispute.kyc_accounts k ON k.account_id = g.reporter_id
				WHERE k.verified AND g.is_rights_holder),
			coalesce((SELECT max((a.findings->>'similarity')::float8) FROM dispute.analyses a
				WHERE a.case_id = $1 AND a.source = 'ai' AND jsonb_typeof(a.findings->'similarity') = 'number'), 0),
			least((SELECT count(DISTINCT coalesce(g.reporter_id::text, encode(g.reporter_email_hash, 'hex'))) FROM good g),
				(SELECT count(DISTINCT g.ip_hash) FROM good g))`, caseID, now).
		Scan(&f.MalwareConfirmed, &f.RightsHolderKYC, &f.MaxSimilarity, &f.IndependentReports)
	if err != nil {
		return nil, fmt.Errorf("Tx.FreezeInputs: %w", err)
	}
	return &f, nil
}

// DueFreezes lists cases in statuses whose freeze ran out.
func (s *Store) DueFreezes(ctx context.Context, statuses []string, now time.Time, limit int) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT case_no FROM dispute.cases
		WHERE frozen_until <= $2 AND status = ANY($1) ORDER BY frozen_until LIMIT $3`, statuses, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.DueFreezes: %w", err)
	}
	nos, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("Store.DueFreezes: %w", err)
	}
	return nos, nil
}
