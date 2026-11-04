package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type fakeAdminStore struct {
	catalog    []repository.CatalogColumn
	loads      int
	runErr     func(sql string) error
	rows       [][]*string
	ran        []string
	saved      json.RawMessage
	updateErr  error
	dashboards []entity.Dashboard
}

func (f *fakeAdminStore) LoadCatalog(context.Context) ([]repository.CatalogColumn, error) {
	f.loads++
	return f.catalog, nil
}

func (f *fakeAdminStore) RunQuery(ctx context.Context, sql string, _ []any) ([][]*string, error) {
	f.ran = append(f.ran, sql)
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if f.runErr != nil {
		if err := f.runErr(sql); err != nil {
			return nil, err
		}
	}
	return f.rows, nil
}

func (f *fakeAdminStore) ListDashboards(context.Context) ([]entity.Dashboard, error) {
	return f.dashboards, nil
}

func (f *fakeAdminStore) CreateDashboard(_ context.Context, name string, w json.RawMessage, _ uuid.UUID) (entity.Dashboard, error) {
	f.saved = w
	return entity.Dashboard{ID: uuid.New(), Name: name, Version: 1}, nil
}

func (f *fakeAdminStore) UpdateDashboard(_ context.Context, id uuid.UUID, v int, name string, w json.RawMessage) (entity.Dashboard, error) {
	f.saved = w
	if f.updateErr != nil {
		return entity.Dashboard{}, f.updateErr
	}
	return entity.Dashboard{ID: id, Name: name, Version: v + 1}, nil
}

func (f *fakeAdminStore) DeleteDashboard(context.Context, uuid.UUID) error { return nil }

func (f *fakeAdminStore) GetDashboard(_ context.Context, id uuid.UUID) (entity.Dashboard, error) {
	for _, d := range f.dashboards {
		if d.ID == id {
			return d, nil
		}
	}
	return entity.Dashboard{}, fmt.Errorf("fake: %w", repository.ErrNotFound)
}

func jobsCatalog() []repository.CatalogColumn {
	return []repository.CatalogColumn{
		{Table: "jobs", Column: "id", DataType: "uuid"},
		{Table: "jobs", Column: "status", DataType: "text"},
		{Table: "jobs", Column: "created_at", DataType: "timestamp with time zone"},
		{Table: "users", Column: "id", DataType: "uuid"},
	}
}

func str(s string) *string { return &s }

func TestAdminQueryUsecase_Datasets_MapsTypesAndCaches(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog()}
	now := time.Now()
	uc := NewAdminQueryUsecase(store, func() time.Time { return now })
	ds, err := uc.Datasets(context.Background())
	if err != nil || len(ds) != 2 || ds[0].Name != "jobs" || ds[0].Columns[2].Type != entity.ColumnTime {
		t.Fatalf("datasets %+v %v", ds, err)
	}
	_, _ = uc.Datasets(context.Background())
	now = now.Add(6 * time.Minute)
	_, _ = uc.Datasets(context.Background())
	if store.loads != 2 {
		t.Fatalf("loads %d, want 2 (cached, then reloaded after 5 min)", store.loads)
	}
}

func TestAdminQueryUsecase_RunBatch_UnknownDatasetReloadsCatalogOnce(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog()}
	uc := NewAdminQueryUsecase(store, time.Now)
	_, _ = uc.Datasets(context.Background())
	items := uc.RunBatch(context.Background(), []entity.QuerySpec{{Dataset: "nope"}, {Dataset: "nope2"}})
	if store.loads != 2 {
		t.Fatalf("loads %d, want 2 (one reload for the whole batch)", store.loads)
	}
	for _, it := range items {
		if it.Error == nil || it.Error.Code != "VALIDATION_ERROR" {
			t.Fatalf("item %+v", it)
		}
	}
}

func TestAdminQueryUsecase_RunBatch_OneInvalidOthersSucceed(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog(), rows: [][]*string{{str("open"), str("3")}}}
	uc := NewAdminQueryUsecase(store, time.Now)
	count := []entity.Measure{{Agg: "count"}}
	items := uc.RunBatch(context.Background(), []entity.QuerySpec{
		{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "status"}}, Measures: count},
		{Dataset: "jobs", Columns: []string{"status; DROP"}},
		{Dataset: "jobs", Measures: count},
	})
	if len(items) != 3 || items[0].Data == nil || items[2].Data == nil || items[1].Error == nil || items[1].Error.Code != "VALIDATION_ERROR" {
		t.Fatalf("items %+v", items)
	}
	if len(store.ran) != 2 {
		t.Fatalf("ran %d queries, want 2", len(store.ran))
	}
	if items[0].Data.Columns[0].Key != "d0" || *items[0].Data.Rows[0][1] != "3" || items[0].Data.Truncated {
		t.Fatalf("data %+v", items[0].Data)
	}
}

