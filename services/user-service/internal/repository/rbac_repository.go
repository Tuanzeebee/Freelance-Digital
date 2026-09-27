package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// RBACRepository wraps the queries used by the RBAC usecase.
type RBACRepository interface {
	ListRoles(ctx context.Context) ([]entity.Role, error)
	ListPermissions(ctx context.Context) ([]entity.Permission, error)
	GetRoleByCode(ctx context.Context, code string) (*entity.Role, error)
	GetPermissionByCode(ctx context.Context, code string) (*entity.Permission, error)

	AccountRoles(ctx context.Context, accountID uuid.UUID) ([]entity.Role, error)
	AccountPermissionCodes(ctx context.Context, accountID uuid.UUID) ([]string, error)
	AccountHasPermission(ctx context.Context, accountID uuid.UUID, permCode string) (bool, error)

	AssignRole(ctx context.Context, accountID uuid.UUID, roleID int, assignedBy *uuid.UUID) error
	RevokeRole(ctx context.Context, accountID uuid.UUID, roleID int) error
	// ReplaceRole grants roleID and revokes revokeRoleIDs (except roleID) in
	// one atomic statement.
	ReplaceRole(ctx context.Context, accountID uuid.UUID, roleID int, revokeRoleIDs []int, assignedBy *uuid.UUID) error
}

type pgRBACRepository struct {
	pool Querier
}

// NewRBACRepository returns a Postgres-backed RBACRepository.
func NewRBACRepository(pool Querier) RBACRepository {
	return &pgRBACRepository{pool: pool}
}

func (r *pgRBACRepository) ListRoles(ctx context.Context) ([]entity.Role, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, code, name, description, is_system, is_active, created_at
		 FROM roles ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.ListRoles: %w", err)
	}
	defer rows.Close()
	var out []entity.Role
	for rows.Next() {
		var r entity.Role
		var desc *string
		if err := rows.Scan(&r.ID, &r.Code, &r.Name, &desc, &r.IsSystem, &r.IsActive, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("pgRBACRepository.ListRoles scan: %w", err)
		}
		r.Description = strPtr(desc)
		out = append(out, r)
	}
	return out, rows.Err()
}

func (r *pgRBACRepository) ListPermissions(ctx context.Context) ([]entity.Permission, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, function_id, code, name, scope, description
		 FROM permissions ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.ListPermissions: %w", err)
	}
	defer rows.Close()
	var out []entity.Permission
	for rows.Next() {
		var p entity.Permission
		var desc *string
		if err := rows.Scan(&p.ID, &p.FunctionID, &p.Code, &p.Name, &p.Scope, &desc); err != nil {
			return nil, fmt.Errorf("pgRBACRepository.ListPermissions scan: %w", err)
		}
		p.Description = strPtr(desc)
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *pgRBACRepository) GetRoleByCode(ctx context.Context, code string) (*entity.Role, error) {
	var role entity.Role
	var desc *string
	err := r.pool.QueryRow(ctx,
		`SELECT id, code, name, description, is_system, is_active, created_at
		 FROM roles WHERE code = $1`, code).
		Scan(&role.ID, &role.Code, &role.Name, &desc, &role.IsSystem, &role.IsActive, &role.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.GetRoleByCode: %w", err)
	}
	role.Description = strPtr(desc)
	return &role, nil
}

func (r *pgRBACRepository) GetPermissionByCode(ctx context.Context, code string) (*entity.Permission, error) {
	var p entity.Permission
	var desc *string
	err := r.pool.QueryRow(ctx,
		`SELECT id, function_id, code, name, scope, description
		 FROM permissions WHERE code = $1`, code).
		Scan(&p.ID, &p.FunctionID, &p.Code, &p.Name, &p.Scope, &desc)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.GetPermissionByCode: %w", err)
	}
	p.Description = strPtr(desc)
	return &p, nil
}

