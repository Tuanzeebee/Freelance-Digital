package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ErrDuplicate is returned when an insert violates a unique constraint —
// e.g. linking a wallet address that already belongs to an account.
var ErrDuplicate = errors.New("repository: duplicate")

// WalletRepository persists account_wallets rows (spec §2.2). Addresses are
// stored lowercase; the global UNIQUE(wallet_address) guarantees one wallet
// never links to two accounts.
type WalletRepository interface {
	Create(ctx context.Context, w *entity.AccountWallet) error
	GetByID(ctx context.Context, id uuid.UUID) (*entity.AccountWallet, error)
	GetByAddress(ctx context.Context, address string) (*entity.AccountWallet, error)
	ListByAccount(ctx context.Context, accountID uuid.UUID) ([]entity.AccountWallet, error)
	// ListAll pages every linked wallet — used only by the §6.1 NFT sync
	// fallback until the M13 indexer ships.
	ListAll(ctx context.Context, limit, offset int) ([]entity.AccountWallet, error)
	CountByAccount(ctx context.Context, accountID uuid.UUID) (int, error)
	Delete(ctx context.Context, id uuid.UUID) error
	SetPrimary(ctx context.Context, accountID, walletID uuid.UUID) error
	// SetType records the wallet software of an external wallet; an embedded
	// wallet keeps its type (ErrNotFound, like a wallet of another account).
	SetType(ctx context.Context, accountID, walletID uuid.UUID, walletType string) error
}

type pgWalletRepository struct {
	db Querier
}

// NewWalletRepository returns a Postgres-backed WalletRepository.
func NewWalletRepository(db Querier) WalletRepository {
	return &pgWalletRepository{db: db}
}

const walletColumns = `id, account_id, wallet_address, wallet_type, chain_id, label, is_primary, verified_at, created_at`

func scanWallet(row pgx.Row) (*entity.AccountWallet, error) {
	var w entity.AccountWallet
	var walletType, label *string
	if err := row.Scan(&w.ID, &w.AccountID, &w.WalletAddress, &walletType, &w.ChainID,
		&label, &w.IsPrimary, &w.VerifiedAt, &w.CreatedAt); err != nil {
		return nil, err
	}
	w.WalletType = strPtr(walletType)
	w.Label = strPtr(label)
	return &w, nil
}

func (r *pgWalletRepository) Create(ctx context.Context, w *entity.AccountWallet) error {
	if w.ID == uuid.Nil {
		w.ID = uuid.New()
	}
	if w.CreatedAt.IsZero() {
		w.CreatedAt = time.Now().UTC()
	}
	w.WalletAddress = strings.ToLower(w.WalletAddress)
	_, err := r.db.Exec(ctx, `
		INSERT INTO account_wallets (id, account_id, wallet_address, wallet_type, chain_id, label, is_primary, verified_at, created_at)
		VALUES ($1, $2, $3, NULLIF($4,''), $5, NULLIF($6,''), $7, $8, $9)`,
		w.ID, w.AccountID, w.WalletAddress, w.WalletType, w.ChainID, w.Label, w.IsPrimary, w.VerifiedAt, w.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" { // unique_violation
			return ErrDuplicate
		}
		return fmt.Errorf("pgWalletRepository.Create: %w", err)
	}
	return nil
}

func (r *pgWalletRepository) GetByID(ctx context.Context, id uuid.UUID) (*entity.AccountWallet, error) {
	row := r.db.QueryRow(ctx, `SELECT `+walletColumns+` FROM account_wallets WHERE id = $1`, id)
	w, err := scanWallet(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgWalletRepository.GetByID: %w", err)
	}
	return w, nil
}

func (r *pgWalletRepository) GetByAddress(ctx context.Context, address string) (*entity.AccountWallet, error) {
	row := r.db.QueryRow(ctx,
		`SELECT `+walletColumns+` FROM account_wallets WHERE LOWER(wallet_address) = LOWER($1)`, address)
	w, err := scanWallet(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgWalletRepository.GetByAddress: %w", err)
	}
	return w, nil
}

func (r *pgWalletRepository) ListByAccount(ctx context.Context, accountID uuid.UUID) ([]entity.AccountWallet, error) {
	rows, err := r.db.Query(ctx,
		`SELECT `+walletColumns+` FROM account_wallets WHERE account_id = $1 ORDER BY created_at`, accountID)
	if err != nil {
		return nil, fmt.Errorf("pgWalletRepository.ListByAccount: %w", err)
	}
	defer rows.Close()
	var out []entity.AccountWallet
	for rows.Next() {
		w, err := scanWallet(rows)
		if err != nil {
			return nil, fmt.Errorf("pgWalletRepository.ListByAccount scan: %w", err)
		}
		out = append(out, *w)
	}
	return out, rows.Err()
}

func (r *pgWalletRepository) ListAll(ctx context.Context, limit, offset int) ([]entity.AccountWallet, error) {
	rows, err := r.db.Query(ctx,
		`SELECT `+walletColumns+` FROM account_wallets ORDER BY created_at LIMIT $1 OFFSET $2`, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("pgWalletRepository.ListAll: %w", err)
	}
	defer rows.Close()
	var out []entity.AccountWallet
	for rows.Next() {
		w, err := scanWallet(rows)
		if err != nil {
			return nil, fmt.Errorf("pgWalletRepository.ListAll scan: %w", err)
		}
		out = append(out, *w)
	}
	return out, rows.Err()
}

func (r *pgWalletRepository) CountByAccount(ctx context.Context, accountID uuid.UUID) (int, error) {
	var n int
	if err := r.db.QueryRow(ctx,
		`SELECT COUNT(*) FROM account_wallets WHERE account_id = $1`, accountID).Scan(&n); err != nil {
		return 0, fmt.Errorf("pgWalletRepository.CountByAccount: %w", err)
	}
	return n, nil
}

func (r *pgWalletRepository) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.db.Exec(ctx, `DELETE FROM account_wallets WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("pgWalletRepository.Delete: %w", err)
	}
	return nil
}

// SetPrimary flips the primary flag to the given wallet, honoring the
// one_primary_per_account partial unique index (clear first, then set).
func (r *pgWalletRepository) SetPrimary(ctx context.Context, accountID, walletID uuid.UUID) error {
	if _, err := r.db.Exec(ctx,
		`UPDATE account_wallets SET is_primary = FALSE WHERE account_id = $1 AND is_primary`, accountID); err != nil {
		return fmt.Errorf("pgWalletRepository.SetPrimary clear: %w", err)
	}
	if _, err := r.db.Exec(ctx,
		`UPDATE account_wallets SET is_primary = TRUE WHERE id = $1 AND account_id = $2`, walletID, accountID); err != nil {
		return fmt.Errorf("pgWalletRepository.SetPrimary set: %w", err)
	}
	return nil
}

func (r *pgWalletRepository) SetType(ctx context.Context, accountID, walletID uuid.UUID, walletType string) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE account_wallets SET wallet_type = $3
		WHERE id = $1 AND account_id = $2 AND wallet_type IS DISTINCT FROM 'embedded'`,
		walletID, accountID, walletType)
	if err != nil {
		return fmt.Errorf("pgWalletRepository.SetType: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
