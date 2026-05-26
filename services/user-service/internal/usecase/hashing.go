package usecase

import (
	"fmt"

	"golang.org/x/crypto/bcrypt"
)

// HashPassword bcrypts the given plaintext at the given cost.
func HashPassword(plain string, cost int) (string, error) {
	if cost == 0 {
		cost = bcrypt.DefaultCost
	}
	b, err := bcrypt.GenerateFromPassword([]byte(plain), cost)
	if err != nil {
		return "", fmt.Errorf("HashPassword: %w", err)
	}
	return string(b), nil
}

// VerifyPassword returns nil on match, an error otherwise.
func VerifyPassword(hash, plain string) error {
	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)); err != nil {
		return fmt.Errorf("VerifyPassword: %w", err)
	}
	return nil
}
