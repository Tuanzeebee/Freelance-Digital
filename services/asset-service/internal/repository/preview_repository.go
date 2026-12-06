package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// ErrPreviewExists: the asset already has a live preview of that strategy (409).
var ErrPreviewExists = errors.New("repository: a live preview of this strategy exists")

// PreviewRepository holds the PE-1 Part C tables (migration 0019). SQL by hand, like
// EvidenceRepository. Every change is a compare-and-set on (status, attempt).
type PreviewRepository interface {
	// Create stores a new preview and its events in one transaction; ErrPreviewExists when a
	// live preview of the same strategy exists.
	Create(ctx context.Context, p *entity.Preview, events ...OutboxEvent) error
	// Get returns the preview with the pages of its current attempt and its candidates.
	Get(ctx context.Context, id uuid.UUID) (*entity.Preview, error)
	// ListByAsset returns the asset's previews, oldest first, with pages and candidates.
	ListByAsset(ctx context.Context, assetID uuid.UUID) ([]*entity.Preview, error)
	// CountCreatedSince counts the previews an owner requested since a time (daily quota).
	CountCreatedSince(ctx context.Context, owner uuid.UUID, since time.Time) (int, error)
	// Move applies m when the preview is in one of m.From with m.Attempt; false otherwise.
	Move(ctx context.Context, m PreviewMove) (bool, error)

	// DecidePage records one moderation verdict (pending → status) under a lock on the preview,
	// when it is MODERATING at attempt. When no page is left pending, finish(pages) says where the
	// preview goes, in the same transaction. false when nothing changed.
	DecidePage(ctx context.Context, previewID uuid.UUID, attempt int, pageID uuid.UUID, status string, finish func([]entity.PreviewPage) PreviewFinish) (bool, error)
	// RequeuePages stamps now on up to limit pending pages of MODERATING previews asked before
	// olderThan and queues msg(page) for each, in one transaction; returns how many.
	RequeuePages(ctx context.Context, olderThan, now time.Time, limit int, msg func(PendingPage) (OutboxEvent, error)) (int, error)
	// Stale lists previews in one of statuses not updated since before.
	Stale(ctx context.Context, statuses []string, before time.Time, limit int) ([]*entity.Preview, error)
	// Touch marks a preview updated now and queues events (sweep re-queue), when still in status
	// at attempt.
	Touch(ctx context.Context, id uuid.UUID, status string, attempt int, events ...OutboxEvent) (bool, error)
	// PurgeJobs lists previews with objects to delete: older attempts, or all of a FAILED or
	// DISABLED preview or of a deleted asset.
	PurgeJobs(ctx context.Context, limit int) ([]PreviewPurge, error)
	// MarkPurged records that objects of attempts below `below` are gone.
	MarkPurged(ctx context.Context, id uuid.UUID, below int) error
	// DeleteViewsBefore removes view log rows older than t (D-17 C-2: 90 days).
	DeleteViewsBefore(ctx context.Context, t time.Time) (int64, error)

	// Publish marks a READY preview at attempt published with what the public will get, and
	// queues events, in one transaction. It spends auto_publish: a later READY never republishes.
	Publish(ctx context.Context, id uuid.UUID, attempt int, labels string, publicGraph []byte, previewHash string, events ...OutboxEvent) (bool, error)
	// Unpublish hides a published preview; false when it was not published.
	Unpublish(ctx context.Context, id uuid.UUID) (bool, error)
	// Disable is a moderator's stop: any live preview becomes DISABLED with who, when and why.
	Disable(ctx context.Context, id, by uuid.UUID, reason string) (bool, error)
	// AddView logs who opened a preview: an account or a random guest session, never an IP.
	AddView(ctx context.Context, previewID uuid.UUID, account, guest *uuid.UUID) error
	// AddSiteView logs a signed-in request for a site session and its outcome (opened,
	// refused_quota, refused_flag; R-10).
	AddSiteView(ctx context.Context, previewID, account uuid.UUID, outcome string) error
	// CountSiteSessions counts the site sessions an account opened since a time (daily quota).
	CountSiteSessions(ctx context.Context, account uuid.UUID, since time.Time) (int, error)
}

// PreviewFinish is where a preview goes once its last page is moderated.
type PreviewFinish struct{ To, ErrorCode, OutputHash string }

