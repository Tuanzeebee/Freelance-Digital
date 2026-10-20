package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// --- NDA versions (ADR-014). job.nda_versions is append-only like the acceptances:
// a DB trigger rejects UPDATE, DELETE and TRUNCATE, so nothing here rewrites a row.

// ErrNDAVersionTaken is a second version with the same number or the same text (hash)
// for one job: a concurrent insert won, or the content equals an earlier version.
var ErrNDAVersionTaken = errors.New("nda version taken")

const ndaVersionColumns = `job_id, version, mode, coalesce(template,''), coalesce(penalty_vnd,0), extra_terms,
	articles, file_id, hash, created_by, confirmed_at, coalesce(host(confirmed_ip),''), confirmed_user_agent, confirmation`

func scanNDAVersion(row pgx.Row) (*entity.NDAVersion, error) {
	var v entity.NDAVersion
	err := row.Scan(&v.JobID, &v.Version, &v.Mode, &v.Template, &v.PenaltyVND, &v.ExtraTerms,
		&v.Articles, &v.FileID, &v.Hash, &v.CreatedBy, &v.ConfirmedAt, &v.ConfirmedIP, &v.ConfirmedUA, &v.Confirmation)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &v, nil
}

// InsertNDAVersion stores a published NDA. A taken number or hash is ErrNDAVersionTaken.
func (t *Tx) InsertNDAVersion(ctx context.Context, v *entity.NDAVersion) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.nda_versions (job_id, version, mode, template, penalty_vnd, extra_terms,
			articles, file_id, hash, created_by, confirmed_at, confirmed_ip, confirmed_user_agent, confirmation)
		VALUES ($1,$2,$3,nullif($4,''),nullif($5::bigint,0),$6,$7,$8,$9,$10,$11,nullif($12,'')::inet,$13,$14)`,
		v.JobID, v.Version, v.Mode, v.Template, v.PenaltyVND, v.ExtraTerms, orEmptyArticles(v.Articles), v.FileID,
		v.Hash, v.CreatedBy, v.ConfirmedAt, v.ConfirmedIP, v.ConfirmedUA, v.Confirmation)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return fmt.Errorf("Tx.InsertNDAVersion: %w", ErrNDAVersionTaken)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertNDAVersion: %w", err)
	}
	return nil
}

// NDASignerIDs lists every account that signed any version of the job's NDA, once each.
func (t *Tx) NDASignerIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT DISTINCT account_id FROM job.nda_acceptances WHERE job_id = $1`, jobID)
	if err != nil {
		return nil, fmt.Errorf("Tx.NDASignerIDs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.NDASignerIDs: %w", err)
	}
	return ids, nil
}

// NDAVersion reads one version of a job's NDA.
func (s *Store) NDAVersion(ctx context.Context, jobID uuid.UUID, version int) (*entity.NDAVersion, error) {
	v, err := scanNDAVersion(s.pool.QueryRow(ctx, `SELECT `+ndaVersionColumns+` FROM job.nda_versions
		WHERE job_id = $1 AND version = $2`, jobID, version))
	if err != nil {
		return nil, fmt.Errorf("Store.NDAVersion: %w", err)
	}
	return v, nil
}

// NDAVersionByHash finds the version of a job whose text hashes to hash.
func (t *Tx) NDAVersionByHash(ctx context.Context, jobID uuid.UUID, hash []byte) (*entity.NDAVersion, error) {
	v, err := scanNDAVersion(t.tx.QueryRow(ctx, `SELECT `+ndaVersionColumns+` FROM job.nda_versions
		WHERE job_id = $1 AND hash = $2`, jobID, hash))
	if err != nil {
		return nil, fmt.Errorf("Tx.NDAVersionByHash: %w", err)
	}
	return v, nil
}

// SignedVersions lists the versions of a job's NDA the account accepted, oldest first.
func (s *Store) SignedVersions(ctx context.Context, jobID, accountID uuid.UUID) ([]int, error) {
	rows, err := s.pool.Query(ctx, `SELECT v.version FROM job.nda_acceptances a
		JOIN job.nda_versions v ON v.job_id = a.job_id AND v.hash = a.nda_hash
		WHERE a.job_id = $1 AND a.account_id = $2 ORDER BY v.version`, jobID, accountID)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedVersions: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return nil, fmt.Errorf("Store.SignedVersions: %w", err)
	}
	return out, nil
}

// hasCurrentNDAAcceptanceSQL compares the acceptance with the job's NDA hash as it is
// when the statement runs, not with a hash the caller read earlier: once a new version
// commits, an old signature stops counting for every later statement (C3).
const hasCurrentNDAAcceptanceSQL = `SELECT EXISTS (SELECT 1 FROM job.nda_acceptances a
	JOIN job.jobs j ON j.id = a.job_id AND a.nda_hash = j.nda_hash
	WHERE a.job_id = $1 AND a.account_id = $2)`

// HasCurrentNDAAcceptance reports whether the account accepted the job's current NDA.
func (s *Store) HasCurrentNDAAcceptance(ctx context.Context, jobID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := s.pool.QueryRow(ctx, hasCurrentNDAAcceptanceSQL, jobID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Store.HasCurrentNDAAcceptance: %w", err)
	}
	return ok, nil
}

// HasCurrentNDAAcceptance is Store.HasCurrentNDAAcceptance on the transaction's connection.
func (t *Tx) HasCurrentNDAAcceptance(ctx context.Context, jobID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, hasCurrentNDAAcceptanceSQL, jobID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasCurrentNDAAcceptance: %w", err)
	}
	return ok, nil
}

// NDAFileInUse reports whether a file is the PDF of a published NDA version or the
// current NDA choice of its job; such a file cannot be removed.
func (t *Tx) NDAFileInUse(ctx context.Context, id uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job.nda_versions WHERE file_id = $1)
		OR EXISTS (SELECT 1 FROM job.jobs WHERE nda_file_id = $1)`, id).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.NDAFileInUse: %w", err)
	}
	return ok, nil
}
