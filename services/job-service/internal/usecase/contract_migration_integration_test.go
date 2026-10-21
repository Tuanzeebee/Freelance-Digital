package usecase

import (
	"context"
	"crypto/sha256"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Migrations 0009_contracts and 0010_chain (spec 2026-10-21-dot2 §4).

// contractRows writes a draft job, a submitted proposal and a draft contract at version 1 straight
// into pool, and returns the contract.
func contractRows(t *testing.T, pool *pgxpool.Pool) *entity.Contract {
	t.Helper()
	ctx := context.Background()
	store := repository.NewStore(pool)
	jobs := NewJobUsecase(store, JobSettings{JobsPerDay: 1000, StrikeLimit: 2, StrikeWindow: time.Hour, RescanAfter: time.Hour})
	owner := clientViewer()
	j, err := jobs.CreateDraft(ctx, owner, validInput(tagOf()))
	if err != nil {
		t.Fatal(err)
	}
	pid, now := uuid.New(), time.Now().UTC().Truncate(time.Microsecond)
	if _, err := pool.Exec(ctx, `INSERT INTO job.proposals (id, job_id, freelancer_id, price_vnd, days, cover_letter, status, created_at, updated_at)
		VALUES ($1,$2,$3,5000000,10,'cover','submitted',$4,$4)`, pid, j.ID, uuid.New(), now); err != nil {
		t.Fatal(err)
	}
	c := testContract(j.ID, pid, owner.AccountID, now)
	if err := store.InTx(ctx, func(tx *repository.Tx) error { return insertContractV1(ctx, tx, c) }); err != nil {
		t.Fatal(err)
	}
	return c
}

func testContract(jobID, proposalID, clientID uuid.UUID, now time.Time) *entity.Contract {
	h := sha256.Sum256([]byte("contract text " + jobID.String()))
	return &entity.Contract{ID: uuid.New(), JobID: jobID, ProposalID: proposalID, ClientID: clientID, FreelancerID: uuid.New(),
		Status: "draft", Version: 1, Template: "contract-v1", ContractHash: h[:], RightsKind: "assignment",
		Territory: "Việt Nam", Portfolio: "allowed", CreatedAt: now, UpdatedAt: now}
}

func insertContractV1(ctx context.Context, tx *repository.Tx, c *entity.Contract) error {
	if err := tx.InsertContract(ctx, c); err != nil {
		return err
	}
	return tx.InsertContractVersion(ctx, &entity.ContractVersion{ContractID: c.ID, Version: 1, Terms: []byte(`{}`),
		DocText: "text", ContractHash: c.ContractHash, CreatedByRole: "client", CreatedAt: c.CreatedAt})
}

func wantSQLState(t *testing.T, err error, code, what string) {
	t.Helper()
	var pe *pgconn.PgError
	if !errors.As(err, &pe) || pe.Code != code {
		t.Fatalf("%s: want SQLSTATE %s, got %v", what, code, err)
	}
}

func TestMigration0009_AppendOnlyTables_UpdateDeleteTruncateRefused(t *testing.T) {
	pool := migratedDB(t, 10)
	ctx := context.Background()
	c := contractRows(t, pool)
	store := repository.NewStore(pool)
	err := store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := tx.InsertSignature(ctx, &entity.ContractSignature{ContractID: c.ID, Version: 1, ContractHash: c.ContractHash,
			AccountID: c.ClientID, Role: "client", SignedAt: c.CreatedAt, IP: "203.0.113.7", UserAgent: "ua"}); err != nil {
			return err
		}
		return tx.LogContractStatus(ctx, c.ID, "", "draft", "client", "", c.CreatedAt)
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"contract_versions", "contract_signatures", "contract_status_log"} {
		for _, stmt := range []string{
			`UPDATE job.` + table + ` SET contract_id = contract_id`,
			`DELETE FROM job.` + table,
			`TRUNCATE job.` + table + ` CASCADE`,
		} {
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			_, err = tx.Exec(ctx, stmt)
			_ = tx.Rollback(ctx)
			wantSQLState(t, err, "55000", stmt)
		}
	}
}

func TestMigration0009_SecondLiveContractForJob_Refused(t *testing.T) {
	pool := migratedDB(t, 10)
	ctx := context.Background()
	c := contractRows(t, pool)
	store := repository.NewStore(pool)
	second := testContract(c.JobID, c.ProposalID, c.ClientID, c.CreatedAt)
	err := store.InTx(ctx, func(tx *repository.Tx) error { return insertContractV1(ctx, tx, second) })
	if !errors.Is(err, repository.ErrContractExists) {
		t.Fatalf("second live contract: want ErrContractExists, got %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE job.contracts SET status = 'declined' WHERE id = $1`, c.ID); err != nil {
		t.Fatal(err)
	}
	if err := store.InTx(ctx, func(tx *repository.Tx) error { return insertContractV1(ctx, tx, second) }); err != nil {
		t.Fatalf("after the first is declined: %v", err)
	}
}

func TestMigration0009_Down_RefusedWithContracts(t *testing.T) {
	pool := migratedDB(t, 10)
	if err := runMigration(pool, 10, "down"); err != nil {
		t.Fatalf("0010 down on a database with no chain events: %v", err)
	}
	contractRows(t, pool)
	if err := runMigration(pool, 9, "down"); err == nil {
		t.Fatal("0009 down with a contract: want a refusal")
	}
}

func TestMigration0010_ChainEvents_AppendOnly(t *testing.T) {
	pool := migratedDB(t, 10)
	ctx := context.Background()
	h := sha256.Sum256([]byte("x"))
	if _, err := pool.Exec(ctx, `INSERT INTO job.chain_events (subject_type, subject_id, seq, kind, source_key, payload_hash, event_hash, created_at)
		VALUES ('contract', $1, 1, 'contract_version', $2, $3, $3, now())`, uuid.New(), "contract_version:"+uuid.NewString()+":1", h[:]); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{`UPDATE job.chain_events SET seq = seq`, `DELETE FROM job.chain_events`, `TRUNCATE job.chain_events CASCADE`} {
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		_, err = tx.Exec(ctx, stmt)
		_ = tx.Rollback(ctx)
		wantSQLState(t, err, "55000", stmt)
	}
	if err := runMigration(pool, 10, "down"); err == nil {
		t.Fatal("0010 down with a chain event: want a refusal")
	}
}
