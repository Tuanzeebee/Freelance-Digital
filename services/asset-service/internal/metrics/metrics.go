// Package metrics is a minimal Prometheus exporter (text format 0.0.4) on the
// standard library: labelled counters and histograms, nothing else.
//
// ponytail: no client_golang (CLAUDE.md: no new deps without asking); swap in
// prometheus/client_golang if gauges/summaries or process metrics are needed.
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
	labelNames []string

	mu   sync.Mutex
	vals map[string]float64
	lvs  map[string][]string
}

// NewCounter registers a counter; call Inc with one value per label name.
func NewCounter(name, help string, labelNames ...string) *Counter {
	c := &Counter{name: name, help: help, labelNames: labelNames, vals: map[string]float64{}, lvs: map[string][]string{}}
	register(c)
	return c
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
	fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s counter\n", c.name, c.help, c.name)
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

// Write renders every registered metric.
func Write(w io.Writer) {
	regMu.Lock()
	cs := append([]collector(nil), registry...)
	regMu.Unlock()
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

// The service's metrics (spec v2 §13 / Phase 7). Label values are always from
// fixed sets (routing keys, route templates, known verdicts) — never IDs.
var (
	QueueHandled = NewCounter("asset_queue_messages_total",
		"Consumed messages by routing key and outcome (ok|dropped|requeue|dead).", "routing_key", "result")
	QueueDuration = NewHistogram("asset_queue_handle_seconds",
		"Handler duration per routing key (asset.process = bundle pipeline).", DurationBuckets, "routing_key")
	OutboxPublished = NewCounter("asset_outbox_published_total", "Outbox events relayed to RabbitMQ.")
	OutboxErrors    = NewCounter("asset_outbox_errors_total", "Outbox relay rounds that failed.")
	ScanErrors      = NewCounter("asset_clamav_errors_total", "ClamAV scans that errored (not infections).")
	Infected        = NewCounter("asset_malware_detected_total", "Bundles rejected by ClamAV.")
	Verdicts        = NewCounter("asset_detection_verdicts_total", "ai-service verdicts received.", "verdict")
	HTTPRequests    = NewCounter("http_requests_total", "HTTP requests by route template and status.", "method", "route", "status")
	HTTPDuration    = NewHistogram("http_request_duration_seconds", "HTTP latency by route template.", DurationBuckets, "method", "route")
)

// EvidenceIntegrityFailed counts sealed originals that no longer decrypt or re-hash to their
// content hash on the evidence re-check (PE-1 Part B).
var EvidenceIntegrityFailed = NewCounter("asset_evidence_integrity_failed_total", "Sealed originals that failed the evidence re-check.")

// PreviewFailures counts previews that ended FAILED by a fault or a sweep (PE-1 Part E), by
// strategy and error code; both labels come from closed sets (usecase.previewFailureLabels).
// Superseded and owner-deleted previews are lifecycle steps and are not counted.
var PreviewFailures = NewCounter("asset_preview_failures_total", "Previews that ended FAILED, by strategy and error code.", "strategy", "code")
