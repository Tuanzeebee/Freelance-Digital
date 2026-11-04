package usecase

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

var jobsDS = entity.Dataset{Name: "jobs", Columns: []entity.Column{
	{Name: "id", Type: entity.ColumnID},
	{Name: "client_id", Type: entity.ColumnID},
	{Name: "status", Type: entity.ColumnText},
	{Name: "title", Type: entity.ColumnText},
	{Name: "budget_max_vnd", Type: entity.ColumnNumber},
	{Name: "flagged", Type: entity.ColumnBool},
	{Name: "created_at", Type: entity.ColumnTime},
}}

var ordersDS = entity.Dataset{Name: "orders", Columns: []entity.Column{
	{Name: "id", Type: entity.ColumnID},
	{Name: "currency", Type: entity.ColumnText},
	{Name: "amount", Type: entity.ColumnNumber},
	{Name: "status", Type: entity.ColumnText},
	{Name: "created_at", Type: entity.ColumnTime},
}}

var usersDS = entity.Dataset{Name: "users", Columns: []entity.Column{
	{Name: "id", Type: entity.ColumnID},
	{Name: "roles", Type: entity.ColumnArray},
}}

func mustBuild(t *testing.T, spec entity.QuerySpec, ds entity.Dataset) (string, []any, []entity.ResultColumn) {
	t.Helper()
	sql, args, cols, err := BuildQuery(spec, ds)
	if err != nil {
		t.Fatalf("BuildQuery: %v", err)
	}
	return sql, args, cols
}

func wantContains(t *testing.T, sql string, parts ...string) {
	t.Helper()
	for _, p := range parts {
		if !strings.Contains(sql, p) {
			t.Errorf("SQL lacks %q\n%s", p, sql)
		}
	}
}

func TestBuildQuery_RawDefault_OrdersByCreatedAtThenID(t *testing.T) {
	sql, args, cols := mustBuild(t, entity.QuerySpec{Dataset: "jobs"}, jobsDS)
	wantContains(t, sql, `FROM "admin_read"."jobs"`, `ORDER BY "created_at" DESC, "id"`, `LIMIT 101`, `("title")::text AS "title"`)
	if len(args) != 0 || len(cols) != len(jobsDS.Columns) {
		t.Fatalf("args %v cols %d", args, len(cols))
	}
}

func TestBuildQuery_RawSortByStatus_AppendsIDTieBreaker(t *testing.T) {
	sql, _, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Columns: []string{"id", "status"},
		Sort: []entity.Sort{{Key: "status"}}}, jobsDS)
	wantContains(t, sql, `ORDER BY "status", "id" LIMIT`)
}

func TestBuildQuery_AggregateSortByMeasure_AppendsDimensionsTieBreaker(t *testing.T) {
	sql, _, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs",
		Dimensions: []entity.Dimension{{Column: "status"}, {Column: "flagged"}},
		Measures:   []entity.Measure{{Agg: "count"}},
		Sort:       []entity.Sort{{Key: "m0", Desc: true}}}, jobsDS)
	wantContains(t, sql, `ORDER BY count(*) DESC, "status", "flagged" LIMIT`)
}

func TestBuildQuery_CountJobsByStatus_GroupsAndCasts(t *testing.T) {
	sql, _, cols := mustBuild(t, entity.QuerySpec{Dataset: "jobs",
		Dimensions: []entity.Dimension{{Column: "status"}}, Measures: []entity.Measure{{Agg: "count"}}}, jobsDS)
	wantContains(t, sql, `("status")::text AS "d0"`, `(count(*))::text AS "m0"`, `GROUP BY "status"`, `ORDER BY count(*) DESC, "status"`)
	want := []entity.ResultColumn{
		{Key: "d0", Column: "status", Type: entity.ColumnText},
		{Key: "m0", Agg: "count", Type: entity.ColumnNumber},
	}
	if !reflect.DeepEqual(cols, want) {
		t.Fatalf("cols %+v", cols)
	}
}

func TestBuildQuery_MonthBucket_UsesDateTrunc(t *testing.T) {
	sql, _, cols := mustBuild(t, entity.QuerySpec{Dataset: "jobs",
		Dimensions: []entity.Dimension{{Column: "created_at", Bucket: "month"}}, Measures: []entity.Measure{{Agg: "count"}}}, jobsDS)
	wantContains(t, sql, `date_trunc('month', "created_at")`, `ORDER BY date_trunc('month', "created_at") LIMIT`)
	if cols[0].Bucket != "month" || cols[0].Type != entity.ColumnTime {
		t.Fatalf("cols %+v", cols)
	}
}

