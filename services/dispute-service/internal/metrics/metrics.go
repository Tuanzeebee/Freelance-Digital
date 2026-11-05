// Package metrics is a minimal Prometheus exporter (text format 0.0.4) on the
// standard library: labelled counters and histograms, plain gauges refreshed
// right before each scrape. Copied from escrow-service (services are separate
// modules); GaugeVec is the addition (backlog by status).
//
// ponytail: no client_golang (CLAUDE.md: no new deps without asking); swap in
// prometheus/client_golang if summaries or process metrics are needed.
package metrics

import (
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
)

var (
	regMu    sync.Mutex
	registry []collector
	hooks    []func()
)

type collector interface{ write(w io.Writer) }

func register(c collector) {
	regMu.Lock()
	defer regMu.Unlock()
	registry = append(registry, c)
}

var escaper = strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`)

// labels renders {a="x",b="y"}; extra is appended verbatim (used for le=).
func labels(names, values []string, extra string) string {
	parts := make([]string, 0, len(names)+1)
	for i, n := range names {
		v := ""
		if i < len(values) {
			v = values[i]
		}
		parts = append(parts, n+`="`+escaper.Replace(v)+`"`)
	}
	if extra != "" {
		parts = append(parts, extra)
	}
	if len(parts) == 0 {
		return ""
	}
	return "{" + strings.Join(parts, ",") + "}"
}

// key joins label values into a map key (\xff never appears in them).
func key(values []string) string { return strings.Join(values, "\xff") }

// Counter is a monotonically increasing value per label set.
type Counter struct {
	name, help string
	kind       string // counter | gauge (GaugeVec)
	labelNames []string

	mu   sync.Mutex
	vals map[string]float64
	lvs  map[string][]string
}

// NewCounter registers a counter; call Inc with one value per label name.
func NewCounter(name, help string, labelNames ...string) *Counter {
	c := &Counter{name: name, help: help, kind: "counter", labelNames: labelNames, vals: map[string]float64{}, lvs: map[string][]string{}}
	register(c)
	return c
}

// GaugeVec is a labelled gauge: Set replaces the value of one label set.
type GaugeVec struct{ c *Counter }

// NewGaugeVec registers a labelled gauge.
func NewGaugeVec(name, help string, labelNames ...string) *GaugeVec {
	c := &Counter{name: name, help: help, kind: "gauge", labelNames: labelNames, vals: map[string]float64{}, lvs: map[string][]string{}}
	register(c)
	return &GaugeVec{c}
}

// Set sets the value for one label set.
func (g *GaugeVec) Set(v float64, labelValues ...string) {
	k := key(labelValues)
	g.c.mu.Lock()
	defer g.c.mu.Unlock()
	g.c.vals[k] = v
	g.c.lvs[k] = append([]string(nil), labelValues...)
}

func (c *Counter) Inc(labelValues ...string) { c.Add(1, labelValues...) }

// Add increases the counter by v (≥ 0).
func (c *Counter) Add(v float64, labelValues ...string) {
	k := key(labelValues)
	c.mu.Lock()
	defer c.mu.Unlock()
	c.vals[k] += v
	if _, ok := c.lvs[k]; !ok {
		c.lvs[k] = append([]string(nil), labelValues...)
	}
}

func (c *Counter) write(w io.Writer) {
	c.mu.Lock()
	defer c.mu.Unlock()
	fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s %s\n", c.name, c.help, c.name, c.kind)
	for _, k := range sortedKeys(c.vals) {
		fmt.Fprintf(w, "%s%s %g\n", c.name, labels(c.labelNames, c.lvs[k], ""), c.vals[k])
	}
}

// Histogram counts observations into cumulative buckets per label set.
type Histogram struct {
	name, help string
	labelNames []string
	buckets    []float64

	mu     sync.Mutex
	series map[string]*series
}

type series struct {
	lvs    []string
	counts []uint64 // per bucket, non-cumulative
	count  uint64
	sum    float64
}

// DurationBuckets suit request/job latencies in seconds (5ms … 5min).
var DurationBuckets = []float64{.005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5, 10, 30, 60, 120, 300}

// NewHistogram registers a histogram with ascending bucket upper bounds.
func NewHistogram(name, help string, buckets []float64, labelNames ...string) *Histogram {
	h := &Histogram{name: name, help: help, labelNames: labelNames, buckets: buckets, series: map[string]*series{}}
	register(h)
	return h
}

func (h *Histogram) Observe(v float64, labelValues ...string) {
	k := key(labelValues)
	h.mu.Lock()
	defer h.mu.Unlock()
	s, ok := h.series[k]
	if !ok {
		s = &series{lvs: append([]string(nil), labelValues...), counts: make([]uint64, len(h.buckets))}
		h.series[k] = s
	}
	for i, ub := range h.buckets {
		if v <= ub {
			s.counts[i]++
			break
		}
	}
	s.count++
	s.sum += v
}

func (h *Histogram) write(w io.Writer) {
	h.mu.Lock()
	defer h.mu.Unlock()
	fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s histogram\n", h.name, h.help, h.name)
	for _, k := range sortedKeys(h.series) {
		s := h.series[k]
		var cum uint64
		for i, ub := range h.buckets {
			cum += s.counts[i]
			fmt.Fprintf(w, "%s_bucket%s %d\n", h.name, labels(h.labelNames, s.lvs, fmt.Sprintf(`le="%g"`, ub)), cum)
		}
		fmt.Fprintf(w, "%s_bucket%s %d\n", h.name, labels(h.labelNames, s.lvs, `le="+Inf"`), s.count)
		fmt.Fprintf(w, "%s_sum%s %g\n", h.name, labels(h.labelNames, s.lvs, ""), s.sum)
		fmt.Fprintf(w, "%s_count%s %d\n", h.name, labels(h.labelNames, s.lvs, ""), s.count)
	}
}

func sortedKeys[V any](m map[string]V) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// Gauge is a single value that can go up and down.
type Gauge struct {
	name, help string

	mu sync.Mutex
	v  float64
}

// NewGauge registers an unlabelled gauge.
func NewGauge(name, help string) *Gauge {
	g := &Gauge{name: name, help: help}
	register(g)
	return g
}

func (g *Gauge) Set(v float64) {
	g.mu.Lock()
	g.v = v
	g.mu.Unlock()
}

func (g *Gauge) write(w io.Writer) {
	g.mu.Lock()
	defer g.mu.Unlock()
	fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s gauge\n%s %g\n", g.name, g.help, g.name, g.name, g.v)
}

// BeforeScrape registers fn to refresh gauges at the start of every Write.
func BeforeScrape(fn func()) {
	regMu.Lock()
	defer regMu.Unlock()
	hooks = append(hooks, fn)
}

// Write renders every registered metric.
func Write(w io.Writer) {
	regMu.Lock()
	cs := append([]collector(nil), registry...)
	hs := append([]func(){}, hooks...)
	regMu.Unlock()
	for _, h := range hs {
		h()
	}
	for _, c := range cs {
		c.write(w)
	}
}

// Handler serves GET /metrics.
func Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		Write(w)
	})
}

// The service's metrics (ADR-006 Phase 9). Label values are always from
// fixed sets (routing keys, route templates, job names, statuses) — never IDs.
var (
	QueueHandled = NewCounter("dispute_queue_messages_total",
		"Consumed messages by routing key and outcome (ok|dropped|requeue|dead).", "routing_key", "result")
	QueueDuration   = NewHistogram("dispute_queue_handle_seconds", "Handler duration per routing key.", DurationBuckets, "routing_key")
	OutboxPublished = NewCounter("dispute_outbox_published_total", "Outbox events relayed to RabbitMQ.")
	OutboxErrors    = NewCounter("dispute_outbox_errors_total", "Outbox relay rounds that failed.")
	JobRuns         = NewCounter("dispute_worker_job_runs_total", "Worker job rounds by job and result (ok|error).", "job", "result")
	JobItems        = NewCounter("dispute_worker_job_items_total", "Cases/batches a worker job acted on.", "job")
	HTTPRequests    = NewCounter("http_requests_total", "HTTP requests by route template and status.", "method", "route", "status")
	HTTPDuration    = NewHistogram("http_request_duration_seconds", "HTTP latency by route template.", DurationBuckets, "method", "route")

	// Refreshed from the DB on each dispute-worker scrape (spec §14 Phase 9:
	// SLA, backlog, AI–human agreement).
	Backlog         = NewGaugeVec("dispute_cases_open", "Open cases waiting on staff or a deadline, by status.", "status")
	SLAOverdue      = NewGauge("dispute_cases_sla_overdue", "Staff-owned cases past their review deadline (IN_REVIEW, AWAITING_APPROVAL, APPEALED, IN_APPEAL_REVIEW).")
	OldestOverdue   = NewGauge("dispute_cases_oldest_overdue_seconds", "How far past its deadline the most overdue staff case is.")
	Frozen          = NewGauge("dispute_assets_frozen", "Violation cases currently freezing their asset.")
	AIComparable    = NewGauge("dispute_ai_decisions_comparable", "Human decisions with a comparable AI recommendation.")
	AIAgreement     = NewGauge("dispute_ai_agreement_ratio", "Share of comparable human decisions that matched the AI (0 when none).")
	AnchorLag       = NewGauge("dispute_anchor_lag_seconds", "Age of the oldest case event not yet anchored on chain (0 = all anchored).")
	AnchorFailed    = NewGauge("dispute_anchor_batches_failed", "Anchor batches currently FAILED (retried automatically).")
	OutboxBacklog   = NewGauge("dispute_outbox_backlog", "Outbox rows not yet published.")
	ArbiterWallets  = NewGaugeVec("dispute_arbiter_wallets", "Staff arbiter wallets by state (pending, active, revoked).", "state")
	OpsScrapeErrors = NewCounter("dispute_ops_scrape_errors_total", "Scrapes whose DB gauge refresh failed (gauges keep last values).")
)
