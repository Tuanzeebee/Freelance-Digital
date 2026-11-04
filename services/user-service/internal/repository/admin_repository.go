package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

var (
	// ErrQueryTimeout: the admin query hit statement_timeout (SQLSTATE 57014).
	ErrQueryTimeout = errors.New("repository: admin query timed out")
	// ErrBadValue: Postgres refused a value (SQLSTATE class 22, data exception).
	ErrBadValue = errors.New("repository: admin query value rejected")
	// ErrDashboardConflict: the dashboard changed since the version the caller read.
	ErrDashboardConflict = errors.New("repository: dashboard version conflict")
)

// CatalogColumn is one row of information_schema.columns for admin_read.
type CatalogColumn struct {
	Table, Column, DataType string
}

// AdminRepository reads the admin_read views (ADR-036) and stores admin dashboards.
type AdminRepository struct{ pool *pgxpool.Pool }

func NewAdminRepository(pool *pgxpool.Pool) *AdminRepository { return &AdminRepository{pool: pool} }

func (r *AdminRepository) LoadCatalog(ctx context.Context) ([]CatalogColumn, error) {
	rows, err := r.pool.Query(ctx, `SELECT table_name, column_name, data_type FROM information_schema.columns
		WHERE table_schema = 'admin_read' ORDER BY table_name, ordinal_position`)
	if err != nil {
		return nil, fmt.Errorf("AdminRepository.LoadCatalog: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (CatalogColumn, error) {
		var c CatalogColumn
		return c, row.Scan(&c.Table, &c.Column, &c.DataType)
	})
	if err != nil {
		return nil, fmt.Errorf("AdminRepository.LoadCatalog: %w", err)
	}
	return out, nil
}

// RunQuery runs one built admin query as admin_reader in a read-only
// transaction, Vietnam time, 5 s statement timeout; it always rolls back.
// Every output column must already be text.
func (r *AdminRepository) RunQuery(ctx context.Context, sql string, args []any) ([][]*string, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, fmt.Errorf("AdminRepository.RunQuery: begin: %w", err)
	}
	defer tx.Rollback(context.WithoutCancel(ctx)) //nolint:errcheck // read-only, nothing to keep
	for _, s := range []string{
		"SET LOCAL ROLE admin_reader",
		"SET LOCAL TimeZone = 'Asia/Ho_Chi_Minh'",
		"SET LOCAL statement_timeout = '5s'",
	} {
		if _, err := tx.Exec(ctx, s); err != nil {
			return nil, fmt.Errorf("AdminRepository.RunQuery: %s: %w", s, err)
		}
	}
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("AdminRepository.RunQuery: %w", classify(err))
	}
	defer rows.Close()
	n := len(rows.FieldDescriptions())
	out := [][]*string{}
	for rows.Next() {
		cells := make([]*string, n)
		dest := make([]any, n)
		for i := range cells {
			dest[i] = &cells[i]
		}
		if err := rows.Scan(dest...); err != nil {
			return nil, fmt.Errorf("AdminRepository.RunQuery: scan: %w", classify(err))
		}
		out = append(out, cells)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("AdminRepository.RunQuery: %w", classify(err))
	}
	return out, nil
}

func classify(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch {
		case pg.Code == "57014":
			return fmt.Errorf("%w: %s", ErrQueryTimeout, pg.Message)
		case strings.HasPrefix(pg.Code, "22"):
			return fmt.Errorf("%w: %s", ErrBadValue, pg.Message)
		}
	}
	return err
}

const dashboardCols = `id, name, widgets, version, updated_at`

func scanDashboard(row pgx.Row) (entity.Dashboard, error) {
	var d entity.Dashboard
	var widgets []byte
	if err := row.Scan(&d.ID, &d.Name, &widgets, &d.Version, &d.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return d, ErrNotFound
		}
		return d, err
	}
	if err := json.Unmarshal(widgets, &d.Widgets); err != nil {
		return d, fmt.Errorf("widgets: %w", err)
	}
	if d.Widgets == nil {
		d.Widgets = []entity.Widget{}
	}
	return d, nil
}

func (r *AdminRepository) ListDashboards(ctx context.Context) ([]entity.Dashboard, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+dashboardCols+` FROM admin_dashboards ORDER BY name, id`)
	if err != nil {
		return nil, fmt.Errorf("AdminRepository.ListDashboards: %w", err)
	}
	defer rows.Close()
	out := []entity.Dashboard{}
	for rows.Next() {
		d, err := scanDashboard(rows)
		if err != nil {
			return nil, fmt.Errorf("AdminRepository.ListDashboards: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("AdminRepository.ListDashboards: %w", err)
	}
	return out, nil
}

func (r *AdminRepository) GetDashboard(ctx context.Context, id uuid.UUID) (entity.Dashboard, error) {
	d, err := scanDashboard(r.pool.QueryRow(ctx, `SELECT `+dashboardCols+` FROM admin_dashboards WHERE id = $1`, id))
	if err != nil {
		return d, fmt.Errorf("AdminRepository.GetDashboard: %w", err)
	}
	return d, nil
}

func (r *AdminRepository) CreateDashboard(ctx context.Context, name string, widgets json.RawMessage, by uuid.UUID) (entity.Dashboard, error) {
	d, err := scanDashboard(r.pool.QueryRow(ctx, `INSERT INTO admin_dashboards (name, widgets, created_by)
		VALUES ($1, $2, $3) RETURNING `+dashboardCols, name, widgets, by))
	if err != nil {
		return d, fmt.Errorf("AdminRepository.CreateDashboard: %w", err)
	}
	return d, nil
}

// UpdateDashboard writes only when version is still current (ADR-036 D10).
func (r *AdminRepository) UpdateDashboard(ctx context.Context, id uuid.UUID, version int, name string, widgets json.RawMessage) (entity.Dashboard, error) {
	d, err := scanDashboard(r.pool.QueryRow(ctx, `UPDATE admin_dashboards
		SET name = $3, widgets = $4, version = version + 1, updated_at = $5
		WHERE id = $1 AND version = $2 RETURNING `+dashboardCols, id, version, name, widgets, time.Now().UTC()))
	if errors.Is(err, ErrNotFound) {
		var exists bool
		if e := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM admin_dashboards WHERE id = $1)`, id).Scan(&exists); e != nil {
			return d, fmt.Errorf("AdminRepository.UpdateDashboard: %w", e)
		}
		if exists {
			return d, fmt.Errorf("AdminRepository.UpdateDashboard: %w", ErrDashboardConflict)
		}
	}
	if err != nil {
		return d, fmt.Errorf("AdminRepository.UpdateDashboard: %w", err)
	}
	return d, nil
}

func (r *AdminRepository) DeleteDashboard(ctx context.Context, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM admin_dashboards WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("AdminRepository.DeleteDashboard: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("AdminRepository.DeleteDashboard: %w", ErrNotFound)
	}
	return nil
}
