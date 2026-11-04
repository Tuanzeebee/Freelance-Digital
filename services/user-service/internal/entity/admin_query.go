package entity

import (
	"time"

	"github.com/google/uuid"
)

// ColumnType is the admin query engine's view of a Postgres column type (ADR-036).
type ColumnType string

const (
	ColumnNumber ColumnType = "number"
	ColumnText   ColumnType = "text"
	ColumnID     ColumnType = "id"
	ColumnTime   ColumnType = "time"
	ColumnBool   ColumnType = "bool"
	ColumnArray  ColumnType = "array"
)

// Column is one column of an admin_read view.
type Column struct {
	Name string     `json:"name"`
	Type ColumnType `json:"type"`
}

// Dataset is one admin_read view.
type Dataset struct {
	Name    string   `json:"name"`
	Columns []Column `json:"columns"`
}

// QuerySpec is one admin query over a single dataset: raw rows when Measures
// is empty, grouped aggregates otherwise.
type QuerySpec struct {
	Dataset    string      `json:"dataset"`
	Columns    []string    `json:"columns,omitempty"`
	Dimensions []Dimension `json:"dimensions,omitempty"`
	Measures   []Measure   `json:"measures,omitempty"`
	Filters    []Filter    `json:"filters,omitempty"`
	Sort       []Sort      `json:"sort,omitempty"`
	Limit      int         `json:"limit,omitempty"`
	Offset     int         `json:"offset,omitempty"`
}

// Dimension groups by a column; Bucket ("day", "week", "month") truncates a time column.
type Dimension struct {
	Column string `json:"column"`
	Bucket string `json:"bucket,omitempty"`
}

// Measure aggregates a column; Column is empty only for "count".
type Measure struct {
	Agg    string `json:"agg"`
	Column string `json:"column,omitempty"`
}

// Filter is one condition; filters are joined with AND.
type Filter struct {
	Column string   `json:"column"`
	Op     string   `json:"op"`
	Values []string `json:"values,omitempty"`
}

// Sort orders by a column name (raw) or an output key "d0".."m4" (aggregate).
type Sort struct {
	Key  string `json:"key"`
	Desc bool   `json:"desc,omitempty"`
}

// ResultColumn describes one output column; Key names it in the rows.
type ResultColumn struct {
	Key    string     `json:"key"`
	Column string     `json:"column,omitempty"`
	Agg    string     `json:"agg,omitempty"`
	Bucket string     `json:"bucket,omitempty"`
	Type   ColumnType `json:"type"`
}

// QueryResult carries every cell as text or null (ADR-036 D6).
type QueryResult struct {
	Columns   []ResultColumn `json:"columns"`
	Rows      [][]*string    `json:"rows"`
	Truncated bool           `json:"truncated"`
}

// BatchError is the error of one query of a batch.
type BatchError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// BatchItem is the outcome of one query of a batch: Data or Error.
type BatchItem struct {
	Data  *QueryResult `json:"data,omitempty"`
	Error *BatchError  `json:"error,omitempty"`
}

// Widget is one tile of a saved admin dashboard.
type Widget struct {
	ID    string    `json:"id"`
	Title string    `json:"title"`
	Viz   string    `json:"viz"`
	Size  int       `json:"size"`
	Query QuerySpec `json:"query"`
}

// Dashboard is a shared admin dashboard; Version guards concurrent edits (ADR-036 D10).
type Dashboard struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Widgets   []Widget  `json:"widgets"`
	Version   int       `json:"version"`
	UpdatedAt time.Time `json:"updated_at"`
}