func TestAdminQueryUsecase_RunBatch_ExtraRowMeansTruncated(t *testing.T) {
	rows := make([][]*string, 3)
	for i := range rows {
		rows[i] = []*string{str(fmt.Sprint(i))}
	}
	store := &fakeAdminStore{catalog: jobsCatalog(), rows: rows}
	uc := NewAdminQueryUsecase(store, time.Now)
	items := uc.RunBatch(context.Background(), []entity.QuerySpec{{Dataset: "jobs", Columns: []string{"id"}, Limit: 2}})
	if d := items[0].Data; d == nil || !d.Truncated || len(d.Rows) != 2 {
		t.Fatalf("data %+v", items[0])
	}
}

func TestAdminQueryUsecase_RunBatch_EmptyResultHasEmptyRows(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog()}
	uc := NewAdminQueryUsecase(store, time.Now)
	items := uc.RunBatch(context.Background(), []entity.QuerySpec{{Dataset: "jobs"}})
	if d := items[0].Data; d == nil || d.Rows == nil || len(d.Rows) != 0 {
		t.Fatalf("data %+v", items[0])
	}
}

func TestAdminQueryUsecase_RunBatch_ErrorsMapToCodes(t *testing.T) {
	cases := map[string]struct {
		err  error
		code string
	}{
		"Timeout":  {fmt.Errorf("x: %w", repository.ErrQueryTimeout), "QUERY_TIMEOUT"},
		"BadValue": {fmt.Errorf("x: %w", repository.ErrBadValue), "VALIDATION_ERROR"},
		"Other":    {errors.New("connection refused"), "INTERNAL"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			store := &fakeAdminStore{catalog: jobsCatalog(), runErr: func(string) error { return c.err }}
			items := NewAdminQueryUsecase(store, time.Now).RunBatch(context.Background(), []entity.QuerySpec{{Dataset: "jobs"}})
			if items[0].Error == nil || items[0].Error.Code != c.code {
				t.Fatalf("item %+v", items[0])
			}
			if c.code == "INTERNAL" && strings.Contains(items[0].Error.Message, "connection refused") {
				t.Fatal("internal error details leaked to the client")
			}
		})
	}
}

func TestAdminQueryUsecase_RunBatch_DeadlineStopsRemaining(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog()}
	uc := NewAdminQueryUsecase(store, time.Now)
	uc.batchTimeout = time.Millisecond
	store.runErr = func(string) error { time.Sleep(5 * time.Millisecond); return nil }
	items := uc.RunBatch(context.Background(), []entity.QuerySpec{{Dataset: "jobs"}, {Dataset: "jobs"}, {Dataset: "jobs"}})
	if items[2].Error == nil || items[2].Error.Code != "QUERY_TIMEOUT" {
		t.Fatalf("last item %+v", items[2])
	}
	if len(store.ran) > 2 {
		t.Fatalf("ran %d queries after the deadline", len(store.ran))
	}
}

func validWidget() entity.Widget {
	return entity.Widget{ID: "w1", Title: "Jobs by status", Viz: "bar", Size: 2, Query: entity.QuerySpec{
		Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "status"}}, Measures: []entity.Measure{{Agg: "count"}}}}
}

func TestAdminQueryUsecase_SaveDashboard_CreatesWithWidgets(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog()}
	d, err := NewAdminQueryUsecase(store, time.Now).SaveDashboard(context.Background(), nil, 0, "  Tổng quan ", []entity.Widget{validWidget()}, uuid.New())
	if err != nil || d.Name != "Tổng quan" || !strings.Contains(string(store.saved), `"dataset":"jobs"`) {
		t.Fatalf("d %+v err %v saved %s", d, err, store.saved)
	}
}

func TestAdminQueryUsecase_SaveDashboard_RejectsInvalidWidgetQuery(t *testing.T) {
	w := validWidget()
	w.Query.Columns = []string{"nope"}
	_, err := NewAdminQueryUsecase(&fakeAdminStore{catalog: jobsCatalog()}, time.Now).
		SaveDashboard(context.Background(), nil, 0, "x", []entity.Widget{w}, uuid.New())
	if !errors.Is(err, ErrInvalidDashboard) {
		t.Fatalf("err %v", err)
	}
}

