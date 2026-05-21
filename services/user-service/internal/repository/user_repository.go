package repository

import (
	"context"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// UserRepository defines the persistence contract for users.
// Concrete PostgreSQL implementation should live alongside this interface.
type UserRepository interface {
	GetByID(ctx context.Context, id string) (*entity.User, error)
	Create(ctx context.Context, u *entity.User) error
}
