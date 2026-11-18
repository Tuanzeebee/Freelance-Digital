package usecase

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

func deletionBody(t *testing.T, account uuid.UUID) []byte {
	t.Helper()
	body, err := json.Marshal(map[string]any{"account_id": account})
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func TestOnAccountDeletion_ClosesOpenJobs_Repeatable(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, validInput(tagOf()))
	f := freelancerViewer()
	if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	other := clientViewer()
	kept := e.open(other, validInput(tagOf()))
	body := deletionBody(t, c.AccountID)
	for i := 0; i < 2; i++ {
		if err := e.jobs.OnAccountDeletion(ctx, body); err != nil {
			t.Fatal(err)
		}
	}
	store := repository.NewStore(e.pool)
	got, err := store.JobByID(ctx, job)
	if err != nil || got.Status != statusClosed || got.CloseReason != closeReasonAccountDeletion {
		t.Fatalf("job %+v err %v", got, err)
	}
	if other, err := store.JobByID(ctx, kept); err != nil || other.Status != statusOpen {
		t.Fatalf("other job %+v err %v", other, err)
	}
	if rows := e.outbox(job, TopicJobClosed); len(rows) != 1 {
		t.Fatalf("job.closed rows = %d", len(rows))
	}
}

func TestOnAccountDeletion_LiveContract_LeavesJobAndContract(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, cv := e.ready(validInput(tagOf()))
	if err := e.jobs.OnAccountDeletion(ctx, deletionBody(t, c.AccountID)); err != nil {
		t.Fatal(err)
	}
	got, err := repository.NewStore(e.pool).JobByID(ctx, jobID)
	if err != nil || got.Status != statusOpen {
		t.Fatalf("job %+v err %v", got, err)
	}
	after, err := e.cons.Get(ctx, &c, cv.Contract.ID)
	if err != nil || after.Contract.Status != cv.Contract.Status {
		t.Fatalf("contract %+v err %v", after, err)
	}
}

func TestOnAccountDeletion_BadPayload_Dropped(t *testing.T) {
	e := newEnv(t)
	if err := e.jobs.OnAccountDeletion(context.Background(), []byte(`{}`)); err != nil {
		t.Fatal(err)
	}
}
