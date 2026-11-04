package usecase

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ErrInvalidQuery wraps every rejected admin QuerySpec (400 VALIDATION_ERROR).
var ErrInvalidQuery = errors.New("invalid query")

const (
	maxQueryColumns  = 30
	maxDimensions    = 3
	maxMeasures      = 5
	maxFilters       = 10
	maxFilterValues  = 100
	defaultLimit     = 100
	maxRawLimit      = 1000
	maxAggregateRows = 500
	maxOffset        = 100000
)

// moneyColumns hold amounts whose meaning depends on the row's currency (ADR-036 D7).
var moneyColumns = map[string]bool{"amount": true, "platform_fee": true, "seller_net": true}

// numberRe is stricter than strconv.ParseFloat, which also takes "0x1p4" and "Inf".
var numberRe = regexp.MustCompile(`^-?[0-9]+(\.[0-9]+)?$`)

func invalidQuery(format string, a ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidQuery, fmt.Sprintf(format, a...))
}

// ColumnTypeOf maps information_schema.columns.data_type to a ColumnType.
func ColumnTypeOf(pgDataType string) entity.ColumnType {
	switch {
	case pgDataType == "smallint", pgDataType == "integer", pgDataType == "bigint", pgDataType == "numeric",
		pgDataType == "real", pgDataType == "double precision":
		return entity.ColumnNumber
	case pgDataType == "uuid":
		return entity.ColumnID
	case pgDataType == "date", strings.HasPrefix(pgDataType, "timestamp"):
		return entity.ColumnTime
	case pgDataType == "boolean":
		return entity.ColumnBool
	case pgDataType == "ARRAY":
		return entity.ColumnArray
	}
	return entity.ColumnText
}

func ident(name string) string { return pgx.Identifier{name}.Sanitize() }

type queryBuilder struct {
	ds    entity.Dataset
	types map[string]entity.ColumnType
	args  []any
}

func (b *queryBuilder) typeOf(column string) (entity.ColumnType, error) {
	t, ok := b.types[column]
	if !ok {
		return "", invalidQuery("unknown column %q in dataset %q", column, b.ds.Name)
	}
	return t, nil
}

// param appends a value and returns its typed placeholder.
func (b *queryBuilder) param(v string, cast string) string {
	b.args = append(b.args, v)
	return fmt.Sprintf("$%d::%s", len(b.args), cast)
}

