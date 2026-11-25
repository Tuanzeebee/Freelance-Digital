package usecase

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Milestone payment schema (ADR-062 G6-G7, migration 0026).

func (e *deliveryEnv) declareSQL(id uuid.UUID, seq int) (uuid.UUID, error) {
	pid := uuid.New()
	_, err := e.pool.Exec(context.Background(), `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id,
		method, reference, paid_on, amount_vnd, at) VALUES ($1,$2,$3,'declared',gen_random_uuid(),'bank_transfer','FT123',current_date,1000,now())`,
		pid, id, seq)
	return pid, err
}

func TestPaymentMigration_FourthDeclaration_Refused(t *testing.T) {
	e := newDeliveryEnv(t)
	_, _, _, id := e.hiredWith(1, 0)
	for i := range 3 {
		if _, err := e.declareSQL(id, 1); err != nil {
			t.Fatalf("declaration %d: %v", i+1, err)
		}
	}
	_, err := e.declareSQL(id, 1)
	wantSQLState(t, err, "23514", "fourth declaration")
}

func TestPaymentMigration_TwoResponsesOneDeclaration_Unique(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, _, id := e.hiredWith(1, 0)
	did, err := e.declareSQL(id, 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, declaration_id, at)
		VALUES (gen_random_uuid(), $1, 1, 'confirmed', gen_random_uuid(), $2, now())`, id, did); err != nil {
		t.Fatal(err)
	}
	_, err = e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, declaration_id, reason, at)
		VALUES (gen_random_uuid(), $1, 1, 'contested', gen_random_uuid(), $2, 'chưa nhận', now())`, id, did)
	wantSQLState(t, err, "23505", "second response to one declaration")
	_, err = e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, at)
		VALUES (gen_random_uuid(), $1, 1, 'contested', gen_random_uuid(), now())`, id)
	wantSQLState(t, err, "23514", "contest without a declaration or reason")
	did2, err := e.declareSQL(id, 1)
	if err != nil {
		t.Fatal(err)
	}
	_, err = e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, declaration_id, method, at)
		VALUES (gen_random_uuid(), $1, 1, 'confirmed', gen_random_uuid(), $2, 'cash', now())`, id, did2)
	wantSQLState(t, err, "23514", "confirmation of a declaration carrying evidence fields")
	_, err = e.declareSQL(id, 3)
	wantSQLState(t, err, "23503", "declaration for a milestone the contract does not have")
}

// 0027: a receipt with no declaration must carry its evidence; with it, it is accepted.
func TestPaymentMigration_ReceiptWithoutEvidence_Refused(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, _, id := e.hiredWith(1, 0)
	_, err := e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, at)
		VALUES (gen_random_uuid(), $1, 1, 'confirmed', gen_random_uuid(), now())`, id)
	wantSQLState(t, err, "23514", "receipt without evidence")
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, method, reference,
		paid_on, amount_vnd, note, at) VALUES (gen_random_uuid(), $1, 1, 'confirmed', gen_random_uuid(), 'cash', 'BN-01', current_date, 1000, 'tiền mặt', now())`, id); err != nil {
		t.Fatalf("receipt with evidence: %v", err)
	}
}

func TestPaymentMigration_UpdateOrDelete_Refused(t *testing.T) {
	e := newDeliveryEnv(t)
	ctx := context.Background()
	_, _, _, id := e.hiredWith(1, 0)
	pid, err := e.declareSQL(id, 1)
	if err != nil {
		t.Fatal(err)
	}
	_, err = e.pool.Exec(ctx, `UPDATE job.milestone_payments SET reference = 'FT999' WHERE id = $1`, pid)
	wantSQLState(t, err, "55000", "update")
	_, err = e.pool.Exec(ctx, `DELETE FROM job.milestone_payments WHERE id = $1`, pid)
	wantSQLState(t, err, "55000", "delete")
}

func TestPaymentMigration_DownRefusedWithRecords(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	for _, step := range []string{"down", "up"} {
		if err := runMigration(pool, 26, step); err != nil {
			t.Fatalf("0026 %s: %v", step, err)
		}
	}
	e := newDeliveryEnv(t)
	_, _, _, id := e.hiredWith(1, 0)
	if _, err := e.declareSQL(id, 1); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(e.pool, 26, "down"); err == nil {
		t.Fatal("0026 down with a payment record: allowed")
	}
}

func TestChain_MilestonePayment_AnchoredOnce(t *testing.T) {
	e := newDeliveryEnv(t)
	ch := NewChainUsecase(repository.NewStore(e.pool), 15*time.Minute, "https://testnet.snowtrace.io")
	_, _, _, id := e.hiredWith(1, 0)
	e.run(ch)
	before := e.chainOf("contract", id)
	if _, err := e.declareSQL(id, 1); err != nil {
		t.Fatal(err)
	}
	e.run(ch)
	e.run(ch)
	after := e.chainOf("contract", id)
	if n := len(after) - len(before); n != 1 || after[len(after)-1].Kind != "milestone_payment" {
		t.Fatalf("chain grew by %d, kinds %v", n, kinds(after))
	}
	for i := range before { // older events keep their hashes
		if string(before[i].EventHash) != string(after[i].EventHash) {
			t.Fatalf("event %d changed hash", i)
		}
	}
}

func TestReceiptMigration_DownRefusedWithReceipts(t *testing.T) {
	pool := migratedDB(t, 15)
	migrateRest(t, pool, 16)
	for _, step := range []string{"down", "up"} { // no receipt yet: down and up again work
		if err := runMigration(pool, 27, step); err != nil {
			t.Fatalf("0027 %s: %v", step, err)
		}
	}
	e := newDeliveryEnv(t)
	_, f, _, id := e.hiredWith(1, 0)
	if _, err := e.cons.RecordReceipt(context.Background(), f, id, 1, paidToday(e)); err != nil {
		t.Fatal(err)
	}
	if err := runMigration(e.pool, 27, "down"); err == nil {
		t.Fatal("0027 down with a recorded receipt: allowed")
	}
}
