package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Errors returned by RBACUsecase.
var (
	ErrRoleNotFound       = errors.New("role not found")
	ErrPermissionNotFound = errors.New("permission not found")
	ErrAccountNotFound    = errors.New("account not found")
	ErrForbidden          = errors.New("forbidden")
	ErrScopeViolation     = errors.New("scope violation (OWN-scope resource owned by another account)")
	ErrRoleNotSelectable  = errors.New("role cannot be self-selected")
	ErrStaffRoleForbidden = errors.New("only a higher-ranked admin can change staff roles, and never their own")
)

// PersonaRoles are the marketplace roles a user may pick for themselves
// (onboarding / "become a seller"). Exactly one is active at a time;
// privileged roles (ADMIN, MODERATOR, ...) are only granted by admins.
var PersonaRoles = []string{"CLIENT", "FREELANCER", "BOTH"}

// RoleSandbox opens the testnet wallet module to an account (ADR-054). Only
// admins grant it; escrow-service and asset-service follow it through
// TopicSandboxChanged because a seller's role is not in the buyer's token.
const RoleSandbox = "SANDBOX"

// TopicSandboxChanged is published in the same transaction as the role change.
const TopicSandboxChanged = "account.sandbox_changed"

// PermissionDecision is the result of CheckPermission. Failure reasons are
// surfaced via Reason so handlers / middleware can attach them to audit logs.
type PermissionDecision struct {
	Allowed bool
	Reason  string
}

// RBACUsecase exposes role + permission management plus the three-layer
// permission check used by the middleware.
type RBACUsecase struct {
	accounts repository.AccountRepository
	rbac     repository.RBACRepository
	tx       repository.Tx // required for RoleSandbox changes (role + event commit together)
	now      func() time.Time
}

// NewRBACUsecase constructs an RBACUsecase.
func NewRBACUsecase(accounts repository.AccountRepository, rbac repository.RBACRepository) *RBACUsecase {
	return &RBACUsecase{accounts: accounts, rbac: rbac, now: time.Now}
}

// SetTx enables RoleSandbox changes.
func (u *RBACUsecase) SetTx(tx repository.Tx) { u.tx = tx }

// setSandbox changes the role and records the event atomically.
func (u *RBACUsecase) setSandbox(ctx context.Context, accountID uuid.UUID, roleID int, sandbox bool, by *uuid.UUID) error {
	if u.tx == nil {
		return errors.New("transaction manager not configured")
	}
	return u.tx.WithinTx(ctx, func(r repository.Repos) error {
		var err error
		if sandbox {
			err = r.RBAC.AssignRole(ctx, accountID, roleID, by)
		} else {
			err = r.RBAC.RevokeRole(ctx, accountID, roleID)
		}
		if err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, TopicSandboxChanged, map[string]any{
			"event_id": uuid.New(), "account_id": accountID, "sandbox": sandbox, "at": u.now().UTC(),
		})
	})
}

// ListRoles returns every role in the system.
func (u *RBACUsecase) ListRoles(ctx context.Context) ([]entity.Role, error) {
	return u.rbac.ListRoles(ctx)
}

// ListPermissions returns every permission in the system.
func (u *RBACUsecase) ListPermissions(ctx context.Context) ([]entity.Permission, error) {
	return u.rbac.ListPermissions(ctx)
}

// AccountRoles returns the active roles assigned to an account.
func (u *RBACUsecase) AccountRoles(ctx context.Context, accountID uuid.UUID) ([]entity.Role, error) {
	return u.rbac.AccountRoles(ctx, accountID)
}

// AccountPermissions returns the de-duplicated permission codes an account
// gets from its current role assignments.
func (u *RBACUsecase) AccountPermissions(ctx context.Context, accountID uuid.UUID) ([]string, error) {
	return u.rbac.AccountPermissionCodes(ctx, accountID)
}

// staffRank orders the staff roles. Any other role ranks 0 and is not guarded here.
var staffRank = map[string]int{"MODERATOR": 1, "ADMIN": 2, "SUPER_ADMIN": 3}