// BuildQuery validates spec against ds and builds parameterized SQL over
// admin_read.<ds>. Identifiers come only from ds; every value is a parameter.
// The caller runs it with TimeZone Asia/Ho_Chi_Minh (date buckets and dates).
func BuildQuery(spec entity.QuerySpec, ds entity.Dataset) (string, []any, []entity.ResultColumn, error) {
	if spec.Dataset != ds.Name {
		return "", nil, nil, invalidQuery("unknown dataset %q", spec.Dataset)
	}
	aggregate := len(spec.Measures) > 0
	switch {
	case len(spec.Columns) > maxQueryColumns:
		return "", nil, nil, invalidQuery("at most %d columns", maxQueryColumns)
	case len(spec.Dimensions) > maxDimensions:
		return "", nil, nil, invalidQuery("at most %d dimensions", maxDimensions)
	case len(spec.Measures) > maxMeasures:
		return "", nil, nil, invalidQuery("at most %d measures", maxMeasures)
	case len(spec.Filters) > maxFilters:
		return "", nil, nil, invalidQuery("at most %d filters", maxFilters)
	case spec.Offset < 0 || spec.Offset > maxOffset:
		return "", nil, nil, invalidQuery("offset must be 0..%d", maxOffset)
	case aggregate && len(spec.Columns) > 0:
		return "", nil, nil, invalidQuery("columns are for raw queries; use dimensions with measures")
	case !aggregate && len(spec.Dimensions) > 0:
		return "", nil, nil, invalidQuery("dimensions need at least one measure")
	}
	maxLimit := maxRawLimit
	if aggregate {
		maxLimit = maxAggregateRows
	}
	limit := spec.Limit
	if limit < 0 || limit > maxLimit {
		return "", nil, nil, invalidQuery("limit must be 1..%d", maxLimit)
	}
	if limit == 0 {
		limit = defaultLimit
	}

	b := &queryBuilder{ds: ds, types: make(map[string]entity.ColumnType, len(ds.Columns))}
	for _, c := range ds.Columns {
		b.types[c.Name] = c.Type
	}

	var selects, groupBy []string
	var cols []entity.ResultColumn
	sortExpr := map[string]string{} // aggregate output key -> expression
	if aggregate {
		for i, d := range spec.Dimensions {
			t, err := b.typeOf(d.Column)
			if err != nil {
				return "", nil, nil, err
			}
			expr := ident(d.Column)
			if d.Bucket != "" {
				if t != entity.ColumnTime {
					return "", nil, nil, invalidQuery("bucket needs a time column, %q is %s", d.Column, t)
				}
				if d.Bucket != "day" && d.Bucket != "week" && d.Bucket != "month" {
					return "", nil, nil, invalidQuery("bucket must be day, week or month")
				}
				expr = fmt.Sprintf("date_trunc('%s', %s)", d.Bucket, expr)
			}
			key := fmt.Sprintf("d%d", i)
			selects = append(selects, fmt.Sprintf("(%s)::text AS %s", expr, ident(key)))
			groupBy = append(groupBy, expr)
			sortExpr[key] = expr
			cols = append(cols, entity.ResultColumn{Key: key, Column: d.Column, Bucket: d.Bucket, Type: t})
		}
		for i, m := range spec.Measures {
			expr, t, err := b.measure(m)
			if err != nil {
				return "", nil, nil, err
			}
			key := fmt.Sprintf("m%d", i)
			selects = append(selects, fmt.Sprintf("(%s)::text AS %s", expr, ident(key)))
			sortExpr[key] = expr
			cols = append(cols, entity.ResultColumn{Key: key, Column: m.Column, Agg: m.Agg, Type: t})
		}
		if err := checkCurrency(spec, b.types); err != nil {
			return "", nil, nil, err
		}
	} else {
		names := spec.Columns
		if len(names) == 0 {
			for _, c := range ds.Columns {
				names = append(names, c.Name)
			}
		}
		for _, n := range names {
			t, err := b.typeOf(n)
			if err != nil {
				return "", nil, nil, err
			}
			selects = append(selects, fmt.Sprintf("(%s)::text AS %s", ident(n), ident(n)))
			cols = append(cols, entity.ResultColumn{Key: n, Column: n, Type: t})
		}
	}

	var where []string
	for _, f := range spec.Filters {
		cond, err := b.filter(f)
		if err != nil {
			return "", nil, nil, err
		}
		where = append(where, cond)
	}

	order, err := b.order(spec, aggregate, sortExpr)
	if err != nil {
		return "", nil, nil, err
	}

	var sql strings.Builder
	sql.WriteString("SELECT " + strings.Join(selects, ", "))
	sql.WriteString(" FROM " + pgx.Identifier{"admin_read", ds.Name}.Sanitize())
	if len(where) > 0 {
		sql.WriteString(" WHERE " + strings.Join(where, " AND "))
	}
	if len(groupBy) > 0 {
		sql.WriteString(" GROUP BY " + strings.Join(groupBy, ", "))
	}
	if len(order) > 0 {
		sql.WriteString(" ORDER BY " + strings.Join(order, ", "))
	}
	// one extra row tells the caller the result was truncated
	fmt.Fprintf(&sql, " LIMIT %d OFFSET %d", limit+1, spec.Offset)
	return sql.String(), b.args, cols, nil
}

func (b *queryBuilder) measure(m entity.Measure) (string, entity.ColumnType, error) {
	if m.Agg == "count" {
		if m.Column != "" {
			return "", "", invalidQuery("count takes no column; use count_distinct")
		}
		return "count(*)", entity.ColumnNumber, nil
	}
	if m.Column == "" {
		return "", "", invalidQuery("%s needs a column", m.Agg)
	}
	t, err := b.typeOf(m.Column)
	if err != nil {
		return "", "", err
	}
	col := ident(m.Column)
	switch m.Agg {
	case "count_distinct":
		return fmt.Sprintf("count(DISTINCT %s)", col), entity.ColumnNumber, nil
	case "sum", "avg":
		if t != entity.ColumnNumber {
			return "", "", invalidQuery("%s needs a number column, %q is %s", m.Agg, m.Column, t)
		}
		return fmt.Sprintf("%s(%s)", m.Agg, col), entity.ColumnNumber, nil
	case "min", "max":
		if t != entity.ColumnNumber && t != entity.ColumnTime {
			return "", "", invalidQuery("%s needs a number or time column, %q is %s", m.Agg, m.Column, t)
		}
		return fmt.Sprintf("%s(%s)", m.Agg, col), t, nil
	}
	return "", "", invalidQuery("unknown aggregate %q", m.Agg)
}

