package usecase

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// Errors the HTTP handler maps onto status codes.
var (
	ErrValidation      = errors.New("validation failed")                             // 400
	ErrNotFound        = errors.New("case not found")                                // 404 (also for outsiders)
	ErrForbidden       = errors.New("not allowed for this case")                     // 403
	ErrInvalidState    = errors.New("case is not in a state that allows this")       // 409
	ErrEvidenceLimit   = errors.New("evidence limit reached for this case")          // 409
	ErrUploadMismatch  = errors.New("uploaded file does not match the declared one") // 400
	ErrScanUnavailable = errors.New("malware scanner unavailable, retry later")      // 503
	ErrClaimed         = errors.New("another moderator holds this case")             // 409
	ErrNotClaimed      = errors.New("claim the case before deciding it")             // 409
	ErrUseDispute      = errors.New("you have an open dispute on this asset")        // 409
	ErrRateLimited     = errors.New("too many reports, try again tomorrow")          // 429
	ErrMailUnavailable = errors.New("could not send the confirmation email")         // 503
)

// Viewer is the caller, from the gateway-signed identity headers.
type Viewer struct {
	AccountID  uuid.UUID
	Moderator  bool // MODERATOR
	Admin      bool // ADMIN or SUPER_ADMIN
	SuperAdmin bool // SUPER_ADMIN (recorded as decided_via=superadmin)
}

// Roles of a viewer inside one case.
const (
	roleBuyer     = "buyer"
	roleSeller    = "seller"
	roleReporter  = "reporter"
	roleModerator = "moderator"
	roleAdmin     = "admin"
)

// roleIn is how v takes part in c; "" means an outsider (who gets 404, so a
// case number reveals nothing). Being a party wins over being staff.
func roleIn(c *entity.Case, v Viewer) string {
	switch {
	case c.BuyerID != nil && *c.BuyerID == v.AccountID:
		return roleBuyer
	case c.SellerID == v.AccountID:
		return roleSeller
	case v.Admin:
		return roleAdmin
	case v.Moderator:
		return roleModerator
	}
	return ""
}

// reporterLookup is implemented by repository.Store and repository.Tx.
type reporterLookup interface {
	IsReporter(ctx context.Context, caseID, accountID uuid.UUID) (bool, error)
}

// roleFor is roleIn plus the registered reporters of a violation. A reporter
// who is also staff stays a reporter: nobody reviews a case they reported (§10).
func roleFor(ctx context.Context, q reporterLookup, c *entity.Case, v Viewer) (string, error) {
	role := roleIn(c, v)
	if c.Kind != entity.KindViolation || (role != "" && !isStaff(role)) {
		return role, nil
	}
	rep, err := q.IsReporter(ctx, c.ID, v.AccountID)
	if err != nil {
		return "", err
	}
	if rep {
		return roleReporter, nil
	}
	return role, nil
}

func isStaff(role string) bool { return role == roleModerator || role == roleAdmin }

func actorOf(role string) entity.Actor {
	switch role {
	case roleBuyer:
		return entity.ActorBuyer
	case roleSeller:
		return entity.ActorSeller
	case roleReporter:
		return entity.ActorReporter
	case roleAdmin:
		return entity.ActorAdmin
	}
	return entity.ActorModerator
}

// closedStatuses accept no more messages or evidence.
var closedStatuses = map[entity.Status]bool{
	entity.StatusClosed: true, entity.StatusFinal: true, entity.StatusWithdrawn: true, entity.StatusRejected: true,
}
