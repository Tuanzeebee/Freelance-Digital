// Package repository is job-service's only Postgres access (schema job).
// Hand-written pgx like dispute-service: the usecase never sees SQL.
package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// ErrNotFound is returned when a row does not exist (or is soft-deleted).
var ErrNotFound = errors.New("not found")

// Store opens transactions and serves non-transactional reads.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InTx runs fn inside one DB transaction; any error rolls everything back.
func (s *Store) InTx(ctx context.Context, fn func(*Tx) error) error {
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return fn(&Tx{tx: tx}) }); err != nil {
		return fmt.Errorf("repository.InTx: %w", err)
	}
	return nil
}

// Tx is a live transaction.
type Tx struct {
	tx pgx.Tx
}

// Cursor is a keyset position: the (time, id) of the last row of the previous
// page. A nil *Cursor means the first page.
type Cursor struct {
	At time.Time
	ID uuid.UUID
}

func (c *Cursor) args() (*time.Time, *uuid.UUID) {
	if c == nil {
		return nil, nil
	}
	return &c.At, &c.ID
}

// orEmpty keeps text[] NOT NULL columns and `&&` filters away from a NULL param
// (pgx encodes a nil slice as NULL).
func orEmpty(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// --- jobs

// Nullable columns read back as ""/0; Deadline is formatted by Postgres.
const jobColumns = `id, client_id, status, title, coalesce(category,''), coalesce(project_type,''), coalesce(level,''),
	skills, description, deliverables, target_audience, coalesce(figma_url,''), coalesce(budget_type,''),
	coalesce(budget_min_vnd,0), coalesce(budget_max_vnd,0), coalesce(duration_days,0),
	coalesce(to_char(deadline,'YYYY-MM-DD'),''), flags, flagged_at, coalesce(close_reason,''),
	published_at, closed_at, created_at, updated_at, deleted_at,
	visibility, summary, coalesce(nda_penalty_vnd,0), nda_extra_terms, coalesce(nda_template,''), nda_hash,
	coalesce(nda_mode,''), nda_articles, nda_file_id,
	coalesce((SELECT v.version FROM job.nda_versions v WHERE v.job_id = jobs.id AND v.hash = jobs.nda_hash), 0),
	CASE WHEN visibility = 'public' THEN logo_id END, coalesce(effort_days,0)`

func scanJob(row pgx.Row) (*entity.Job, error) {
	var j entity.Job
	err := row.Scan(&j.ID, &j.ClientID, &j.Status, &j.Title, &j.Category, &j.ProjectType, &j.Level,
		&j.Skills, &j.Description, &j.Deliverables, &j.TargetAudience, &j.FigmaURL, &j.BudgetType,
		&j.BudgetMinVND, &j.BudgetMaxVND, &j.DurationDays, &j.Deadline, &j.Flags, &j.FlaggedAt, &j.CloseReason,
		&j.PublishedAt, &j.ClosedAt, &j.CreatedAt, &j.UpdatedAt, &j.DeletedAt,
		&j.Visibility, &j.Summary, &j.NDAPenaltyVND, &j.NDAExtraTerms, &j.NDATemplate, &j.NDAHash,
		&j.NDAMode, &j.NDAArticles, &j.NDAFileID, &j.NDAVersion, &j.LogoID, &j.EffortDays)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &j, nil
}

// jobArgs maps an entity onto the columns InsertJob/SaveJob write: "" and 0 become NULL
// (the CHECK constraints reject them) via nullif in the SQL. Visibility is written as
// given: an empty one fails its CHECK instead of quietly becoming public.
func jobArgs(j *entity.Job) []any {
	return []any{j.ID, j.ClientID, j.Status, j.Title, j.Category, j.ProjectType, j.Level, orEmpty(j.Skills),
		j.Description, orEmpty(j.Deliverables), j.TargetAudience, j.FigmaURL, j.BudgetType, j.BudgetMinVND,
		j.BudgetMaxVND, j.DurationDays, j.Deadline, orEmpty(j.Flags), j.FlaggedAt, j.CloseReason, j.PublishedAt,
		j.ClosedAt, j.CreatedAt, j.UpdatedAt, j.DeletedAt,
		j.Visibility, j.Summary, j.NDAPenaltyVND, j.NDAExtraTerms, j.NDATemplate, j.NDAHash,
		j.NDAMode, orEmptyArticles(j.NDAArticles), j.NDAFileID, j.EffortDays}
}

// orEmptyArticles keeps the jsonb array columns away from a JSON null (pgx encodes a nil slice as null).
func orEmptyArticles(a []entity.NDAArticle) []entity.NDAArticle {
	if a == nil {
		return []entity.NDAArticle{}
	}
	return a
}

// InsertJob stores a new job.
func (t *Tx) InsertJob(ctx context.Context, j *entity.Job) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO job.jobs (id, client_id, status, title, category, project_type, level, skills, description,
			deliverables, target_audience, figma_url, budget_type, budget_min_vnd, budget_max_vnd, duration_days,
			deadline, flags, flagged_at, close_reason, published_at, closed_at, created_at, updated_at, deleted_at,
			visibility, summary, nda_penalty_vnd, nda_extra_terms, nda_template, nda_hash,
			nda_mode, nda_articles, nda_file_id, effort_days)
		VALUES ($1,$2,$3,$4,nullif($5,''),nullif($6,''),nullif($7,''),$8,$9,$10,$11,nullif($12,''),nullif($13,''),
			nullif($14::bigint,0),nullif($15::bigint,0),nullif($16::int,0),nullif($17,'')::date,$18,$19,
			nullif($20,''),$21,$22,$23,$24,$25,
			$26,$27,nullif($28::bigint,0),$29,nullif($30,''),$31,
			nullif($32,''),$33,$34,nullif($35::int,0))`, jobArgs(j)...)
	if err != nil {
		return fmt.Errorf("Tx.InsertJob: %w", err)
	}
	return nil
}

// LockJob reads a live (not soft-deleted) job FOR UPDATE.
func (t *Tx) LockJob(ctx context.Context, id uuid.UUID) (*entity.Job, error) {
	j, err := scanJob(t.tx.QueryRow(ctx, `SELECT `+jobColumns+` FROM job.jobs
		WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockJob: %w", err)
	}
	return j, nil
}