func TestBuildQuery_DateOnlyBetween_IncludesWholeLastDay(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "created_at", Op: "between", Values: []string{"2026-11-01", "2026-11-30"}}}}, jobsDS)
	wantContains(t, sql, `("created_at" >= $1::timestamptz AND "created_at" < $2::timestamptz)`)
	if !reflect.DeepEqual(args, []any{"2026-11-01", "2026-12-01"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_DateOnlyEq_IsWholeDay(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "created_at", Op: "eq", Values: []string{"2026-12-31"}}}}, jobsDS)
	wantContains(t, sql, `("created_at" >= $1::timestamptz AND "created_at" < $2::timestamptz)`)
	if !reflect.DeepEqual(args, []any{"2026-12-31", "2027-01-01"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_DateOnlyNeq_NegatesWholeDay(t *testing.T) {
	sql, _, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "created_at", Op: "neq", Values: []string{"2026-11-01"}}}}, jobsDS)
	wantContains(t, sql, `NOT ("created_at" >= $1::timestamptz AND "created_at" < $2::timestamptz)`)
}

func TestBuildQuery_DateOnlyGt_StartsNextDay(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "created_at", Op: "gt", Values: []string{"2026-11-01"}},
		{Column: "created_at", Op: "lte", Values: []string{"2026-11-10"}},
		{Column: "created_at", Op: "lt", Values: []string{"2026-11-20"}}}}, jobsDS)
	wantContains(t, sql, `"created_at" >= $1::timestamptz AND "created_at" < $2::timestamptz AND "created_at" < $3::timestamptz`)
	if !reflect.DeepEqual(args, []any{"2026-11-02", "2026-11-11", "2026-11-20"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_RFC3339Lte_Unchanged(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "created_at", Op: "lte", Values: []string{"2026-11-01T10:00:00+07:00"}}}}, jobsDS)
	wantContains(t, sql, `"created_at" <= $1::timestamptz`)
	if !reflect.DeepEqual(args, []any{"2026-11-01T10:00:00+07:00"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_ContainsEscapesWildcards(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "title", Op: "contains", Values: []string{`50%_x\`}}}}, jobsDS)
	wantContains(t, sql, `"title" ILIKE '%' || $1::text || '%' ESCAPE '\'`)
	if !reflect.DeepEqual(args, []any{`50\%\_x\\`}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_HasOnArray(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "users", Filters: []entity.Filter{
		{Column: "roles", Op: "has", Values: []string{"ADMIN"}}}}, usersDS)
	wantContains(t, sql, `$1::text = ANY("roles")`)
	if !reflect.DeepEqual(args, []any{"ADMIN"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_InOnID_CastsEachValue(t *testing.T) {
	a, b := "0b3a9b2e-3c2f-4a51-9c39-6f1f0b0f6a11", "8f6c2d7e-1b0a-4c5e-8d3f-2a9b7c6d5e40"
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "id", Op: "in", Values: []string{a, b}}, {Column: "flagged", Op: "eq", Values: []string{"true"}},
		{Column: "budget_max_vnd", Op: "gte", Values: []string{"100000"}}}}, jobsDS)
	wantContains(t, sql, `"id" IN ($1::uuid, $2::uuid) AND "flagged" = $3::boolean AND "budget_max_vnd" >= $4::numeric`)
	if len(args) != 4 {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_NullOps_TakeNoValue(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "title", Op: "is_null"}, {Column: "client_id", Op: "not_null"}}}, jobsDS)
	wantContains(t, sql, `WHERE "title" IS NULL AND "client_id" IS NOT NULL`)
	if len(args) != 0 {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_ValuesAreParameters(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "status", Op: "eq", Values: []string{"x' OR 1=1"}}}}, jobsDS)
	if strings.Contains(sql, "OR 1=1") {
		t.Fatalf("value leaked into SQL: %s", sql)
	}
	wantContains(t, sql, `"status" = $1::text`)
	if !reflect.DeepEqual(args, []any{"x' OR 1=1"}) {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_CountDistinctAndMinOnTime(t *testing.T) {
	sql, _, cols := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{
		{Agg: "count_distinct", Column: "client_id"}, {Agg: "min", Column: "created_at"}}}, jobsDS)
	wantContains(t, sql, `(count(DISTINCT "client_id"))::text AS "m0"`, `(min("created_at"))::text AS "m1"`)
	if strings.Contains(sql, "GROUP BY") || cols[1].Type != entity.ColumnTime {
		t.Fatalf("sql %s cols %+v", sql, cols)
	}
}

