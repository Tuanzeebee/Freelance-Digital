package metrics

import (
	"strings"
	"testing"
)

func TestWrite_CounterAndHistogram_PrometheusTextFormat(t *testing.T) {
	c := NewCounter("test_events_total", "Events.", "kind")
	c.Inc(`a"b`)
	c.Add(2, `a"b`)
	h := NewHistogram("test_seconds", "Latency.", []float64{0.1, 1}, "op")
	h.Observe(0.05, "x")
	h.Observe(0.5, "x")
	h.Observe(5, "x")

	var sb strings.Builder
	Write(&sb)
	out := sb.String()
	for _, want := range []string{
		"# TYPE test_events_total counter\n",
		`test_events_total{kind="a\"b"} 3` + "\n", // escaped quote, summed
		"# TYPE test_seconds histogram\n",
		`test_seconds_bucket{op="x",le="0.1"} 1` + "\n",
		`test_seconds_bucket{op="x",le="1"} 2` + "\n", // cumulative
		`test_seconds_bucket{op="x",le="+Inf"} 3` + "\n",
		`test_seconds_sum{op="x"} 5.55` + "\n",
		`test_seconds_count{op="x"} 3` + "\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}

func TestWrite_GaugeRefreshedBeforeScrape(t *testing.T) {
	g := NewGauge("test_backlog", "Backlog.")
	n := 0.0
	BeforeScrape(func() { n++; g.Set(n) })
	var sb strings.Builder
	Write(&sb)
	sb.Reset()
	Write(&sb)
	if out := sb.String(); !strings.Contains(out, "# TYPE test_backlog gauge\ntest_backlog 2\n") {
		t.Errorf("gauge not refreshed per scrape:\n%s", out)
	}
}

func TestWrite_GaugeVec_SetReplacesPerLabel(t *testing.T) {
	g := NewGaugeVec("test_open", "Open.", "status")
	g.Set(3, "IN_REVIEW")
	g.Set(1, "IN_REVIEW")
	g.Set(0, "APPEALED")
	var sb strings.Builder
	Write(&sb)
	out := sb.String()
	for _, want := range []string{"# TYPE test_open gauge\n", `test_open{status="IN_REVIEW"} 1` + "\n", `test_open{status="APPEALED"} 0` + "\n"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}