// PendingPage is a page waiting for its verdict.
type PendingPage struct {
	PreviewID uuid.UUID
	Page      entity.PreviewPage
}

// PreviewPurge names the attempts whose objects can go: From..To inclusive.
type PreviewPurge struct {
	ID       uuid.UUID
	From, To int
	All      bool // FAILED, DISABLED or asset deleted: nothing of it may be served again
}

// PreviewMove is one compare-and-set on a preview. Zero values leave a column unchanged.
type PreviewMove struct {
	ID          uuid.UUID
	From        []string
	Attempt     int // expected current attempt
	To          string
	NextAttempt bool     // claim: attempt + 1
	Selection   []string // nil = unchanged
	ErrorCode   string   // with To = FAILED
	ErrorDetail string
	Skipped     map[string]int             // nil = unchanged
	Candidates  *[]entity.PreviewCandidate // non-nil = replace them
	Pages       []entity.PreviewPage       // added under the new attempt
	Graph       []byte                     // nil = unchanged
	OutputHash  string                     // "" = unchanged
	Source      *entity.PreviewPage        // workflow, pdf: SourceSHA256 + SourceSize of the selected file
	// RendererBuild: build of the renderer(s) of the pages ("" = unchanged).
	RendererBuild string
	// Intermediate: office, SourceSHA256 + SourceSize of the PDF between the two renderers.
	Intermediate *entity.PreviewPage
	Events       []OutboxEvent
}

type pgPreviewRepository struct{ pool *pgxpool.Pool }

// NewPreviewRepository returns the Postgres PreviewRepository.
func NewPreviewRepository(pool *pgxpool.Pool) PreviewRepository {
	return &pgPreviewRepository{pool: pool}
}

const previewCols = `id, asset_id, content_hash, bundle_version, strategy, status, attempt, error_code, error_detail,
  selection, skipped, labels, graph, public_graph, output_hash, preview_hash, published, published_at, rendered_at,
  source_sha256, source_size, purged_below, requested_by, disabled_by, disabled_at, disabled_reason, created_at, updated_at,
  renderer_build, intermediate_sha256, intermediate_size, site_root, consent_version, consent_at, publication, auto_publish`

func scanPreview(row pgx.Row) (*entity.Preview, error) {
	var p entity.Preview
	var graph, public, output, previewHash, sourceSHA, midSHA, siteRoot, consent *string
	var sourceSize, midSize *int64
	err := row.Scan(&p.ID, &p.AssetID, &p.ContentHash, &p.BundleVersion, &p.Strategy, &p.Status, &p.Attempt, &p.ErrorCode,
		&p.ErrorDetail, &p.Selection, &p.Skipped, &p.Labels, &graph, &public, &output, &previewHash, &p.Published, &p.PublishedAt,
		&p.RenderedAt, &sourceSHA, &sourceSize, &p.PurgedBelow, &p.RequestedBy, &p.DisabledBy, &p.DisabledAt, &p.DisabledReason, &p.CreatedAt, &p.UpdatedAt,
		&p.RendererBuild, &midSHA, &midSize, &siteRoot, &consent, &p.ConsentAt, &p.Publication, &p.AutoPublish)
	if err != nil {
		return nil, err
	}
	if siteRoot != nil && consent != nil {
		p.SiteRoot, p.ConsentVersion = *siteRoot, *consent
	}
	if midSHA != nil && midSize != nil {
		p.IntermediateSHA256, p.IntermediateSize = *midSHA, *midSize
	}
	if graph != nil {
		p.Graph = []byte(*graph)
	}
	if public != nil {
		p.PublicGraph = []byte(*public)
	}
	if output != nil {
		p.OutputHash = *output
	}
	if previewHash != nil {
		p.PreviewHash = *previewHash
	}
	if sourceSHA != nil {
		p.SourceSHA256 = *sourceSHA
	}
	if sourceSize != nil {
		p.SourceSize = *sourceSize
	}
	return &p, nil
}