// checkCurrency refuses sum/avg/min/max of money unless one currency is fixed (ADR-036 D7).
func checkCurrency(spec entity.QuerySpec, types map[string]entity.ColumnType) error {
	if _, ok := types["currency"]; !ok {
		return nil
	}
	money := false
	for _, m := range spec.Measures {
		switch m.Agg {
		case "sum", "avg", "min", "max":
			money = money || moneyColumns[m.Column]
		}
	}
	if !money {
		return nil
	}
	for _, d := range spec.Dimensions {
		if d.Column == "currency" {
			return nil
		}
	}
	for _, f := range spec.Filters {
		if f.Column == "currency" && (f.Op == "eq" || f.Op == "in") && len(f.Values) == 1 {
			return nil
		}
	}
	return invalidQuery("group or filter by a single currency before aggregating money")
}

var opTypes = map[string][]entity.ColumnType{
	"eq":       {entity.ColumnNumber, entity.ColumnText, entity.ColumnID, entity.ColumnTime, entity.ColumnBool},
	"neq":      {entity.ColumnNumber, entity.ColumnText, entity.ColumnID, entity.ColumnTime, entity.ColumnBool},
	"in":       {entity.ColumnNumber, entity.ColumnText, entity.ColumnID, entity.ColumnTime, entity.ColumnBool},
	"gt":       {entity.ColumnNumber, entity.ColumnTime},
	"gte":      {entity.ColumnNumber, entity.ColumnTime},
	"lt":       {entity.ColumnNumber, entity.ColumnTime},
	"lte":      {entity.ColumnNumber, entity.ColumnTime},
	"between":  {entity.ColumnNumber, entity.ColumnTime},
	"contains": {entity.ColumnText},
	"has":      {entity.ColumnArray},
	"is_null":  {entity.ColumnNumber, entity.ColumnText, entity.ColumnID, entity.ColumnTime, entity.ColumnBool, entity.ColumnArray},
	"not_null": {entity.ColumnNumber, entity.ColumnText, entity.ColumnID, entity.ColumnTime, entity.ColumnBool, entity.ColumnArray},
}

func (b *queryBuilder) filter(f entity.Filter) (string, error) {
	t, err := b.typeOf(f.Column)
	if err != nil {
		return "", err
	}
	allowed, ok := opTypes[f.Op]
	if !ok {
		return "", invalidQuery("unknown operator %q", f.Op)
	}
	okType := false
	for _, a := range allowed {
		okType = okType || a == t
	}
	if !okType {
		return "", invalidQuery("operator %s does not apply to %q (%s)", f.Op, f.Column, t)
	}
	n := len(f.Values)
	switch f.Op {
	case "is_null", "not_null":
		if n != 0 {
			return "", invalidQuery("%s takes no value", f.Op)
		}
	case "between":
		if n != 2 {
			return "", invalidQuery("between takes 2 values")
		}
	case "in":
		if n < 1 || n > maxFilterValues {
			return "", invalidQuery("in takes 1..%d values", maxFilterValues)
		}
	default:
		if n != 1 {
			return "", invalidQuery("%s takes 1 value", f.Op)
		}
	}

	col := ident(f.Column)
	switch f.Op {
	case "is_null":
		return col + " IS NULL", nil
	case "not_null":
		return col + " IS NOT NULL", nil
	case "has":
		return b.param(f.Values[0], "text") + " = ANY(" + col + ")", nil
	case "contains":
		r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
		return col + ` ILIKE '%' || ` + b.param(r.Replace(f.Values[0]), "text") + ` || '%' ESCAPE '\'`, nil
	case "in":
		ps := make([]string, n)
		for i, v := range f.Values {
			p, err := b.value(t, v)
			if err != nil {
				return "", err
			}
			ps[i] = p
		}
		return col + " IN (" + strings.Join(ps, ", ") + ")", nil
	}

	if t == entity.ColumnTime {
		return b.timeFilter(col, f.Op, f.Values)
	}
	switch f.Op {
	case "between":
		lo, err := b.value(t, f.Values[0])
		if err != nil {
			return "", err
		}
		hi, err := b.value(t, f.Values[1])
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("(%s >= %s AND %s <= %s)", col, lo, col, hi), nil
	}
	p, err := b.value(t, f.Values[0])
	if err != nil {
		return "", err
	}
	return col + " " + map[string]string{"eq": "=", "neq": "<>", "gt": ">", "gte": ">=", "lt": "<", "lte": "<="}[f.Op] + " " + p, nil
}

