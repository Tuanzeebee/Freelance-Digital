package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ErrInvalidDashboard wraps every rejected dashboard save (400 VALIDATION_ERROR).
var ErrInvalidDashboard = errors.New("invalid dashboard")

const (
	catalogTTL         = 5 * time.Minute
	defaultBatchBudget = 15 * time.Second
	maxWidgets         = 24
)

var widgetViz = map[string]bool{"table": true, "bar": true, "line": true, "kpi": true}

type adminStore interface {
	LoadCatalog(ctx context.Context) ([]repository.CatalogColumn, error)
	RunQuery(ctx context.Context, sql string, args []any) ([][]*string, error)
	ListDashboards(ctx context.Context) ([]entity.Dashboard, error)
	GetDashboard(ctx context.Context, id uuid.UUID) (entity.Dashboard, error)
	CreateDashboard(ctx context.Context, name string, widgets json.RawMessage, by uuid.UUID) (entity.Dashboard, error)
	UpdateDashboard(ctx context.Context, id uuid.UUID, version int, name string, widgets json.RawMessage) (entity.Dashboard, error)
	DeleteDashboard(ctx context.Context, id uuid.UUID) error
}

// AdminQueryUsecase runs Prova Admin queries over admin_read (ADR-036) and
// keeps the shared dashboards.
type AdminQueryUsecase struct {
	store        adminStore
	now          func() time.Time
	batchTimeout time.Duration

	mu       sync.Mutex
	catalog  map[string]entity.Dataset
	order    []string
	loadedAt time.Time
}

func NewAdminQueryUsecase(store adminStore, now func() time.Time) *AdminQueryUsecase {
	return &AdminQueryUsecase{store: store, now: now, batchTimeout: defaultBatchBudget}
}

// Datasets lists the admin_read views.
// ponytail: catalog cached per process, a new view shows up within 5 minutes.
func (u *AdminQueryUsecase) Datasets(ctx context.Context) ([]entity.Dataset, error) {
	cat, order, err := u.catalogMap(ctx, false)
	if err != nil {
		return nil, err
	}
	out := make([]entity.Dataset, 0, len(order))
	for _, n := range order {
		out = append(out, cat[n])
	}
	return out, nil
}

func (u *AdminQueryUsecase) catalogMap(ctx context.Context, reload bool) (map[string]entity.Dataset, []string, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.catalog != nil && !reload && u.now().Sub(u.loadedAt) < catalogTTL {
		return u.catalog, u.order, nil
	}
	rows, err := u.store.LoadCatalog(ctx)
	if err != nil {
		return nil, nil, fmt.Errorf("AdminQueryUsecase.catalog: %w", err)
	}
	cat := map[string]entity.Dataset{}
	var order []string
	for _, r := range rows {
		d, ok := cat[r.Table]
		if !ok {
			d = entity.Dataset{Name: r.Table}
			order = append(order, r.Table)
		}
		d.Columns = append(d.Columns, entity.Column{Name: r.Column, Type: ColumnTypeOf(r.DataType)})
		cat[r.Table] = d
	}
	u.catalog, u.order, u.loadedAt = cat, order, u.now()
	return cat, order, nil
}

// RunBatch runs each spec in its own read-only transaction, in order, within
// one overall time budget. A failing query never affects the others.
func (u *AdminQueryUsecase) RunBatch(ctx context.Context, specs []entity.QuerySpec) []entity.BatchItem {
	ctx, cancel := context.WithTimeout(ctx, u.batchTimeout)
	defer cancel()
	items := make([]entity.BatchItem, len(specs))
	cat, _, err := u.catalogMap(ctx, false)
	reloaded := false
	for i, spec := range specs {
		if err != nil {
			log.Printf("admin query: catalog: %v", err)
			items[i].Error = &entity.BatchError{Code: "INTERNAL", Message: "query failed"}
			continue
		}
		if ctx.Err() != nil {
			items[i].Error = timeoutError()
			continue
		}
		ds, ok := cat[spec.Dataset]
		if !ok && !reloaded {
			reloaded = true
			if cat, _, err = u.catalogMap(ctx, true); err != nil {
				log.Printf("admin query: catalog: %v", err)
				items[i].Error = &entity.BatchError{Code: "INTERNAL", Message: "query failed"}
				continue
			}
			ds, ok = cat[spec.Dataset]
		}
		if !ok {
			items[i].Error = &entity.BatchError{Code: "VALIDATION_ERROR", Message: fmt.Sprintf("unknown dataset %q", spec.Dataset)}
			continue
		}
		items[i] = u.run(ctx, spec, ds)
	}
	return items
}

func timeoutError() *entity.BatchError {
	return &entity.BatchError{Code: "QUERY_TIMEOUT", Message: "query took too long; narrow the filters or the time range"}
}

