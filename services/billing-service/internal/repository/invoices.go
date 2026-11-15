package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

const invoiceCols = `id, number, account_id, subscription_id, idempotency_key, kind, plan_code, rail, amount_vnd,
	is_intro, COALESCE(payment_code,''), status, expires_at, paid_at, COALESCE(buyer_name,''),
	COALESCE(buyer_tax_code,''), COALESCE(buyer_address,''), created_at, COALESCE(stripe_invoice_id,'')`

func scanInvoice(r pgx.Row) (entity.Invoice, error) {
	var i entity.Invoice
	err := r.Scan(&i.ID, &i.Number, &i.AccountID, &i.SubscriptionID, &i.IdempotencyKey, &i.Kind, &i.PlanCode, &i.Rail,
		&i.AmountVND, &i.IsIntro, &i.PaymentCode, &i.Status, &i.ExpiresAt, &i.PaidAt, &i.BuyerName, &i.BuyerTaxCode,
		&i.BuyerAddress, &i.CreatedAt, &i.StripeInvoiceID)
	return i, err
}

func oneInvoice(r pgx.Row, op string) (*entity.Invoice, error) {
	i, err := scanInvoice(r)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("%s: %w", op, ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return &i, nil
}

// InvoiceByKey is the account's invoice opened with idempotency key, or ErrNotFound.
func (t *Tx) InvoiceByKey(ctx context.Context, account uuid.UUID, key string) (*entity.Invoice, error) {
	return oneInvoice(t.tx.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices
		WHERE account_id = $1 AND idempotency_key = $2`, account, key), "Tx.InvoiceByKey")
}

// LockInvoice reads one of the account's invoices FOR NO KEY UPDATE.
func (t *Tx) LockInvoice(ctx context.Context, account, id uuid.UUID) (*entity.Invoice, error) {
	return oneInvoice(t.tx.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices
		WHERE id = $1 AND account_id = $2 FOR NO KEY UPDATE`, id, account), "Tx.LockInvoice")
}

// VoidOpenInvoices voids the account's open invoice, if any (one open invoice per account).
func (t *Tx) VoidOpenInvoices(ctx context.Context, account uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.invoices SET status = 'void' WHERE account_id = $1 AND status = 'open'`, account); err != nil {
		return fmt.Errorf("Tx.VoidOpenInvoices: %w", err)
	}
	return nil
}

// NextInvoiceNumber draws the next "PRV-<year>-<6 digits>" number.
func (t *Tx) NextInvoiceNumber(ctx context.Context, at time.Time) (string, error) {
	var n int64
	if err := t.tx.QueryRow(ctx, `SELECT nextval('billing.invoice_number_seq')`).Scan(&n); err != nil {
		return "", fmt.Errorf("Tx.NextInvoiceNumber: %w", err)
	}
	return fmt.Sprintf("PRV-%d-%06d", at.Year(), n), nil
}

// InsertInvoice writes a new invoice.
func (t *Tx) InsertInvoice(ctx context.Context, i entity.Invoice) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.invoices (id, number, account_id, subscription_id, idempotency_key,
		kind, plan_code, rail, amount_vnd, is_intro, payment_code, status, expires_at, buyer_name, buyer_tax_code,
		buyer_address, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULLIF($11,''),$12,$13,NULLIF($14,''),
		NULLIF($15,''),NULLIF($16,''),$17)`, i.ID, i.Number, i.AccountID, i.SubscriptionID, i.IdempotencyKey, i.Kind,
		i.PlanCode, i.Rail, i.AmountVND, i.IsIntro, i.PaymentCode, i.Status, i.ExpiresAt, i.BuyerName, i.BuyerTaxCode,
		i.BuyerAddress, i.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertInvoice: %w", err)
	}
	return nil
}

// SetInvoiceStatus changes an invoice's status.
func (t *Tx) SetInvoiceStatus(ctx context.Context, id uuid.UUID, status string) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.invoices SET status = $2 WHERE id = $1`, id, status); err != nil {
		return fmt.Errorf("Tx.SetInvoiceStatus: %w", err)
	}
	return nil
}

// Invoice reads one of the account's invoices.
func (s *Store) Invoice(ctx context.Context, account, id uuid.UUID) (*entity.Invoice, error) {
	return oneInvoice(s.pool.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices
		WHERE id = $1 AND account_id = $2`, id, account), "Store.Invoice")
}

// Invoices lists the account's latest invoices, newest first.
func (s *Store) Invoices(ctx context.Context, account uuid.UUID, q entity.PageQuery) ([]entity.Invoice, int, error) {
	total, err := s.countRange(ctx, "billing.invoices", account, q)
	if err != nil {
		return nil, 0, fmt.Errorf("Store.Invoices: count: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT `+invoiceCols+` FROM billing.invoices`+accountRange+orderBy(q.Asc, "number")+
		` LIMIT $4 OFFSET $5`, account, q.From, q.To, q.Size, (q.Page-1)*q.Size)
	if err != nil {
		return nil, 0, fmt.Errorf("Store.Invoices: %w", err)
	}
	is, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Invoice, error) { return scanInvoice(r) })
	if err != nil {
		return nil, 0, fmt.Errorf("Store.Invoices: %w", err)
	}
	return is, total, nil
}

// LockInvoiceByCode reads the invoice with a VietQR payment code FOR NO KEY UPDATE, any account.
func (t *Tx) LockInvoiceByCode(ctx context.Context, code string) (*entity.Invoice, error) {
	return oneInvoice(t.tx.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices
		WHERE payment_code = $1 FOR NO KEY UPDATE`, code), "Tx.LockInvoiceByCode")
}

// MarkInvoicePaid sets an invoice paid and links it to its subscription.
func (t *Tx) MarkInvoicePaid(ctx context.Context, id, subscription uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.invoices SET status = 'paid', paid_at = $2, subscription_id = $3
		WHERE id = $1`, id, at, subscription); err != nil {
		return fmt.Errorf("Tx.MarkInvoicePaid: %w", err)
	}
	return nil
}

// LockInvoiceByID reads an invoice FOR NO KEY UPDATE, any account (provider webhooks).
func (t *Tx) LockInvoiceByID(ctx context.Context, id uuid.UUID) (*entity.Invoice, error) {
	return oneInvoice(t.tx.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices WHERE id = $1 FOR NO KEY UPDATE`, id),
		"Tx.LockInvoiceByID")
}

// LockInvoiceByStripeInvoice reads the invoice paid by a Stripe invoice FOR NO KEY UPDATE.
func (t *Tx) LockInvoiceByStripeInvoice(ctx context.Context, stripeInvoice string) (*entity.Invoice, error) {
	return oneInvoice(t.tx.QueryRow(ctx, `SELECT `+invoiceCols+` FROM billing.invoices
		WHERE stripe_invoice_id = $1 FOR NO KEY UPDATE`, stripeInvoice), "Tx.LockInvoiceByStripeInvoice")
}

// SetStripeInvoice links an invoice to the Stripe invoice that pays it.
func (t *Tx) SetStripeInvoice(ctx context.Context, id uuid.UUID, stripeInvoice string) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.invoices SET stripe_invoice_id = $2 WHERE id = $1`, id, stripeInvoice); err != nil {
		return fmt.Errorf("Tx.SetStripeInvoice: %w", err)
	}
	return nil
}