// SaveJob writes every mutable field of a job (soft delete included).
func (t *Tx) SaveJob(ctx context.Context, j *entity.Job) error {
	tag, err := t.tx.Exec(ctx, `
		UPDATE job.jobs SET client_id = $2, status = $3, title = $4, category = nullif($5,''),
			project_type = nullif($6,''), level = nullif($7,''), skills = $8, description = $9, deliverables = $10,
			target_audience = $11, figma_url = nullif($12,''), budget_type = nullif($13,''),
			budget_min_vnd = nullif($14::bigint,0), budget_max_vnd = nullif($15::bigint,0),
			duration_days = nullif($16::int,0), deadline = nullif($17,'')::date, flags = $18, flagged_at = $19,
			close_reason = nullif($20,''), published_at = $21, closed_at = $22, created_at = $23, updated_at = $24,
			deleted_at = $25, visibility = $26, summary = $27,
			nda_penalty_vnd = nullif($28::bigint,0), nda_extra_terms = $29, nda_template = nullif($30,''), nda_hash = $31,
			nda_mode = nullif($32,''), nda_articles = $33, nda_file_id = $34,
			effort_days = nullif($35::int,0)
		WHERE id = $1`, jobArgs(j)...)
	if err != nil {
		return fmt.Errorf("Tx.SaveJob: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveJob: %w", ErrNotFound)
	}
	return nil
}

// LockPosting serialises one account's posting checks (strike count, daily
// quota, insert) for the rest of the transaction.
func (t *Tx) LockPosting(ctx context.Context, accountID uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('job:create:' || $1::text))`, accountID.String()); err != nil {
		return fmt.Errorf("Tx.LockPosting: %w", err)
	}
	return nil
}

// CountJobsSince counts the jobs a client created after since. Soft-deleted
// jobs count too, so deleting does not hand the daily quota back.
// ponytail: no index covers deleted rows; add (client_id, created_at) if jobs grow.
func (t *Tx) CountJobsSince(ctx context.Context, clientID uuid.UUID, since time.Time) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.jobs WHERE client_id = $1 AND created_at > $2`,
		clientID, since).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountJobsSince: %w", err)
	}
	return n, nil
}

