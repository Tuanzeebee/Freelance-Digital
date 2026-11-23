package usecase

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// StatsRange is the [From, To) range of a stats request (spec §API).
type StatsRange = repository.StatsRange

const maxStatsSpan = 1096 * 24 * time.Hour

// ParseStatsRange applies the stats query rules: RFC3339 from/to, to defaults
// to now and from to to−12 months, all=true drops from, limit 1–500 (10).
// ponytail: copied in job-service and billing-service; move to packages/ if a fourth service needs it.
func ParseStatsRange(from, to, all, limit string, now time.Time) (StatsRange, error) {
	r := StatsRange{To: now, Limit: 10}
	bad := func(what string) (StatsRange, error) {
		return StatsRange{}, fmt.Errorf("ParseStatsRange: %s: %w", what, ErrValidation)
	}
	if to != "" {
		t, err := time.Parse(time.RFC3339, to)
		if err != nil {
			return bad("to")
		}
		r.To = t
	}
	switch all {
	case "":
		f := r.To.AddDate(0, -12, 0)
		if from != "" {
			t, err := time.Parse(time.RFC3339, from)
			if err != nil {
				return bad("from")
			}
			f = t
		}
		if f.After(r.To) {
			return bad("from after to")
		}
		if r.To.Sub(f) > maxStatsSpan {
			return bad("range over 1096 days")
		}
		r.From = &f
	case "true":
		if from != "" {
			return bad("all with from")
		}
	default:
		return bad("all")
	}
	if limit != "" {
		n, err := strconv.Atoi(limit)
		if err != nil || n < 1 || n > 500 {
			return bad("limit")
		}
		r.Limit = n
	}
	return r, nil
}

// Stats is GET /me/escrow-stats for the viewer's own account.
func (u *OrderUsecase) Stats(ctx context.Context, viewer Viewer, r StatsRange) (*repository.EscrowStats, error) {
	s, err := u.store.EscrowStats(ctx, viewer.AccountID, r)
	if err != nil {
		return nil, fmt.Errorf("OrderUsecase.Stats: %w", err)
	}
	return s, nil
}
