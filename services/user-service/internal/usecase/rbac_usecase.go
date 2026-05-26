package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"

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
)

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
}

// NewRBACUsecase constructs an RBACUsecase.
func NewRBACUsecase(accounts repository.AccountRepository, rbac repository.RBACRepository) *RBACUsecase {
	return &RBACUsecase{accounts: accounts, rbac: rbac}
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

// AssignRole grants a role (by code) to an account.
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
	if err := u.rbac.AssignRole(ctx, accountID, role.ID, assignedBy); err != nil {
		return fmt.Errorf("RBACUsecase.AssignRole: %w", err)
	}
	return nil
}

// RevokeRole deactivates an account_role link (soft-revoke; keeps audit trail).
func (u *RBACUsecase) RevokeRole(ctx context.Context, accountID uuid.UUID, roleCode string) error {
	role, err := u.rbac.GetRoleByCode(ctx, strings.ToUpper(roleCode))
	if errors.Is(err, repository.ErrNotFound) {
		return ErrRoleNotFound
	}
	if err != nil {
		return fmt.Errorf("RBACUsecase.RevokeRole: %w", err)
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
	if acct.IsBanned || acct.OnChainBanned {
		return PermissionDecision{Reason: "account banned (on-chain or DB)"}, nil
	}

	// Layer 3 — scope.
	if perm.Scope == entity.ScopeOwn && resourceOwnerID != uuid.Nil && resourceOwnerID != accountID {
		return PermissionDecision{Reason: "OWN scope: resource owned by another account"}, ErrScopeViolation
	}

	return PermissionDecision{Allowed: true}, nil
}
