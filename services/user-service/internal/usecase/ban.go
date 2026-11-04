package usecase

import (
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// accountIsBanned is the one DB-ban check (ADR-036 D11): a ban with a
// ban_until in the past has expired, with no job needed to clear it.
// admin_read.users computes is_banned the same way.
func accountIsBanned(a *entity.Account, now time.Time) bool {
	return a.IsBanned && (a.BanUntil == nil || a.BanUntil.After(now))
}