func TestBuildQuery_LimitAndOffset(t *testing.T) {
	sql, _, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Limit: 50, Offset: 100}, jobsDS)
	wantContains(t, sql, `LIMIT 51 OFFSET 100`)
}

func TestBuildQuery_InvalidSpecs(t *testing.T) {
	n := func(k int) []string {
		out := make([]string, k)
		for i := range out {
			out[i] = "x"
		}
		return out
	}
	count := []entity.Measure{{Agg: "count"}}
	cases := map[string]struct {
		spec entity.QuerySpec
		ds   entity.Dataset
	}{
		"UnknownColumn":      {entity.QuerySpec{Dataset: "jobs", Columns: []string{"nope"}}, jobsDS},
		"InjectedColumnName": {entity.QuerySpec{Dataset: "jobs", Columns: []string{"status; DROP TABLE x"}}, jobsDS},
		"WrongDataset":       {entity.QuerySpec{Dataset: "orders"}, jobsDS},
		"UnknownSortKey":     {entity.QuerySpec{Dataset: "jobs", Measures: count, Sort: []entity.Sort{{Key: "m9"}}}, jobsDS},
		"RawSortUnknown":     {entity.QuerySpec{Dataset: "jobs", Sort: []entity.Sort{{Key: "nope"}}}, jobsDS},
		"YearBucket":         {entity.QuerySpec{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "created_at", Bucket: "year"}}, Measures: count}, jobsDS},
		"BucketOnText":       {entity.QuerySpec{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "status", Bucket: "day"}}, Measures: count}, jobsDS},
		"UnknownAgg":         {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "median", Column: "budget_max_vnd"}}}, jobsDS},
		"SumOnText":          {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "sum", Column: "status"}}}, jobsDS},
		"MaxOnText":          {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "max", Column: "status"}}}, jobsDS},
		"CountWithColumn":    {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "count", Column: "status"}}}, jobsDS},
		"SumWithoutColumn":   {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "sum"}}}, jobsDS},
		"DimensionsOnly":     {entity.QuerySpec{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "status"}}}, jobsDS},
		"ColumnsInAggregate": {entity.QuerySpec{Dataset: "jobs", Columns: []string{"id"}, Measures: count}, jobsDS},
		"ContainsOnNumber":   {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "budget_max_vnd", Op: "contains", Values: []string{"1"}}}}, jobsDS},
		"GtOnText":           {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "gt", Values: []string{"a"}}}}, jobsDS},
		"HasOnText":          {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "has", Values: []string{"a"}}}}, jobsDS},
		"EqOnArray":          {entity.QuerySpec{Dataset: "users", Filters: []entity.Filter{{Column: "roles", Op: "eq", Values: []string{"ADMIN"}}}}, usersDS},
		"UnknownOp":          {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "like", Values: []string{"a"}}}}, jobsDS},
		"BadUUIDValue":       {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "id", Op: "eq", Values: []string{"abc"}}}}, jobsDS},
		"BadDate":            {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "created_at", Op: "eq", Values: []string{"2026-13-01"}}}}, jobsDS},
		"HexFloatNumber":     {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "budget_max_vnd", Op: "eq", Values: []string{"0x1p4"}}}}, jobsDS},
		"InfNumber":          {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "budget_max_vnd", Op: "eq", Values: []string{"Inf"}}}}, jobsDS},
		"BadBool":            {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "flagged", Op: "eq", Values: []string{"yes"}}}}, jobsDS},
		"BetweenOneValue":    {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "budget_max_vnd", Op: "between", Values: []string{"1"}}}}, jobsDS},
		"EqTwoValues":        {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "eq", Values: []string{"a", "b"}}}}, jobsDS},
		"InNoValue":          {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "in"}}}, jobsDS},
		"IsNullWithValue":    {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "is_null", Values: []string{"a"}}}}, jobsDS},
		"TooManyValues":      {entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{{Column: "status", Op: "in", Values: n(101)}}}, jobsDS},
		"TooManyDimensions":  {entity.QuerySpec{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "status"}, {Column: "flagged"}, {Column: "title"}, {Column: "client_id"}}, Measures: count}, jobsDS},
		"TooManyMeasures":    {entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "count"}, {Agg: "count"}, {Agg: "count"}, {Agg: "count"}, {Agg: "count"}, {Agg: "count"}}}, jobsDS},
		"TooManyFilters": {entity.QuerySpec{Dataset: "jobs", Filters: func() []entity.Filter {
			f := make([]entity.Filter, 11)
			for i := range f {
				f[i] = entity.Filter{Column: "title", Op: "is_null"}
			}
			return f
		}()}, jobsDS},
		"TooManyColumns":      {entity.QuerySpec{Dataset: "jobs", Columns: n(31)}, jobsDS},
		"LimitAboveMax":       {entity.QuerySpec{Dataset: "jobs", Limit: 1001}, jobsDS},
		"AggregateLimitAbove": {entity.QuerySpec{Dataset: "jobs", Measures: count, Limit: 501}, jobsDS},
		"NegativeLimit":       {entity.QuerySpec{Dataset: "jobs", Limit: -1}, jobsDS},
		"OffsetAboveMax":      {entity.QuerySpec{Dataset: "jobs", Offset: 100001}, jobsDS},
		"NegativeOffset":      {entity.QuerySpec{Dataset: "jobs", Offset: -1}, jobsDS},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, _, _, err := BuildQuery(c.spec, c.ds)
			if !errors.Is(err, ErrInvalidQuery) {
				t.Fatalf("want ErrInvalidQuery, got %v", err)
			}
		})
	}
}