// CountStrikes counts the files an account uploaded since the cutoff that
// were rejected as malware ('infected') at upload time. A 'heuristic' verdict
// (encrypted, macros, scan limits) means "could not be checked", not malware,
// and is no strike (ruling 39). A re-scan runs only once the last scan is
// older than rescanAfter, so a verdict that late is a signature update, not a
// malicious upload, and does not count. Removed files still count; a verdict
// without a scan time counts (fail-safe). A file a moderator marked as a false
// positive (job.strike_reviews, D16b) does not count.
func (t *Tx) CountStrikes(ctx context.Context, accountID uuid.UUID, since time.Time, rescanAfter time.Duration) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.attachments
		WHERE uploaded_by = $1 AND reject_reason = 'infected' AND created_at > $2
			AND coalesce(scanned_at, created_at) < created_at + $3::interval
			AND NOT EXISTS (SELECT 1 FROM job.strike_reviews r WHERE r.attachment_id = attachments.id)`,
		accountID, since, rescanAfter).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountStrikes: %w", err)
	}
	return n, nil
}

// PendingAttachmentIDs lists the job's brief files still waiting for a scan verdict
// (the NDA file has its own check, NDA_FILE_SCANNING).
func (t *Tx) PendingAttachmentIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT id FROM job.attachments
		WHERE job_id = $1 AND scan_status = 'pending' AND deleted_at IS NULL AND purpose = 'brief' ORDER BY created_at, id`, jobID)
	if err != nil {
		return nil, fmt.Errorf("Tx.PendingAttachmentIDs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.PendingAttachmentIDs: %w", err)
	}
	return ids, nil
}

// JobByID reads a live job.
func (s *Store) JobByID(ctx context.Context, id uuid.UUID) (*entity.Job, error) {
	j, err := scanJob(s.pool.QueryRow(ctx, `SELECT `+jobColumns+` FROM job.jobs WHERE id = $1 AND deleted_at IS NULL`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.JobByID: %w", err)
	}
	return j, nil
}

func (s *Store) jobs(ctx context.Context, op, sql string, args ...any) ([]*entity.Job, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("Store.%s: %w", op, err)
	}
	js, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Job, error) { return scanJob(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.%s: %w", op, err)
	}
	return js, nil
}

// JobStats counts the client's live jobs by status, and the new proposals and pending invitations
// on the open ones, in one query.
func (s *Store) JobStats(ctx context.Context, clientID uuid.UUID) (entity.JobStats, error) {
	var st entity.JobStats
	err := s.pool.QueryRow(ctx, `
		WITH mine AS (SELECT id, status, visibility FROM job.jobs WHERE client_id = $1 AND deleted_at IS NULL)
		SELECT
			count(*) FILTER (WHERE status = 'draft'),
			count(*) FILTER (WHERE status = 'open'),
			count(*) FILTER (WHERE status = 'closed'),
			(SELECT count(*) FROM job.proposals p JOIN mine m ON m.id = p.job_id
				WHERE m.status = 'open' AND p.status = 'submitted' AND p.client_status = 'new'),
			(SELECT count(*) FROM job.invitations i JOIN mine m ON m.id = i.job_id
				WHERE m.status = 'open' AND i.status IN ('invited','viewed')),
			count(*) FILTER (WHERE status = 'open' AND visibility = 'nda')
		FROM mine`, clientID).Scan(&st.Draft, &st.Open, &st.Closed, &st.NewApplicants, &st.PendingInvitations, &st.NDAOpen)
	if err != nil {
		return st, fmt.Errorf("Store.JobStats: %w", err)
	}
	return st, nil
}

// MyJobs lists a client's live jobs, newest first, optionally of one status.
func (s *Store) MyJobs(ctx context.Context, clientID uuid.UUID, status string, after *Cursor, limit int) ([]*entity.Job, error) {
	at, id := after.args()
	return s.jobs(ctx, "MyJobs", `SELECT `+jobColumns+` FROM job.jobs
		WHERE client_id = $1 AND deleted_at IS NULL AND ($2 = '' OR status = $2)
			AND ($3::timestamptz IS NULL OR (created_at, id) < ($3::timestamptz, $4::uuid))
		ORDER BY created_at DESC, id DESC LIMIT $5`, clientID, status, at, id, limit)
}

// OpenQuery filters OpenJobs; empty fields match everything.
type OpenQuery struct {
	Category string
	Q        string   // case-insensitive substring of the title, taken literally
	Skills   []string // any of, compared case-insensitively
}