func (r *pgPreviewRepository) Create(ctx context.Context, p *entity.Preview, events ...OutboxEvent) error {
	if p.Labels == "" {
		p.Labels = entity.LabelsNames
	}
	if p.Selection == nil {
		p.Selection = []string{}
	}
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `INSERT INTO asset_previews (id, asset_id, content_hash, bundle_version, strategy, status, attempt,
		    selection, labels, requested_by, disabled_by, disabled_at, disabled_reason, site_root, consent_version, consent_at, auto_publish)
		  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NULLIF($14,''),NULLIF($15,''),$16,$17) RETURNING created_at, updated_at`,
			p.ID, p.AssetID, p.ContentHash, p.BundleVersion, p.Strategy, p.Status, p.Attempt, p.Selection, p.Labels,
			p.RequestedBy, p.DisabledBy, p.DisabledAt, p.DisabledReason, p.SiteRoot, p.ConsentVersion, p.ConsentAt, p.AutoPublish).Scan(&p.CreatedAt, &p.UpdatedAt)
		if err != nil {
			return err
		}
		return insertEvents(ctx, sqlcdb.New(tx), events)
	})
	if isUniqueViolation(err, "uq_asset_previews_live") {
		return ErrPreviewExists
	}
	if err != nil {
		return fmt.Errorf("pgPreviewRepository.Create: %w", err)
	}
	return nil
}