// D7: money of different currencies (VND real, AVAX_WEI demo) is never aggregated together.
func TestBuildQuery_MoneyCurrencyRule(t *testing.T) {
	sum := []entity.Measure{{Agg: "sum", Column: "amount"}}
	cases := map[string]struct {
		spec entity.QuerySpec
		ok   bool
	}{
		"SumAmountWithoutCurrency_Invalid":   {entity.QuerySpec{Dataset: "orders", Measures: sum}, false},
		"MaxAmountWithoutCurrency_Invalid":   {entity.QuerySpec{Dataset: "orders", Measures: []entity.Measure{{Agg: "max", Column: "amount"}}}, false},
		"SumAmountInTwoCurrencies_Invalid":   {entity.QuerySpec{Dataset: "orders", Measures: sum, Filters: []entity.Filter{{Column: "currency", Op: "in", Values: []string{"VND", "AVAX_WEI"}}}}, false},
		"SumAmountNeqCurrency_Invalid":       {entity.QuerySpec{Dataset: "orders", Measures: sum, Filters: []entity.Filter{{Column: "currency", Op: "neq", Values: []string{"VND"}}}}, false},
		"SumAmountFilteredVND_OK":            {entity.QuerySpec{Dataset: "orders", Measures: sum, Filters: []entity.Filter{{Column: "currency", Op: "eq", Values: []string{"VND"}}}}, true},
		"SumAmountInSingleCurrency_OK":       {entity.QuerySpec{Dataset: "orders", Measures: sum, Filters: []entity.Filter{{Column: "currency", Op: "in", Values: []string{"VND"}}}}, true},
		"SumAmountGroupedByCurrency_OK":      {entity.QuerySpec{Dataset: "orders", Measures: sum, Dimensions: []entity.Dimension{{Column: "currency"}}}, true},
		"CountOrdersWithoutCurrency_OK":      {entity.QuerySpec{Dataset: "orders", Measures: []entity.Measure{{Agg: "count"}}}, true},
		"CountDistinctAmountWithoutCurrency": {entity.QuerySpec{Dataset: "orders", Measures: []entity.Measure{{Agg: "count_distinct", Column: "amount"}}}, true},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, _, _, err := BuildQuery(c.spec, ordersDS)
			if c.ok && err != nil {
				t.Fatalf("want ok, got %v", err)
			}
			if !c.ok && !errors.Is(err, ErrInvalidQuery) {
				t.Fatalf("want ErrInvalidQuery, got %v", err)
			}
		})
	}
}

