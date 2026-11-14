package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// limitEnv is a contract env whose jobs check one LimitUsecase.
type limitEnv struct {
	*contractEnv
	limits *LimitUsecase
}

func newLimitEnv(t *testing.T) *limitEnv {
	t.Helper()
	e := newContractEnv(t)
	l := NewLimitUsecase(repository.NewStore(e.pool))
	e.jobs.Limits = l
	return &limitEnv{contractEnv: e, limits: l}
}

func (e *limitEnv) entitlement(client uuid.UUID, plan string, limit *int, version int64) {
	e.t.Helper()
	body, _ := json.Marshal(map[string]any{"account_id": client, "plan": plan, "project_limit": limit, "version": version})
	if err := e.limits.OnEntitlement(context.Background(), body); err != nil {
		e.t.Fatal(err)
	}
}

func (e *limitEnv) status(id uuid.UUID) string {
	e.t.Helper()
	var s string
	_ = e.pool.QueryRow(context.Background(), `SELECT status FROM job.jobs WHERE id=$1`, id).Scan(&s)
	return s
}

func ip(n int) *int { return &n }

func TestPublish_AtLimit_403(t *testing.T) {
	e := newLimitEnv(t)
	c := clientViewer()
	for i := 0; i < 3; i++ {
		e.open(c, validInput(tagOf()))
	}
	id := e.draft(c, validInput(tagOf()))
	_, err := e.publish(context.Background(), c, id)
	var le *LimitError
	if !errors.Is(err, ErrProjectLimit) || !errors.As(err, &le) || le.Active != 3 || le.Limit != 3 {
		t.Fatalf("err = %v", err)
	}
	if s := e.status(id); s != statusDraft {
		t.Fatalf("status = %s", s)
	}
}

func TestPublish_ProUnlimited(t *testing.T) {
	e := newLimitEnv(t)
	c := clientViewer()
	e.entitlement(c.AccountID, "pro", nil, 1)
	for i := 0; i < 4; i++ {
		e.open(c, validInput(tagOf()))
	}
}

// D12: after a downgrade the open jobs stay open and take proposals; only a new one is refused.
func TestDowngrade_OverLimit_JobsStayOpen_NewOneRefused(t *testing.T) {
	e := newLimitEnv(t)
	c := clientViewer()
	e.entitlement(c.AccountID, "plus", ip(10), 1)
	var ids []uuid.UUID
	for i := 0; i < 5; i++ {
		ids = append(ids, e.open(c, validInput(tagOf())))
	}
	e.entitlement(c.AccountID, "free", ip(3), 2)
	for _, id := range ids {
		if s := e.status(id); s != statusOpen {
			t.Fatalf("job %s is %s after the downgrade", id, s)
		}
	}
	if _, err := e.props.Submit(context.Background(), freelancerViewer(), ids[4], goodProposal()); err != nil {
		t.Fatalf("applying to a job over the limit: %v", err)
	}
	if _, err := e.publish(context.Background(), c, e.draft(c, validInput(tagOf()))); !errors.Is(err, ErrProjectLimit) {
		t.Fatalf("new job err = %v", err)
	}
	st, err := e.limits.Status(context.Background(), c.AccountID)
	if err != nil || st.Active != 5 || st.Limit == nil || *st.Limit != 3 {
		t.Fatalf("status = %+v err = %v", st, err)
	}
}

func TestReopen_AtLimit_403(t *testing.T) {
	e := newLimitEnv(t)
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	for i := 0; i < 3; i++ {
		e.open(c, validInput(tagOf()))
	}
	if _, err := e.jobs.Reopen(context.Background(), c, jobID, e.stored(jobID).Deadline); !errors.Is(err, ErrProjectLimit) {
		t.Fatalf("reopen at the limit err = %v", err)
	}
	if s := e.status(jobID); s != statusClosed {
		t.Fatalf("status = %s", s)
	}
}

func TestJobOnEntitlement_OldVersion_Ignored(t *testing.T) {
	e := newLimitEnv(t)
	c := clientViewer()
	e.entitlement(c.AccountID, "plus", ip(10), 5)
	e.entitlement(c.AccountID, "free", ip(3), 4)
	var plan string
	_ = e.pool.QueryRow(context.Background(), `SELECT plan FROM job.plan_limits WHERE account_id=$1`, c.AccountID).Scan(&plan)
	if plan != "plus" {
		t.Fatalf("plan = %s", plan)
	}
}