func (r *pgPreviewRepository) Get(ctx context.Context, id uuid.UUID) (*entity.Preview, error) {
	p, err := scanPreview(r.pool.QueryRow(ctx, `SELECT `+previewCols+` FROM asset_previews WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.Get: %w", err)
	}
	if err := r.loadChildren(ctx, []*entity.Preview{p}); err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.Get: %w", err)
	}
	return p, nil
}

func (r *pgPreviewRepository) ListByAsset(ctx context.Context, assetID uuid.UUID) ([]*entity.Preview, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+previewCols+` FROM asset_previews WHERE asset_id = $1 ORDER BY created_at, id`, assetID)
	if err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.ListByAsset: %w", err)
	}
	defer rows.Close()
	var out []*entity.Preview
	for rows.Next() {
		p, err := scanPreview(rows)
		if err != nil {
			return nil, fmt.Errorf("pgPreviewRepository.ListByAsset: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.ListByAsset: %w", err)
	}
	if err := r.loadChildren(ctx, out); err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.ListByAsset: %w", err)
	}
	return out, nil
}

// loadChildren fills Pages (current attempt only) and Candidates.
func (r *pgPreviewRepository) loadChildren(ctx context.Context, ps []*entity.Preview) error {
	if len(ps) == 0 {
		return nil
	}
	byID := make(map[uuid.UUID]*entity.Preview, len(ps))
	ids := make([]uuid.UUID, len(ps))
	for i, p := range ps {
		byID[p.ID], ids[i] = p, p.ID
	}
	rows, err := r.pool.Query(ctx, `SELECT g.preview_id, g.id, g.attempt, g.n, g.source_path, g.source_size, g.source_sha256, g.w, g.h,
	    g.status, g.requested_at, g.thumb_sha256, g.lg_sha256
	  FROM preview_pages g JOIN asset_previews p ON p.id = g.preview_id AND p.attempt = g.attempt
	  WHERE g.preview_id = ANY($1) ORDER BY g.preview_id, g.n`, ids)
	if err != nil {
		return err
	}
	for rows.Next() {
		var pid uuid.UUID
		var g entity.PreviewPage
		if err := rows.Scan(&pid, &g.ID, &g.Attempt, &g.N, &g.SourcePath, &g.SourceSize, &g.SourceSHA256, &g.W, &g.H, &g.Status,
			&g.RequestedAt, &g.ThumbSHA256, &g.LgSHA256); err != nil {
			rows.Close()
			return err
		}
		byID[pid].Pages = append(byID[pid].Pages, g)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	rows, err = r.pool.Query(ctx, `SELECT preview_id, k, source_path, w, h FROM preview_candidates WHERE preview_id = ANY($1) ORDER BY preview_id, k`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var pid uuid.UUID
		var c entity.PreviewCandidate
		if err := rows.Scan(&pid, &c.K, &c.SourcePath, &c.W, &c.H); err != nil {
			return err
		}
		byID[pid].Candidates = append(byID[pid].Candidates, c)
	}
	return rows.Err()
}

func (r *pgPreviewRepository) CountCreatedSince(ctx context.Context, owner uuid.UUID, since time.Time) (int, error) {
	var n int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM asset_previews WHERE requested_by = $1 AND created_at >= $2`, owner, since).Scan(&n); err != nil {
		return 0, fmt.Errorf("pgPreviewRepository.CountCreatedSince: %w", err)
	}
	return n, nil
}

func (r *pgPreviewRepository) Move(ctx context.Context, m PreviewMove) (bool, error) {
	for _, from := range m.From {
		if !entity.PreviewMoveAllowed(from, m.To) {
			return false, fmt.Errorf("pgPreviewRepository.Move: %s -> %s: %w", from, m.To, ErrStaleState)
		}
	}
	var graph *string
	if m.Graph != nil {
		g := string(m.Graph)
		graph = &g
	}
	var output *string
	if m.OutputHash != "" {
		output = &m.OutputHash
	}
	var srcSHA, midSHA *string
	var srcSize, midSize *int64
	if m.Source != nil {
		srcSHA, srcSize = &m.Source.SourceSHA256, &m.Source.SourceSize
	}
	if m.Intermediate != nil {
		midSHA, midSize = &m.Intermediate.SourceSHA256, &m.Intermediate.SourceSize
	}
	moved := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var attempt int
		err := tx.QueryRow(ctx, `UPDATE asset_previews SET status = $4,
		    attempt = attempt + CASE WHEN $5 THEN 1 ELSE 0 END,
		    selection = COALESCE($6, selection),
		    error_code = CASE WHEN $4 = 'FAILED' THEN $7 ELSE error_code END,
		    error_detail = CASE WHEN $4 = 'FAILED' THEN $8 ELSE error_detail END,
		    published = CASE WHEN $4 IN ('FAILED','DISABLED') THEN FALSE ELSE published END,
		    skipped = COALESCE($9, skipped),
		    graph = COALESCE($10, graph),
		    output_hash = COALESCE($11, output_hash),
		    source_sha256 = COALESCE($12, source_sha256),
		    source_size = COALESCE($13, source_size),
		    renderer_build = COALESCE(NULLIF($14, ''), renderer_build),
		    intermediate_sha256 = COALESCE($15, intermediate_sha256),
		    intermediate_size = COALESCE($16, intermediate_size),
		    rendered_at = CASE WHEN status = 'RENDERING' AND $4 IN ('MODERATING','READY') THEN NOW() ELSE rendered_at END,
		    updated_at = NOW()
		  WHERE id = $1 AND status = ANY($2) AND attempt = $3 RETURNING attempt`,
			m.ID, m.From, m.Attempt, m.To, m.NextAttempt, m.Selection, m.ErrorCode, truncate(m.ErrorDetail, 2000),
			m.Skipped, graph, output, srcSHA, srcSize, m.RendererBuild, midSHA, midSize).Scan(&attempt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		moved = true
		if m.Candidates != nil {
			if _, err := tx.Exec(ctx, `DELETE FROM preview_candidates WHERE preview_id = $1`, m.ID); err != nil {
				return err
			}
			for _, c := range *m.Candidates {
				if _, err := tx.Exec(ctx, `INSERT INTO preview_candidates (preview_id, k, source_path, w, h) VALUES ($1,$2,$3,$4,$5)`,
					m.ID, c.K, c.SourcePath, c.W, c.H); err != nil {
					return err
				}
			}
		}
		for _, g := range m.Pages {
			if _, err := tx.Exec(ctx, `INSERT INTO preview_pages (id, preview_id, attempt, n, source_path, source_size, source_sha256, w, h,
			    status, requested_at, thumb_sha256, lg_sha256) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
				g.ID, m.ID, attempt, g.N, g.SourcePath, g.SourceSize, g.SourceSHA256, g.W, g.H, g.Status, g.RequestedAt,
				g.ThumbSHA256, g.LgSHA256); err != nil {
				return err
			}
		}
		return insertEvents(ctx, sqlcdb.New(tx), m.Events)
	})
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.Move: %w", err)
	}
	return moved, nil
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

func (r *pgPreviewRepository) DecidePage(ctx context.Context, previewID uuid.UUID, attempt int, pageID uuid.UUID, status string,
	finish func([]entity.PreviewPage) PreviewFinish) (bool, error) {
	changed := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var cur string
		var curAttempt int
		err := tx.QueryRow(ctx, `SELECT status, attempt FROM asset_previews WHERE id = $1 FOR UPDATE`, previewID).Scan(&cur, &curAttempt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if cur != entity.PreviewModerating || curAttempt != attempt {
			return nil
		}
		tag, err := tx.Exec(ctx, `UPDATE preview_pages SET status = $4 WHERE id = $1 AND preview_id = $2 AND attempt = $3 AND status = 'pending'`,
			pageID, previewID, attempt, status)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		changed = true
		rows, err := tx.Query(ctx, `SELECT id, attempt, n, source_path, source_size, source_sha256, w, h, status, requested_at, thumb_sha256, lg_sha256
		  FROM preview_pages WHERE preview_id = $1 AND attempt = $2 ORDER BY n`, previewID, attempt)
		if err != nil {
			return err
		}
		var pages []entity.PreviewPage
		for rows.Next() {
			var g entity.PreviewPage
			if err := rows.Scan(&g.ID, &g.Attempt, &g.N, &g.SourcePath, &g.SourceSize, &g.SourceSHA256, &g.W, &g.H, &g.Status,
				&g.RequestedAt, &g.ThumbSHA256, &g.LgSHA256); err != nil {
				rows.Close()
				return err
			}
			pages = append(pages, g)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, g := range pages {
			if g.Status == entity.PagePending {
				return nil
			}
		}
		fin := finish(pages)
		_, err = tx.Exec(ctx, `UPDATE asset_previews SET status = $2, error_code = $3, output_hash = NULLIF($4, ''), updated_at = NOW()
		  WHERE id = $1`, previewID, fin.To, fin.ErrorCode, fin.OutputHash)
		return err
	})
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.DecidePage: %w", err)
	}
	return changed, nil
}

func (r *pgPreviewRepository) RequeuePages(ctx context.Context, olderThan, now time.Time, limit int,
	msg func(PendingPage) (OutboxEvent, error)) (int, error) {
	n := 0
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `UPDATE preview_pages g SET requested_at = $2
		  WHERE g.id IN (SELECT g2.id FROM preview_pages g2 JOIN asset_previews p2 ON p2.id = g2.preview_id AND p2.attempt = g2.attempt
		                 WHERE p2.status = 'MODERATING' AND g2.status = 'pending' AND g2.requested_at < $1
		                 ORDER BY g2.requested_at LIMIT $3 FOR UPDATE OF g2 SKIP LOCKED)
		  RETURNING g.preview_id, g.id, g.attempt, g.n`, olderThan, now, limit)
		if err != nil {
			return err
		}
		var pending []PendingPage
		for rows.Next() {
			var pp PendingPage
			if err := rows.Scan(&pp.PreviewID, &pp.Page.ID, &pp.Page.Attempt, &pp.Page.N); err != nil {
				rows.Close()
				return err
			}
			pending = append(pending, pp)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		events := make([]OutboxEvent, 0, len(pending))
		for _, pp := range pending {
			e, err := msg(pp)
			if err != nil {
				return err
			}
			events = append(events, e)
		}
		n = len(pending)
		return insertEvents(ctx, sqlcdb.New(tx), events)
	})
	if err != nil {
		return 0, fmt.Errorf("pgPreviewRepository.RequeuePages: %w", err)
	}
	return n, nil
}

func (r *pgPreviewRepository) Stale(ctx context.Context, statuses []string, before time.Time, limit int) ([]*entity.Preview, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+previewCols+` FROM asset_previews WHERE status = ANY($1) AND updated_at < $2 ORDER BY updated_at LIMIT $3`,
		statuses, before, limit)
	if err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.Stale: %w", err)
	}
	defer rows.Close()
	var out []*entity.Preview
	for rows.Next() {
		p, err := scanPreview(rows)
		if err != nil {
			return nil, fmt.Errorf("pgPreviewRepository.Stale: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *pgPreviewRepository) Touch(ctx context.Context, id uuid.UUID, status string, attempt int, events ...OutboxEvent) (bool, error) {
	touched := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE asset_previews SET updated_at = NOW() WHERE id = $1 AND status = $2 AND attempt = $3`, id, status, attempt)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		touched = true
		return insertEvents(ctx, sqlcdb.New(tx), events)
	})
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.Touch: %w", err)
	}
	return touched, nil
}