// timeFilter treats a YYYY-MM-DD value as the whole day (ADR-036 D5): an
// upper bound becomes "< next day", so between 01..30 keeps all of day 30.
func (b *queryBuilder) timeFilter(col, op string, values []string) (string, error) {
	dateOnly, next, err := parseTimeValue(values[0])
	if err != nil {
		return "", err
	}
	v := values[0]
	switch op {
	case "eq", "neq":
		if !dateOnly {
			return col + map[string]string{"eq": " = ", "neq": " <> "}[op] + b.param(v, "timestamptz"), nil
		}
		cond := fmt.Sprintf("(%s >= %s AND %s < %s)", col, b.param(v, "timestamptz"), col, b.param(next, "timestamptz"))
		if op == "neq" {
			return "NOT " + cond, nil
		}
		return cond, nil
	case "gt":
		if dateOnly {
			return col + " >= " + b.param(next, "timestamptz"), nil
		}
		return col + " > " + b.param(v, "timestamptz"), nil
	case "gte":
		return col + " >= " + b.param(v, "timestamptz"), nil
	case "lt":
		return col + " < " + b.param(v, "timestamptz"), nil
	case "lte":
		if dateOnly {
			return col + " < " + b.param(next, "timestamptz"), nil
		}
		return col + " <= " + b.param(v, "timestamptz"), nil
	}
	// between
	hiDateOnly, hiNext, err := parseTimeValue(values[1])
	if err != nil {
		return "", err
	}
	lo := col + " >= " + b.param(v, "timestamptz")
	if hiDateOnly {
		return "(" + lo + " AND " + col + " < " + b.param(hiNext, "timestamptz") + ")", nil
	}
	return "(" + lo + " AND " + col + " <= " + b.param(values[1], "timestamptz") + ")", nil
}

func parseTimeValue(v string) (dateOnly bool, next string, err error) {
	if d, e := time.Parse("2006-01-02", v); e == nil {
		return true, d.AddDate(0, 0, 1).Format("2006-01-02"), nil
	}
	if _, e := time.Parse(time.RFC3339, v); e == nil {
		return false, "", nil
	}
	return false, "", invalidQuery("time value %q must be YYYY-MM-DD or RFC 3339", v)
}

// value checks v against the column type and returns its placeholder.
func (b *queryBuilder) value(t entity.ColumnType, v string) (string, error) {
	switch t {
	case entity.ColumnNumber:
		if !numberRe.MatchString(v) {
			return "", invalidQuery("%q is not a number", v)
		}
		return b.param(v, "numeric"), nil
	case entity.ColumnID:
		if _, err := uuid.Parse(v); err != nil {
			return "", invalidQuery("%q is not a uuid", v)
		}
		return b.param(v, "uuid"), nil
	case entity.ColumnBool:
		if v != "true" && v != "false" {
			return "", invalidQuery("%q is not true or false", v)
		}
		return b.param(v, "boolean"), nil
	case entity.ColumnTime:
		if _, _, err := parseTimeValue(v); err != nil {
			return "", err
		}
		return b.param(v, "timestamptz"), nil
	}
	return b.param(v, "text"), nil
}

// order resolves the sort keys and appends tie-breakers so paging is stable (ADR-036 D5).
func (b *queryBuilder) order(spec entity.QuerySpec, aggregate bool, keys map[string]string) ([]string, error) {
	sorts := spec.Sort
	if len(sorts) == 0 {
		switch {
		case aggregate && len(spec.Dimensions) > 0 && keys["d0"] != "" && b.types[spec.Dimensions[0].Column] == entity.ColumnTime:
			sorts = []entity.Sort{{Key: "d0"}}
		case aggregate:
			sorts = []entity.Sort{{Key: "m0", Desc: true}}
		case b.types["created_at"] != "":
			sorts = []entity.Sort{{Key: "created_at", Desc: true}}
		}
	}
	var out []string
	used := map[string]bool{}
	for _, s := range sorts {
		var expr string
		if aggregate {
			e, ok := keys[s.Key]
			if !ok {
				return nil, invalidQuery("unknown sort key %q", s.Key)
			}
			expr = e
		} else {
			if _, err := b.typeOf(s.Key); err != nil {
				return nil, invalidQuery("unknown sort key %q", s.Key)
			}
			expr = ident(s.Key)
		}
		used[s.Key] = true
		if s.Desc {
			expr += " DESC"
		}
		out = append(out, expr)
	}
	if aggregate {
		for i := range spec.Dimensions {
			if k := fmt.Sprintf("d%d", i); !used[k] {
				out = append(out, keys[k])
			}
		}
	} else if _, ok := b.types["id"]; ok && !used["id"] {
		out = append(out, ident("id"))
	}
	return out, nil
}