func (r *pgRBACRepository) AccountRoles(ctx context.Context, accountID uuid.UUID) ([]entity.Role, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT r.id, r.code, r.name, r.description, r.is_system, r.is_active, r.created_at
		FROM roles r
		JOIN account_roles ar ON ar.role_id = r.id
		WHERE ar.account_id = $1
		  AND ar.is_active = TRUE
		  AND (ar.expires_at IS NULL OR ar.expires_at > NOW())
		ORDER BY r.id`, accountID)
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.AccountRoles: %w", err)
	}
	defer rows.Close()
	var out []entity.Role
	for rows.Next() {
		var role entity.Role
		var desc *string
		if err := rows.Scan(&role.ID, &role.Code, &role.Name, &desc, &role.IsSystem, &role.IsActive, &role.CreatedAt); err != nil {
			return nil, fmt.Errorf("pgRBACRepository.AccountRoles scan: %w", err)
		}
		role.Description = strPtr(desc)
		out = append(out, role)
	}
	return out, rows.Err()
}

func (r *pgRBACRepository) AccountPermissionCodes(ctx context.Context, accountID uuid.UUID) ([]string, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT DISTINCT p.code
		FROM permissions p
		JOIN role_permissions rp ON rp.permission_id = p.id
		JOIN account_roles ar    ON ar.role_id = rp.role_id
		WHERE ar.account_id = $1
		  AND ar.is_active = TRUE
		  AND (ar.expires_at IS NULL OR ar.expires_at > NOW())
		ORDER BY p.code`, accountID)
	if err != nil {
		return nil, fmt.Errorf("pgRBACRepository.AccountPermissionCodes: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			return nil, fmt.Errorf("pgRBACRepository.AccountPermissionCodes scan: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *pgRBACRepository) AccountHasPermission(ctx context.Context, accountID uuid.UUID, permCode string) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM permissions p
			JOIN role_permissions rp ON rp.permission_id = p.id
			JOIN account_roles ar    ON ar.role_id = rp.role_id
			WHERE ar.account_id = $1
			  AND ar.is_active = TRUE
			  AND (ar.expires_at IS NULL OR ar.expires_at > NOW())
			  AND p.code = $2
		)`, accountID, permCode).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("pgRBACRepository.AccountHasPermission: %w", err)
	}
	return exists, nil
}

func (r *pgRBACRepository) AssignRole(ctx context.Context, accountID uuid.UUID, roleID int, assignedBy *uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO account_roles (account_id, role_id, assigned_by, is_active)
		VALUES ($1, $2, $3, TRUE)
		ON CONFLICT (account_id, role_id) DO UPDATE
		SET is_active = TRUE, assigned_at = NOW(), assigned_by = EXCLUDED.assigned_by`,
		accountID, roleID, assignedBy)
	if err != nil {
		return fmt.Errorf("pgRBACRepository.AssignRole: %w", err)
	}
	return nil
}

func (r *pgRBACRepository) RevokeRole(ctx context.Context, accountID uuid.UUID, roleID int) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE account_roles SET is_active = FALSE
		 WHERE account_id = $1 AND role_id = $2`,
		accountID, roleID)
	if err != nil {
		return fmt.Errorf("pgRBACRepository.RevokeRole: %w", err)
	}
	return nil
}

func (r *pgRBACRepository) ReplaceRole(ctx context.Context, accountID uuid.UUID, roleID int, revokeRoleIDs []int, assignedBy *uuid.UUID) error {
	// Data-modifying CTE: the grant and the revokes commit or fail together.
	_, err := r.pool.Exec(ctx, `
		WITH granted AS (
			INSERT INTO account_roles (account_id, role_id, assigned_by, is_active)
			VALUES ($1, $2, $3, TRUE)
			ON CONFLICT (account_id, role_id) DO UPDATE
			SET is_active = TRUE, assigned_at = NOW(), assigned_by = EXCLUDED.assigned_by
			RETURNING role_id
		)
		UPDATE account_roles SET is_active = FALSE
		WHERE account_id = $1 AND role_id = ANY($4::int[]) AND role_id <> $2 AND is_active`,
		accountID, roleID, assignedBy, revokeRoleIDs)
	if err != nil {
		return fmt.Errorf("pgRBACRepository.ReplaceRole: %w", err)
	}
	return nil
}
