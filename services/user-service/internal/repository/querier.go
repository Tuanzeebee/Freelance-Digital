package repository

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Querier is the subset of pgx satisfied by both *pgxpool.Pool and pgx.Tx,
// letting every repository run against the pool or inside a transaction
// without knowing which.
type Querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Repos bundles transaction-scoped repository instances handed to WithinTx
// callbacks (CLAUDE.md: multi-step operations MUST run in a transaction).
type Repos struct {
	Accounts    AccountRepository
	RBAC        RBACRepository
	Refresh     RefreshTokenRepository
	Outbox      OutboxRepository
	Wallets     WalletRepository
	TOTP        TOTPRepository
	OAuth       OAuthRepository
	Profiles    ProfileRepository
	Skills      SkillRepository
	Reviews     ReviewRepository
	Portfolio   PortfolioRepository
	KYC         KYCRepository
	Privy       PrivyRepository
	Onboarding  OnboardingRepository
	Purge       AccountPurgeRepository
	OAuthServer OAuthServerRepository
}

// NewRepos binds every repository to the given Querier.
func NewRepos(q Querier) Repos {
	return Repos{
		Accounts:    NewAccountRepository(q),
		RBAC:        NewRBACRepository(q),
		Refresh:     NewRefreshTokenRepository(q),
		Outbox:      NewOutboxRepository(q),
		Wallets:     NewWalletRepository(q),
		TOTP:        NewTOTPRepository(q),
		OAuth:       NewOAuthRepository(q),
		Profiles:    NewProfileRepository(q),
		Skills:      NewSkillRepository(q),
		Reviews:     NewReviewRepository(q),
		Portfolio:   NewPortfolioRepository(q),
		KYC:         NewKYCRepository(q),
		Privy:       NewPrivyRepository(q),
		Onboarding:  NewOnboardingRepository(q),
		Purge:       NewAccountPurgeRepository(q),
		OAuthServer: NewOAuthServerRepository(q),
	}
}

// Tx runs multi-repository units of work atomically.
type Tx interface {
	WithinTx(ctx context.Context, fn func(r Repos) error) error
}

type pgTx struct {
	pool *pgxpool.Pool
}

// NewTx returns a pgx-backed Tx.
func NewTx(pool *pgxpool.Pool) Tx { return &pgTx{pool: pool} }

// WithinTx begins a transaction, exposes tx-bound repos to fn, and commits —
// rolling back on error or panic.
func (t *pgTx) WithinTx(ctx context.Context, fn func(r Repos) error) error {
	tx, err := t.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("repository.WithinTx: begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }() // no-op after commit

	if err := fn(NewRepos(tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("repository.WithinTx: commit: %w", err)
	}
	return nil
}