func (u *RBACUsecase) rankOf(ctx context.Context, id uuid.UUID) (int, error) {
	roles, err := u.rbac.AccountRoles(ctx, id)
	if err != nil {
		return 0, err
	}
	top := 0
	for _, r := range roles {
		top = max(top, staffRank[r.Code])
	}
	return top, nil
}

// checkStaffChange enforces the staff hierarchy on granting or revoking a staff role. The /admin/rbac
// routes only require ADMIN_VIEW_ALL, which ADMIN holds, so without this an ADMIN could make itself
// SUPER_ADMIN or strip every other admin. Ranks are read from the DB, not from the caller's token.
// A SUPER_ADMIN manages any other account; anyone else must outrank both the role and the target.
// Nobody changes their own staff roles (so the last SUPER_ADMIN cannot remove itself either).
func (u *RBACUsecase) checkStaffChange(ctx context.Context, by *uuid.UUID, target uuid.UUID, roleCode string) error {
	need := staffRank[roleCode]
	if need == 0 {
		return nil
	}
	if by == nil || *by == target {
		return ErrStaffRoleForbidden
	}
	callerRank, err := u.rankOf(ctx, *by)
	if err != nil {
		return fmt.Errorf("RBACUsecase.checkStaffChange: %w", err)
	}
	if callerRank == staffRank["SUPER_ADMIN"] {
		return nil
	}
	targetRank, err := u.rankOf(ctx, target)
	if err != nil {
		return fmt.Errorf("RBACUsecase.checkStaffChange: %w", err)
	}
	if callerRank <= need || callerRank <= targetRank {
		return ErrStaffRoleForbidden
	}
	return nil
}

// AssignRole grants a role (by code) to an account. assignedBy is the caller.
func (u *RBACUsecase) AssignRole(ctx context.Context, accountID uuid.UUID, roleCode string, assignedBy *uuid.UUID) error {
	role, err := u.rbac.GetRoleByCode(ctx, strings.ToUpper(roleCode))
	if errors.Is(err, repository.ErrNotFound) {
		return ErrRoleNotFound
	}
	if err != nil {
		return fmt.Errorf("RBACUsecase.AssignRole: %w", err)
	}
	if _, err := u.accounts.GetByID(ctx, accountID); errors.Is(err, repository.ErrNotFound) {
		return ErrAccountNotFound
	} else if err != nil {
		return fmt.Errorf("RBACUsecase.AssignRole: %w", err)
	}
	if err := u.checkStaffChange(ctx, assignedBy, accountID, role.Code); err != nil {
		return err
	}
	if role.Code == RoleSandbox {
		if err := u.setSandbox(ctx, accountID, role.ID, true, assignedBy); err != nil {
			return fmt.Errorf("RBACUsecase.AssignRole: %w", err)
		}
		return nil
	}
	if err := u.rbac.AssignRole(ctx, accountID, role.ID, assignedBy); err != nil {
		return fmt.Errorf("RBACUsecase.AssignRole: %w", err)
	}
	return nil
}

// SelectPersona makes code the account's only active persona role; any other
// role the account holds is untouched.
func (u *RBACUsecase) SelectPersona(ctx context.Context, accountID uuid.UUID, code string) error {
	code = strings.ToUpper(strings.TrimSpace(code))
	if !slices.Contains(PersonaRoles, code) {
		return ErrRoleNotSelectable
	}
	var target *entity.Role
	var others []int
	for _, c := range PersonaRoles {
		role, err := u.rbac.GetRoleByCode(ctx, c)
		if errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("RBACUsecase.SelectPersona: role %s not seeded: %w", c, ErrRoleNotFound)
		}
		if err != nil {
			return fmt.Errorf("RBACUsecase.SelectPersona: %w", err)
		}
		if c == code {
			target = role
		} else {
			others = append(others, role.ID)
		}
	}
	if _, err := u.accounts.GetByID(ctx, accountID); errors.Is(err, repository.ErrNotFound) {
		return ErrAccountNotFound
	} else if err != nil {
		return fmt.Errorf("RBACUsecase.SelectPersona: %w", err)
	}
	if err := u.rbac.ReplaceRole(ctx, accountID, target.ID, others, &accountID); err != nil {
		return fmt.Errorf("RBACUsecase.SelectPersona: %w", err)
	}
	return nil
}