func (r *pgPreviewRepository) PurgeJobs(ctx context.Context, limit int) ([]PreviewPurge, error) {
	rows, err := r.pool.Query(ctx, `SELECT id, purged_below, upto, gone FROM (
	    SELECT p.id, p.purged_below, p.updated_at, (p.status IN ('FAILED','DISABLED') OR a.deleted_at IS NOT NULL) AS gone,
	      CASE WHEN p.status IN ('FAILED','DISABLED') OR a.deleted_at IS NOT NULL THEN p.attempt ELSE p.attempt - 1 END AS upto
	    FROM asset_previews p JOIN assets a ON a.id = p.asset_id) j
	  WHERE purged_below <= upto ORDER BY updated_at LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("pgPreviewRepository.PurgeJobs: %w", err)
	}
	defer rows.Close()
	var out []PreviewPurge
	for rows.Next() {
		var j PreviewPurge
		if err := rows.Scan(&j.ID, &j.From, &j.To, &j.All); err != nil {
			return nil, fmt.Errorf("pgPreviewRepository.PurgeJobs: %w", err)
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func (r *pgPreviewRepository) MarkPurged(ctx context.Context, id uuid.UUID, below int) error {
	if _, err := r.pool.Exec(ctx, `UPDATE asset_previews SET purged_below = GREATEST(purged_below, $2) WHERE id = $1`, id, below); err != nil {
		return fmt.Errorf("pgPreviewRepository.MarkPurged: %w", err)
	}
	return nil
}

func (r *pgPreviewRepository) DeleteViewsBefore(ctx context.Context, t time.Time) (int64, error) {
	tag, err := r.pool.Exec(ctx, `DELETE FROM preview_views WHERE viewed_at < $1`, t)
	if err != nil {
		return 0, fmt.Errorf("pgPreviewRepository.DeleteViewsBefore: %w", err)
	}
	return tag.RowsAffected(), nil
}

func (r *pgPreviewRepository) Publish(ctx context.Context, id uuid.UUID, attempt int, labels string, publicGraph []byte, previewHash string,
	events ...OutboxEvent) (bool, error) {
	var public *string
	if publicGraph != nil {
		g := string(publicGraph)
		public = &g
	}
	done := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE asset_previews SET published = TRUE, published_at = NOW(), labels = $3, public_graph = $4,
		    preview_hash = $5, publication = publication + 1, auto_publish = FALSE, updated_at = NOW() WHERE id = $1 AND attempt = $2 AND status = 'READY'`, id, attempt, labels, public, previewHash)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		done = true
		return insertEvents(ctx, sqlcdb.New(tx), events)
	})
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.Publish: %w", err)
	}
	return done, nil
}