func (u *AdminQueryUsecase) run(ctx context.Context, spec entity.QuerySpec, ds entity.Dataset) entity.BatchItem {
	sql, args, cols, err := BuildQuery(spec, ds)
	if err != nil {
		return entity.BatchItem{Error: &entity.BatchError{Code: "VALIDATION_ERROR", Message: err.Error()}}
	}
	rows, err := u.store.RunQuery(ctx, sql, args)
	switch {
	case errors.Is(err, repository.ErrQueryTimeout), errors.Is(err, context.DeadlineExceeded):
		return entity.BatchItem{Error: timeoutError()}
	case errors.Is(err, repository.ErrBadValue):
		return entity.BatchItem{Error: &entity.BatchError{Code: "VALIDATION_ERROR", Message: "a filter value was rejected by the database"}}
	case err != nil:
		log.Printf("admin query on %s: %v", ds.Name, err)
		return entity.BatchItem{Error: &entity.BatchError{Code: "INTERNAL", Message: "query failed"}}
	}
	limit := spec.Limit
	if limit == 0 {
		limit = defaultLimit
	}
	res := &entity.QueryResult{Columns: cols, Rows: rows}
	if len(rows) > limit {
		res.Rows, res.Truncated = rows[:limit], true
	}
	if res.Rows == nil {
		res.Rows = [][]*string{}
	}
	return entity.BatchItem{Data: res}
}

func invalidDashboard(format string, a ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidDashboard, fmt.Sprintf(format, a...))
}

// SaveDashboard creates (id nil) or updates a shared dashboard; an update
// carries the version it was read at (ADR-036 D10). A new or changed widget
// query must pass the same checks as a live query; a widget saved before with
// the same id and query is kept as it is, so a column later dropped from a view
// breaks only that widget (its run reports the error) and never blocks a
// rename or reorder. Every run checks the query again.
func (u *AdminQueryUsecase) SaveDashboard(ctx context.Context, id *uuid.UUID, version int, name string, widgets []entity.Widget, by uuid.UUID) (entity.Dashboard, error) {
	name = strings.TrimSpace(name)
	if n := len([]rune(name)); n < 1 || n > 100 {
		return entity.Dashboard{}, invalidDashboard("name must be 1..100 characters")
	}
	if len(widgets) > maxWidgets {
		return entity.Dashboard{}, invalidDashboard("at most %d widgets", maxWidgets)
	}
	cat, _, err := u.catalogMap(ctx, false)
	if err != nil {
		return entity.Dashboard{}, fmt.Errorf("AdminQueryUsecase.SaveDashboard: %w", err)
	}
	saved := map[string]string{} // widget id -> stored query JSON
	if id != nil {
		cur, err := u.store.GetDashboard(ctx, *id)
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return entity.Dashboard{}, fmt.Errorf("AdminQueryUsecase.SaveDashboard: %w", err)
		}
		for _, w := range cur.Widgets {
			q, _ := json.Marshal(w.Query)
			saved[w.ID] = string(q)
		}
	}
	for i, w := range widgets {
		switch {
		case w.ID == "" || len(w.ID) > 64:
			return entity.Dashboard{}, invalidDashboard("widget %d: id must be 1..64 characters", i)
		case len([]rune(w.Title)) > 100:
			return entity.Dashboard{}, invalidDashboard("widget %d: title is longer than 100 characters", i)
		case !widgetViz[w.Viz]:
			return entity.Dashboard{}, invalidDashboard("widget %d: viz must be table, bar, line or kpi", i)
		case w.Size < 1 || w.Size > 3:
			return entity.Dashboard{}, invalidDashboard("widget %d: size must be 1..3", i)
		}
		if q, _ := json.Marshal(w.Query); saved[w.ID] == string(q) {
			continue
		}
		ds, ok := cat[w.Query.Dataset]
		if !ok {
			return entity.Dashboard{}, invalidDashboard("widget %d: unknown dataset %q", i, w.Query.Dataset)
		}
		if _, _, _, err := BuildQuery(w.Query, ds); err != nil {
			return entity.Dashboard{}, invalidDashboard("widget %d: %v", i, err)
		}
	}
	if widgets == nil {
		widgets = []entity.Widget{}
	}
	raw, err := json.Marshal(widgets)
	if err != nil {
		return entity.Dashboard{}, fmt.Errorf("AdminQueryUsecase.SaveDashboard: %w", err)
	}
	var d entity.Dashboard
	if id == nil {
		d, err = u.store.CreateDashboard(ctx, name, raw, by)
	} else {
		d, err = u.store.UpdateDashboard(ctx, *id, version, name, raw)
	}
	if err != nil {
		return d, fmt.Errorf("AdminQueryUsecase.SaveDashboard: %w", err)
	}
	return d, nil
}

func (u *AdminQueryUsecase) ListDashboards(ctx context.Context) ([]entity.Dashboard, error) {
	d, err := u.store.ListDashboards(ctx)
	if err != nil {
		return nil, fmt.Errorf("AdminQueryUsecase.ListDashboards: %w", err)
	}
	return d, nil
}

func (u *AdminQueryUsecase) DeleteDashboard(ctx context.Context, id uuid.UUID) error {
	if err := u.store.DeleteDashboard(ctx, id); err != nil {
		return fmt.Errorf("AdminQueryUsecase.DeleteDashboard: %w", err)
	}
	return nil
}