// escapeLike makes s a literal inside a LIKE pattern (backslash is Postgres' default escape).
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// OpenJobs lists open jobs, newest published first.
// ponytail: ILIKE scan, Meilisearch when job volume grows
// ponytail: seq scan over open jobs; add a lower() expression GIN index if listing gets slow
// OpenJobIDsOfClient lists a client's open jobs.
func (s *Store) OpenJobIDsOfClient(ctx context.Context, client uuid.UUID) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM job.jobs WHERE client_id = $1 AND status = 'open' AND deleted_at IS NULL`, client)
	if err != nil {
		return nil, fmt.Errorf("repository.OpenJobIDsOfClient: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("repository.OpenJobIDsOfClient: %w", err)
	}
	return ids, nil
}

func (s *Store) OpenJobs(ctx context.Context, q OpenQuery, after *Cursor, limit int) ([]*entity.Job, error) {
	at, id := after.args()
	return s.jobs(ctx, "OpenJobs", `SELECT `+jobColumns+` FROM job.jobs
		WHERE status = 'open' AND deleted_at IS NULL AND ($1 = '' OR category = $1)
			AND ($2 = '' OR title ILIKE '%'||$2||'%')
			AND (cardinality($3::text[]) = 0 OR EXISTS (
				SELECT 1 FROM unnest(skills) s WHERE lower(s) = ANY(ARRAY(SELECT lower(x) FROM unnest($3::text[]) x))))
			AND ($4::timestamptz IS NULL OR (published_at, id) < ($4::timestamptz, $5::uuid))
		ORDER BY published_at DESC, id DESC LIMIT $6`,
		q.Category, escapeLike(q.Q), orEmpty(q.Skills), at, id, limit)
}

// FlaggedJobs lists open jobs carrying a risk flag, oldest flag first. A mark
// left behind once an edit removed every flag does not count.
func (s *Store) FlaggedJobs(ctx context.Context, after *Cursor, limit int) ([]*entity.Job, error) {
	at, id := after.args()
	return s.jobs(ctx, "FlaggedJobs", `SELECT `+jobColumns+` FROM job.jobs
		WHERE status = 'open' AND deleted_at IS NULL AND flagged_at IS NOT NULL AND cardinality(flags) > 0
			AND ($1::timestamptz IS NULL OR (flagged_at, id) > ($1::timestamptz, $2::uuid))
		ORDER BY flagged_at, id LIMIT $3`, at, id, limit)
}

// --- attachments

const attachmentColumns = `id, job_id, uploaded_by, filename, size_bytes, content_hash, coalesce(mime_type,''),
	scan_status, coalesce(reject_reason,''), storage_key, scanned_at, created_at, deleted_at, purpose,
	coalesce(moderation,''), moderation_requested_at, contract_id, coalesce(milestone_seq,0), delivery_id,
	object_purged_at IS NOT NULL`

func scanAttachment(row pgx.Row) (entity.Attachment, error) {
	var a entity.Attachment
	err := row.Scan(&a.ID, &a.JobID, &a.UploadedBy, &a.Filename, &a.SizeBytes, &a.ContentHash, &a.MimeType,
		&a.ScanStatus, &a.RejectReason, &a.StorageKey, &a.ScannedAt, &a.CreatedAt, &a.DeletedAt, &a.Purpose,
		&a.Moderation, &a.ModerationRequestedAt, &a.ContractID, &a.MilestoneSeq, &a.DeliveryID, &a.Expired)
	return a, err
}

// AttachmentsFor returns the not-removed brief files of the given jobs, oldest first,
// grouped by job. cleanOnly hides everything but clean files that are not images or are
// approved images (ADR-035). An NDA file (purpose 'nda') and a logo are never listed with the brief.
func (s *Store) AttachmentsFor(ctx context.Context, jobIDs []uuid.UUID, cleanOnly bool) (map[uuid.UUID][]entity.Attachment, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE job_id = ANY($1) AND deleted_at IS NULL AND purpose = 'brief' AND (NOT $2::boolean OR (scan_status = 'clean' AND (moderation IS NULL OR moderation = 'approved')))
		ORDER BY created_at, id`, jobIDs, cleanOnly)
	if err != nil {
		return nil, fmt.Errorf("Store.AttachmentsFor: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Attachment, error) { return scanAttachment(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.AttachmentsFor: %w", err)
	}
	out := make(map[uuid.UUID][]entity.Attachment, len(jobIDs))
	for _, a := range as {
		out[a.JobID] = append(out[a.JobID], a)
	}
	return out, nil
}