func (r *pgPreviewRepository) Unpublish(ctx context.Context, id uuid.UUID) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE asset_previews SET published = FALSE, publication = publication + 1, updated_at = NOW() WHERE id = $1 AND published`, id)
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.Unpublish: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgPreviewRepository) Disable(ctx context.Context, id, by uuid.UUID, reason string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE asset_previews SET status = 'DISABLED', published = FALSE, disabled_by = $2, disabled_at = NOW(),
	    disabled_reason = $3, updated_at = NOW() WHERE id = $1 AND status NOT IN ('FAILED','DISABLED')`, id, by, reason)
	if err != nil {
		return false, fmt.Errorf("pgPreviewRepository.Disable: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgPreviewRepository) AddSiteView(ctx context.Context, previewID, account uuid.UUID, outcome string) error {
	if _, err := r.pool.Exec(ctx, `INSERT INTO preview_views (id, preview_id, account_id, outcome) VALUES ($1,$2,$3,$4)`,
		uuid.New(), previewID, account, outcome); err != nil {
		return fmt.Errorf("pgPreviewRepository.AddSiteView: %w", err)
	}
	return nil
}

func (r *pgPreviewRepository) CountSiteSessions(ctx context.Context, account uuid.UUID, since time.Time) (int, error) {
	var n int
	err := r.pool.QueryRow(ctx, `SELECT count(*) FROM preview_views v JOIN asset_previews p ON p.id = v.preview_id
	  WHERE v.account_id = $1 AND v.viewed_at >= $2 AND v.outcome = 'opened' AND p.strategy = 'site'`, account, since).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("pgPreviewRepository.CountSiteSessions: %w", err)
	}
	return n, nil
}

func (r *pgPreviewRepository) AddView(ctx context.Context, previewID uuid.UUID, account, guest *uuid.UUID) error {
	if _, err := r.pool.Exec(ctx, `INSERT INTO preview_views (id, preview_id, account_id, guest_session) VALUES ($1,$2,$3,$4)`,
		uuid.New(), previewID, account, guest); err != nil {
		return fmt.Errorf("pgPreviewRepository.AddView: %w", err)
	}
	return nil
}
