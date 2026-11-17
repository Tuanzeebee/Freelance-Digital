package entity

import "github.com/google/uuid"

// PlanLimit is asset-service's copy of an account's plan limit (billing.entitlement.changed,
// ADR-048 §7). ProjectLimit nil is unlimited.
type PlanLimit struct {
	AccountID    uuid.UUID
	Plan         string
	ProjectLimit *int
	Version      int64
}