func TestAdminQueryUsecase_SaveDashboard_RejectsBadFields(t *testing.T) {
	many := make([]entity.Widget, 25)
	for i := range many {
		many[i] = validWidget()
	}
	badViz, badSize, noID := validWidget(), validWidget(), validWidget()
	badViz.Viz, badSize.Size, noID.ID = "pie", 4, ""
	for name, c := range map[string]struct {
		name    string
		widgets []entity.Widget
	}{
		"EmptyName":    {"  ", nil},
		"LongName":     {strings.Repeat("a", 101), nil},
		"25Widgets":    {"x", many},
		"UnknownViz":   {"x", []entity.Widget{badViz}},
		"SizeTooLarge": {"x", []entity.Widget{badSize}},
		"NoWidgetID":   {"x", []entity.Widget{noID}},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := NewAdminQueryUsecase(&fakeAdminStore{catalog: jobsCatalog()}, time.Now).
				SaveDashboard(context.Background(), nil, 0, c.name, c.widgets, uuid.New())
			if !errors.Is(err, ErrInvalidDashboard) {
				t.Fatalf("err %v", err)
			}
		})
	}
}

func TestAdminQueryUsecase_SaveDashboard_StaleVersion_ErrDashboardConflict(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog(), updateErr: fmt.Errorf("x: %w", repository.ErrDashboardConflict)}
	id := uuid.New()
	_, err := NewAdminQueryUsecase(store, time.Now).SaveDashboard(context.Background(), &id, 1, "x", nil, uuid.New())
	if !errors.Is(err, repository.ErrDashboardConflict) {
		t.Fatalf("err %v", err)
	}
}

func TestAdminQueryUsecase_SaveDashboard_UpdateBumpsVersion(t *testing.T) {
	id := uuid.New()
	d, err := NewAdminQueryUsecase(&fakeAdminStore{catalog: jobsCatalog()}, time.Now).
		SaveDashboard(context.Background(), &id, 3, "x", []entity.Widget{validWidget()}, uuid.New())
	if err != nil || d.Version != 4 || d.ID != id {
		t.Fatalf("d %+v err %v", d, err)
	}
}

func TestAdminQueryUsecase_ListAndDeleteDashboards_PassThrough(t *testing.T) {
	store := &fakeAdminStore{catalog: jobsCatalog(), dashboards: []entity.Dashboard{{Name: "a"}}}
	uc := NewAdminQueryUsecase(store, time.Now)
	if d, err := uc.ListDashboards(context.Background()); err != nil || len(d) != 1 {
		t.Fatalf("list %v %v", d, err)
	}
	if err := uc.DeleteDashboard(context.Background(), uuid.New()); err != nil {
		t.Fatal(err)
	}
}

// A widget whose column was later dropped from its view must not block a rename
// or reorder of its dashboard; it is only checked again when its query changes.
func TestAdminQueryUsecase_SaveDashboard_UnchangedBrokenWidget_Saved(t *testing.T) {
	id := uuid.New()
	broken := validWidget()
	broken.ID, broken.Query.Columns = "old", []string{"gone"}
	store := &fakeAdminStore{catalog: jobsCatalog(), dashboards: []entity.Dashboard{{ID: id, Name: "a", Widgets: []entity.Widget{broken}, Version: 2}}}
	ok := validWidget()
	ok.ID = "new"
	d, err := NewAdminQueryUsecase(store, time.Now).SaveDashboard(context.Background(), &id, 2, "renamed", []entity.Widget{ok, broken}, uuid.New())
	if err != nil || d.Version != 3 {
		t.Fatalf("d %+v err %v", d, err)
	}
}

func TestAdminQueryUsecase_SaveDashboard_ChangedBrokenWidget_ErrInvalidDashboard(t *testing.T) {
	id := uuid.New()
	stored := validWidget()
	stored.ID = "w"
	store := &fakeAdminStore{catalog: jobsCatalog(), dashboards: []entity.Dashboard{{ID: id, Name: "a", Widgets: []entity.Widget{stored}, Version: 1}}}
	changed := stored
	changed.Query.Columns = []string{"gone"}
	copied := changed
	copied.ID = "other"
	uc := NewAdminQueryUsecase(store, time.Now)
	for name, w := range map[string]entity.Widget{"ChangedQuery": changed, "BrokenUnderANewID": copied} {
		t.Run(name, func(t *testing.T) {
			if _, err := uc.SaveDashboard(context.Background(), &id, 1, "a", []entity.Widget{w}, uuid.New()); !errors.Is(err, ErrInvalidDashboard) {
				t.Fatalf("err %v", err)
			}
		})
	}
}