// RevokeRole deactivates an account_role link (soft-revoke; keeps audit trail). by is the caller.
func (u *RBACUsecase) RevokeRole(ctx context.Context, accountID uuid.UUID, roleCode string, by *uuid.UUID) error {
	role, err := u.rbac.GetRoleByCode(ctx, strings.ToUpper(roleCode))
	if errors.Is(err, repository.ErrNotFound) {
		return ErrRoleNotFound
	}
	if err != nil {
		return fmt.Errorf("RBACUsecase.RevokeRole: %w", err)
	}
	if err := u.checkStaffChange(ctx, by, accountID, role.Code); err != nil {
		return err
	}
	if role.Code == RoleSandbox {
		if err := u.setSandbox(ctx, accountID, role.ID, false, nil); err != nil {
			return fmt.Errorf("RBACUsecase.RevokeRole: %w", err)
		}
		return nil
	}
	if err := u.rbac.RevokeRole(ctx, accountID, role.ID); err != nil {
		return fmt.Errorf("RBACUsecase.RevokeRole: %w", err)
	}
	return nil
}

// CheckPermission implements the three-layer check from the architecture doc:
//  1. DB role -> permission edge exists?
//  2. Account is NOT on-chain banned?
//  3. If the permission's scope is OWN, the caller must own resourceOwner.
//
// resourceOwnerID may be uuid.Nil for ALL-scope permissions; in that case the
// scope check is skipped. The decision is returned as a struct so the caller
// (typically middleware) can record the reason in the audit log.
func (u *RBACUsecase) CheckPermission(
	ctx context.Context,
	accountID uuid.UUID,
	permissionCode string,
	resourceOwnerID uuid.UUID,
) (PermissionDecision, error) {
	perm, err := u.rbac.GetPermissionByCode(ctx, permissionCode)
	if errors.Is(err, repository.ErrNotFound) {
		return PermissionDecision{Reason: "permission code unknown"}, ErrPermissionNotFound
	}
	if err != nil {
		return PermissionDecision{}, fmt.Errorf("RBACUsecase.CheckPermission: %w", err)
	}

	// Layer 1 — DB permission edge.
	has, err := u.rbac.AccountHasPermission(ctx, accountID, perm.Code)
	if err != nil {
		return PermissionDecision{}, fmt.Errorf("RBACUsecase.CheckPermission: lookup: %w", err)
	}
	if !has {
		return PermissionDecision{Reason: "no role grants this permission"}, nil
	}

	// Layer 2 — on-chain ban (cached in accounts.on_chain_banned).
	acct, err := u.accounts.GetByID(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return PermissionDecision{Reason: "account not found"}, ErrAccountNotFound
	}
	if err != nil {
		return PermissionDecision{}, fmt.Errorf("RBACUsecase.CheckPermission: account: %w", err)
	}
	if accountIsBanned(acct, time.Now()) || acct.OnChainBanned {
		return PermissionDecision{Reason: "account banned (on-chain or DB)"}, nil
	}
	if acct.Status == entity.StatusSuspended {
		return PermissionDecision{Reason: "account suspended"}, nil
	}
	if acct.DeletionRequestedAt != nil {
		return PermissionDecision{Reason: "account deletion pending"}, nil
	}

	// Layer 3 — scope.
	if perm.Scope == entity.ScopeOwn && resourceOwnerID != uuid.Nil && resourceOwnerID != accountID {
		return PermissionDecision{Reason: "OWN scope: resource owned by another account"}, ErrScopeViolation
	}

	return PermissionDecision{Allowed: true}, nil
}
