package entity

import (
	"time"

	"github.com/google/uuid"
)

// Scope constants for permission.scope column.
const (
	ScopeOwn  = "OWN"
	ScopeAll  = "ALL"
	ScopeTeam = "TEAM"
)

// Module groups related functions (e.g. ASSET, ESCROW, ADMIN).
type Module struct {
	ID          int    `json:"id"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	IsActive    bool   `json:"is_active"`
	SortOrder   int    `json:"sort_order"`
}

// Function is one API endpoint (HTTP method + path).
type Function struct {
	ID          int    `json:"id"`
	ModuleID    int    `json:"module_id"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	HTTPMethod  string `json:"http_method,omitempty"`
	APIPath     string `json:"api_path,omitempty"`
	Description string `json:"description,omitempty"`
	IsActive    bool   `json:"is_active"`
}

// Permission is the smallest grantable unit. Convention:
//
//	MODULE_FUNCTION_SCOPE  (e.g. ASSET_CREATE_OWN, DISPUTE_RESOLVE_ALL)
type Permission struct {
	ID          int    `json:"id"`
	FunctionID  int    `json:"function_id"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	Scope       string `json:"scope"`
	Description string `json:"description,omitempty"`
}

// Role aggregates a set of permissions for assignment to accounts.
type Role struct {
	ID          int       `json:"id"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	Description string    `json:"description,omitempty"`
	IsSystem    bool      `json:"is_system"`
	IsActive    bool      `json:"is_active"`
	CreatedAt   time.Time `json:"created_at"`
}

// AccountRole links accounts to roles, optionally with an expiry.
type AccountRole struct {
	AccountID  uuid.UUID  `json:"account_id"`
	RoleID     int        `json:"role_id"`
	RoleCode   string     `json:"role_code,omitempty"`
	AssignedAt time.Time  `json:"assigned_at"`
	AssignedBy *uuid.UUID `json:"assigned_by,omitempty"`
	ExpiresAt  *time.Time `json:"expires_at,omitempty"`
	IsActive   bool       `json:"is_active"`
}