func TestColumnTypeOf_MapsPostgresTypes(t *testing.T) {
	cases := map[string]entity.ColumnType{
		"bigint": entity.ColumnNumber, "numeric": entity.ColumnNumber, "integer": entity.ColumnNumber,
		"double precision": entity.ColumnNumber, "uuid": entity.ColumnID, "timestamp with time zone": entity.ColumnTime,
		"date": entity.ColumnTime, "boolean": entity.ColumnBool, "ARRAY": entity.ColumnArray,
		"text": entity.ColumnText, "character varying": entity.ColumnText,
	}
	for pg, want := range cases {
		if got := ColumnTypeOf(pg); got != want {
			t.Errorf("%s: got %s want %s", pg, got, want)
		}
	}
}

func TestColumnTypeOf_UserDefined_IsText(t *testing.T) {
	if got := ColumnTypeOf("USER-DEFINED"); got != entity.ColumnText {
		t.Fatalf("got %s", got)
	}
}

func TestBuildQuery_OtherComparisons(t *testing.T) {
	sql, args, _ := mustBuild(t, entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{
		{Column: "budget_max_vnd", Op: "between", Values: []string{"10", "20.5"}},
		{Column: "status", Op: "neq", Values: []string{"draft"}},
		{Column: "created_at", Op: "eq", Values: []string{"2026-11-01T00:00:00Z"}},
		{Column: "created_at", Op: "neq", Values: []string{"2026-11-02T00:00:00Z"}},
		{Column: "created_at", Op: "gte", Values: []string{"2026-11-01"}},
		{Column: "created_at", Op: "gt", Values: []string{"2026-11-01T08:00:00Z"}},
		{Column: "created_at", Op: "between", Values: []string{"2026-11-01", "2026-11-03T00:00:00Z"}},
		{Column: "created_at", Op: "in", Values: []string{"2026-11-01T00:00:00Z"}},
	}}, jobsDS)
	wantContains(t, sql,
		`("budget_max_vnd" >= $1::numeric AND "budget_max_vnd" <= $2::numeric)`,
		`"status" <> $3::text`,
		`"created_at" = $4::timestamptz`,
		`"created_at" <> $5::timestamptz`,
		`"created_at" >= $6::timestamptz`,
		`"created_at" > $7::timestamptz`,
		`("created_at" >= $8::timestamptz AND "created_at" <= $9::timestamptz)`,
		`"created_at" IN ($10::timestamptz)`)
	if len(args) != 10 {
		t.Fatalf("args %v", args)
	}
}

func TestBuildQuery_InvalidValuesInsideInAndBetween(t *testing.T) {
	for name, f := range map[string]entity.Filter{
		"InBadUUID":         {Column: "id", Op: "in", Values: []string{"abc"}},
		"InBadTime":         {Column: "created_at", Op: "in", Values: []string{"yesterday"}},
		"BetweenBadLow":     {Column: "budget_max_vnd", Op: "between", Values: []string{"x", "1"}},
		"BetweenBadHigh":    {Column: "budget_max_vnd", Op: "between", Values: []string{"1", "x"}},
		"BetweenBadTimeHi":  {Column: "created_at", Op: "between", Values: []string{"2026-11-01", "soon"}},
		"FilterUnknownCol":  {Column: "nope", Op: "eq", Values: []string{"1"}},
		"DimUnknownCol":     {},
		"MeasureUnknownCol": {},
	} {
		t.Run(name, func(t *testing.T) {
			spec := entity.QuerySpec{Dataset: "jobs", Filters: []entity.Filter{f}}
			switch name {
			case "DimUnknownCol":
				spec = entity.QuerySpec{Dataset: "jobs", Dimensions: []entity.Dimension{{Column: "nope"}}, Measures: []entity.Measure{{Agg: "count"}}}
			case "MeasureUnknownCol":
				spec = entity.QuerySpec{Dataset: "jobs", Measures: []entity.Measure{{Agg: "sum", Column: "nope"}}}
			}
			if _, _, _, err := BuildQuery(spec, jobsDS); !errors.Is(err, ErrInvalidQuery) {
				t.Fatalf("want ErrInvalidQuery, got %v", err)
			}
		})
	}
}
