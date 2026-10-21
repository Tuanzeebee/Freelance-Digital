package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// --- NDA acceptances and the access log. Both tables are append-only (a DB
// trigger rejects UPDATE and DELETE), so nothing here ever rewrites a row.

const hasNDAAcceptanceSQL = `SELECT EXISTS (SELECT 1 FROM job.nda_acceptances
	WHERE job_id = $1 AND account_id = $2 AND nda_hash = $3)`

// HasNDAAcceptance reports whether the account accepted exactly this NDA text (hash).
func (s *Store) HasNDAAcceptance(ctx context.Context, jobID, accountID uuid.UUID, hash []byte) (bool, error) {
	var ok bool
	if err := s.pool.QueryRow(ctx, hasNDAAcceptanceSQL, jobID, accountID, hash).Scan(&ok); err != nil {
		return false, fmt.Errorf("Store.HasNDAAcceptance: %w", err)
	}
	return ok, nil
}

// HasNDAAcceptance is Store.HasNDAAcceptance on the transaction's own connection,
// so a caller that holds a transaction does not need a second connection from the pool.
func (t *Tx) HasNDAAcceptance(ctx context.Context, jobID, accountID uuid.UUID, hash []byte) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, hasNDAAcceptanceSQL, jobID, accountID, hash).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasNDAAcceptance: %w", err)
	}
	return ok, nil
}

const selectNDAAcceptanceSQL = `SELECT job_id, account_id, nda_hash, accepted_at, coalesce(host(ip),''), user_agent
	FROM job.nda_acceptances WHERE job_id = $1 AND account_id = $2 AND nda_hash = $3`

// InsertNDAAcceptance records the acceptance and returns the stored row. Accepting
// the same text twice keeps the first row, so the second call returns the original
// accepted_at, IP and user agent. One statement: the insert and, when the row
// already existed, the read of it.
func (s *Store) InsertNDAAcceptance(ctx context.Context, a *entity.NDAAcceptance) (*entity.NDAAcceptance, error) {
	var out entity.NDAAcceptance
	err := s.pool.QueryRow(ctx, `WITH ins AS (
			INSERT INTO job.nda_acceptances (job_id, account_id, nda_hash, accepted_at, ip, user_agent)
			VALUES ($1,$2,$3,$4,nullif($5,'')::inet,$6) ON CONFLICT (job_id, account_id, nda_hash) DO NOTHING
			RETURNING job_id, account_id, nda_hash, accepted_at, ip, user_agent)
		SELECT job_id, account_id, nda_hash, accepted_at, coalesce(host(ip),''), user_agent FROM ins
		UNION ALL
		SELECT job_id, account_id, nda_hash, accepted_at, coalesce(host(ip),''), user_agent FROM job.nda_acceptances
			WHERE job_id = $1 AND account_id = $2 AND nda_hash = $3 AND NOT EXISTS (SELECT 1 FROM ins)`,
		a.JobID, a.AccountID, a.NDAHash, a.AcceptedAt, a.IP, a.UserAgent).
		Scan(&out.JobID, &out.AccountID, &out.NDAHash, &out.AcceptedAt, &out.IP, &out.UserAgent)
	if errors.Is(err, pgx.ErrNoRows) {
		// An identical insert in flight committed after this statement's snapshot began: ON CONFLICT
		// did nothing and the snapshot cannot see that row yet. A new statement can.
		err = s.pool.QueryRow(ctx, selectNDAAcceptanceSQL, a.JobID, a.AccountID, a.NDAHash).
			Scan(&out.JobID, &out.AccountID, &out.NDAHash, &out.AcceptedAt, &out.IP, &out.UserAgent)
	}
	if err != nil {
		return nil, fmt.Errorf("Store.InsertNDAAcceptance: %w", err)
	}
	return &out, nil
}

const logAccessSQL = `INSERT INTO job.access_log (id, job_id, account_id, attachment_id, action, content_hash, at, ip)
	SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::bytea, $7::timestamptz, nullif($8::text,'')::inet
	WHERE $9::interval <= interval '0' OR NOT EXISTS (
		SELECT 1 FROM job.access_log
		WHERE job_id = $2 AND account_id = $3 AND action = $5 AND at > $7 - $9::interval)`

// LogAccess appends an access entry. With dedupe > 0 it skips the insert when the
// same account already has an entry for the same job and action newer than
// e.At - dedupe (measured against e.At, never the DB clock).
// ponytail: check and insert are one statement but not serialised, so two
// simultaneous first views can both land; a duplicate row is harmless noise.
func (s *Store) LogAccess(ctx context.Context, e *entity.AccessEntry, dedupe time.Duration) error {
	if _, err := s.pool.Exec(ctx, logAccessSQL,
		e.ID, e.JobID, e.AccountID, e.AttachmentID, e.Action, e.ContentHash, e.At, e.IP, dedupe); err != nil {
		return fmt.Errorf("Store.LogAccess: %w", err)
	}
	return nil
}

// LogAccess is Store.LogAccess inside the transaction. A caller that holds a job row
// lock (LockJob) must use this one: the foreign key of access_log.job_id wants a
// share lock on that row, which a second connection would wait for forever.
func (t *Tx) LogAccess(ctx context.Context, e *entity.AccessEntry, dedupe time.Duration) error {
	if _, err := t.tx.Exec(ctx, logAccessSQL,
		e.ID, e.JobID, e.AccountID, e.AttachmentID, e.Action, e.ContentHash, e.At, e.IP, dedupe); err != nil {
		return fmt.Errorf("Tx.LogAccess: %w", err)
	}
	return nil
}

// AccessLog lists a job's access entries, newest first (keyset on (at, id)), of one action or of all ("").
func (s *Store) AccessLog(ctx context.Context, jobID uuid.UUID, action string, after *Cursor, limit int) ([]entity.AccessEntry, error) {
	at, id := after.args()
	rows, err := s.pool.Query(ctx, `SELECT id, job_id, account_id, attachment_id, action, content_hash, at, coalesce(host(ip),'')
		FROM job.access_log
		WHERE job_id = $1 AND ($2::timestamptz IS NULL OR (at, id) < ($2::timestamptz, $3::uuid)) AND ($5 = '' OR action = $5)
		ORDER BY at DESC, id DESC LIMIT $4`, jobID, at, id, limit, action)
	if err != nil {
		return nil, fmt.Errorf("Store.AccessLog: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (e entity.AccessEntry, err error) {
		err = r.Scan(&e.ID, &e.JobID, &e.AccountID, &e.AttachmentID, &e.Action, &e.ContentHash, &e.At, &e.IP)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.AccessLog: %w", err)
	}
	return out, nil
}
