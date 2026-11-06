package repository

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func adminPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("PROFILE_TEST_DATABASE_URL not set")
		}
		t.Skip("PROFILE_TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestAdminRepository_LoadCatalog_ListsAdminReadViews(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	ds, err := r.LoadCatalog(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	cols := map[string]map[string]string{}
	for _, c := range ds {
		if cols[c.Table] == nil {
			cols[c.Table] = map[string]string{}
		}
		cols[c.Table][c.Column] = c.DataType
	}
	if cols["users"]["id"] != "uuid" || cols["users"]["roles"] != "ARRAY" || cols["users"]["created_at"] != "timestamp with time zone" ||
		cols["users"]["is_banned"] != "boolean" || cols["users"]["email"] == "" {
		t.Fatalf("users columns %v", cols["users"])
	}
	if ds[0].Table > ds[len(ds)-1].Table {
		t.Fatal("catalog not ordered by table")
	}
}

func TestAdminRepository_RunQuery_ReadsViewAsText(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	rows, err := r.RunQuery(context.Background(), `SELECT (count(*))::text, (NULL)::text FROM "admin_read"."users"`, nil)
	if err != nil || len(rows) != 1 || rows[0][0] == nil || rows[0][1] != nil {
		t.Fatalf("rows %v err %v", rows, err)
	}
}

func TestAdminRepository_RunQuery_CannotReadBaseTable(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	if _, err := r.RunQuery(context.Background(), `SELECT email FROM accounts LIMIT 1`, nil); err == nil {
		t.Fatal("admin_reader read the accounts table")
	}
}

func TestAdminRepository_RunQuery_CannotWrite(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	if _, err := r.RunQuery(context.Background(), `CREATE TABLE admin_read.x (id int)`, nil); err == nil {
		t.Fatal("a read-only query wrote")
	}
}

func TestAdminRepository_RunQuery_SleepTimesOut(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	_, err := r.RunQuery(context.Background(), `SELECT pg_sleep(6)::text`, nil)
	if !errors.Is(err, ErrQueryTimeout) {
		t.Fatalf("want ErrQueryTimeout, got %v", err)
	}
	if rows, err := r.RunQuery(context.Background(), `SELECT '1'`, nil); err != nil || *rows[0][0] != "1" {
		t.Fatalf("pool unusable after a timeout: %v %v", rows, err)
	}
}

func TestAdminRepository_RunQuery_BadCast_ErrBadValue(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	if _, err := r.RunQuery(context.Background(), `SELECT ($1::int)::text`, []any{"abc"}); !errors.Is(err, ErrBadValue) {
		t.Fatalf("want ErrBadValue, got %v", err)
	}
}

func TestAdminRepository_RunQuery_UsesVietnamTimeZone(t *testing.T) {
	r := NewAdminRepository(adminPool(t))
	rows, err := r.RunQuery(context.Background(), `SELECT current_setting('TimeZone')`, nil)
	if err != nil || *rows[0][0] != "Asia/Ho_Chi_Minh" {
		t.Fatalf("rows %v err %v", rows, err)
	}
}

func TestAdminRepository_Dashboards_CRUDAndStaleVersion(t *testing.T) {
	pool := adminPool(t)
	ctx := context.Background()
	by := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO accounts(id,username,email) VALUES($1,$2,$3)`, by, by.String(), by.String()+"@example.com"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM admin_dashboards WHERE created_by=$1`, by)
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, by)
	})
	r := NewAdminRepository(pool)
	d, err := r.CreateDashboard(ctx, "Tổng quan", json.RawMessage(`[{"id":"w1","title":"Users","viz":"kpi","size":1,"query":{"dataset":"users","measures":[{"agg":"count"}]}}]`), by)
	if err != nil || d.Version != 1 || len(d.Widgets) != 1 || d.Widgets[0].Query.Dataset != "users" {
		t.Fatalf("create %+v %v", d, err)
	}
	d2, err := r.UpdateDashboard(ctx, d.ID, 1, "Tổng quan 2", json.RawMessage(`[]`))
	if err != nil || d2.Version != 2 || d2.Name != "Tổng quan 2" || len(d2.Widgets) != 0 {
		t.Fatalf("update %+v %v", d2, err)
	}
	if _, err := r.UpdateDashboard(ctx, d.ID, 1, "stale", json.RawMessage(`[]`)); !errors.Is(err, ErrDashboardConflict) {
		t.Fatalf("stale version: %v", err)
	}
	if _, err := r.UpdateDashboard(ctx, uuid.New(), 1, "x", json.RawMessage(`[]`)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id update: %v", err)
	}
	got, err := r.GetDashboard(ctx, d.ID)
	if err != nil || got.Version != 2 {
		t.Fatalf("get %+v %v", got, err)
	}
	list, err := r.ListDashboards(ctx)
	found := false
	for _, x := range list {
		found = found || x.ID == d.ID
	}
	if err != nil || !found {
		t.Fatalf("list %v %v", list, err)
	}
	if err := r.DeleteDashboard(ctx, d.ID); err != nil {
		t.Fatal(err)
	}
	if err := r.DeleteDashboard(ctx, d.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
	if _, err := r.GetDashboard(ctx, d.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get deleted: %v", err)
	}
}
