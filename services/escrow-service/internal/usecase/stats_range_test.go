package usecase

import (
	"errors"
	"testing"
	"time"
)

var statsNow = time.Date(2026, 11, 23, 3, 0, 0, 0, time.UTC)

func TestParseStatsRange_Empty_Defaults12Months(t *testing.T) {
	r, err := ParseStatsRange("", "", "", "", statsNow)
	if err != nil || r.From == nil || !r.From.Equal(statsNow.AddDate(0, -12, 0)) || !r.To.Equal(statsNow) || r.Limit != 10 {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestParseStatsRange_AllTrue_NoFrom(t *testing.T) {
	r, err := ParseStatsRange("", "", "true", "500", statsNow)
	if err != nil || r.From != nil || !r.To.Equal(statsNow) || r.Limit != 500 {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestParseStatsRange_FromEqualsTo_OK(t *testing.T) {
	r, err := ParseStatsRange("2026-11-01T00:00:00+07:00", "2026-10-31T17:00:00Z", "", "", statsNow)
	if err != nil || !r.From.Equal(r.To) {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestParseStatsRange_Invalid_Validation(t *testing.T) {
	for name, q := range map[string][4]string{
		"all with from":  {"2026-01-01T00:00:00Z", "", "true", ""},
		"all not true":   {"", "", "1", ""},
		"from after to":  {"2026-11-02T00:00:00Z", "2026-11-01T00:00:00Z", "", ""},
		"over 1096 days": {"2023-01-01T00:00:00Z", "2026-11-01T00:00:00Z", "", ""},
		"bad from":       {"2026-01-01", "", "", ""},
		"bad to":         {"", "yesterday", "", ""},
		"limit 0":        {"", "", "", "0"},
		"limit 501":      {"", "", "", "501"},
		"limit text":     {"", "", "", "ten"},
	} {
		if _, err := ParseStatsRange(q[0], q[1], q[2], q[3], statsNow); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: want ErrValidation, got %v", name, err)
		}
	}
}

func TestParseStatsRange_Exactly1096Days_OK(t *testing.T) {
	to := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	if _, err := ParseStatsRange(to.Add(-maxStatsSpan).Format(time.RFC3339), to.Format(time.RFC3339), "", "", statsNow); err != nil {
		t.Fatal(err)
	}
}
