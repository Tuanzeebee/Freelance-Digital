package usecase

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

// A rollover holding an account's wallet inserts credit_transactions, whose FK check on accounts
// needs a KEY SHARE lock. A payment for the same account locks the account, then waits for the
// wallet. With the account locked FOR UPDATE the two deadlock; FOR NO KEY UPDATE lets the FK check
// through, so the rollover commits and the payment follows.
func TestLocking_PaymentDuringRollover_NoDeadlock(t *testing.T) {
	u, _, pool := newSubs(t, t0)
	acct := uuid.New()
	inv := checkout(t, u, acct, "plus", "new").Invoice
	ctx := context.Background()

	roll, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = roll.Rollback(ctx) }()
	if _, err := roll.Exec(ctx, `SELECT 1 FROM billing.credit_wallets WHERE account_id=$1 FOR UPDATE`, acct); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		done <- u.ApplyPayment(ctx, PaymentReceived{Provider: "sandbox", TxnID: "T" + uuid.NewString()[:8],
			PaymentCode: inv.PaymentCode, AmountVND: 26000, ReceivedAt: t0})
	}()
	time.Sleep(300 * time.Millisecond) // the payment now holds the account and waits for the wallet
	if _, err := roll.Exec(ctx, `INSERT INTO billing.credit_transactions (account_id, kind, amount, reason)
		VALUES ($1,'expire',-50,'period_end')`, acct); err != nil {
		t.Fatalf("rollover insert: %v", err)
	}
	if err := roll.Commit(ctx); err != nil {
		t.Fatalf("rollover commit: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatalf("payment: %v", err)
	}
}
