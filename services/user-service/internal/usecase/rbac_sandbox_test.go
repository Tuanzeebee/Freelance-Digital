package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type downOutbox struct{ fakeOutboxRepo }

func (*downOutbox) Insert(context.Context, string, any) error { return errors.New("outbox down") }

// rollbackTx applies fn to a copy of the role state and keeps it only on success.
type rollbackTx struct {
	rbac  *fakeRBACRepo
	repos repository.Repos
}

func (t rollbackTx) WithinTx(_ context.Context, fn func(repository.Repos) error) error {
	before := map[uuid.UUID][]string{}
	for k, v := range t.rbac.accountRoles {
		before[k] = append([]string(nil), v...)
	}
	if err := fn(t.repos); err != nil {
		t.rbac.accountRoles = before
		return err
	}
	return nil
}

func sandboxFixture(t *testing.T, outbox repository.OutboxRepository) (*RBACUsecase, *fakeRBACRepo, uuid.UUID) {
	t.Helper()
	uc, accts, rbac := newRBACFixture(t)
	rbac.roles = append(rbac.roles, entity.Role{ID: 9, Code: RoleSandbox, Name: "Sandbox"})
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id}
	uc.SetTx(rollbackTx{rbac: rbac, repos: repository.Repos{RBAC: rbac, Outbox: outbox}})
	return uc, rbac, id
}

func sandboxEvent(t *testing.T, o *fakeOutboxRepo) (id string, sandbox bool) {
	t.Helper()
	if len(o.events) != 1 || o.events[0].RoutingKey != TopicSandboxChanged {
		t.Fatalf("events = %+v, want one %s", o.events, TopicSandboxChanged)
	}
	var e struct {
		EventID   string `json:"event_id"`
		AccountID string `json:"account_id"`
		Sandbox   bool   `json:"sandbox"`
		At        string `json:"at"`
	}
	if err := json.Unmarshal(o.events[0].Payload, &e); err != nil {
		t.Fatal(err)
	}
	if e.EventID == "" || e.At == "" {
		t.Fatalf("incomplete event: %+v", e)
	}
	return e.AccountID, e.Sandbox
}

func TestRBACUsecase_AssignSandbox_EmitsSandboxChangedTrue(t *testing.T) {
	o := &fakeOutboxRepo{}
	uc, rbac, id := sandboxFixture(t, o)
	if err := uc.AssignRole(context.Background(), id, "sandbox", nil); err != nil {
		t.Fatal(err)
	}
	if got, on := sandboxEvent(t, o); got != id.String() || !on {
		t.Fatalf("event = %s %v", got, on)
	}
	if len(rbac.accountRoles[id]) != 1 || rbac.accountRoles[id][0] != RoleSandbox {
		t.Fatalf("roles = %v", rbac.accountRoles[id])
	}
}

func TestRBACUsecase_RevokeSandbox_EmitsSandboxChangedFalse(t *testing.T) {
	o := &fakeOutboxRepo{}
	uc, rbac, id := sandboxFixture(t, o)
	rbac.accountRoles[id] = []string{RoleSandbox, "CLIENT"}
	if err := uc.RevokeRole(context.Background(), id, RoleSandbox, nil); err != nil {
		t.Fatal(err)
	}
	if _, on := sandboxEvent(t, o); on {
		t.Fatal("sandbox should be false")
	}
	if len(rbac.accountRoles[id]) != 1 || rbac.accountRoles[id][0] != "CLIENT" {
		t.Fatalf("roles = %v", rbac.accountRoles[id])
	}
}

func TestRBACUsecase_AssignOtherRole_NoSandboxEvent(t *testing.T) {
	o := &fakeOutboxRepo{}
	uc, _, id := sandboxFixture(t, o)
	if err := uc.AssignRole(context.Background(), id, "CLIENT", nil); err != nil {
		t.Fatal(err)
	}
	if len(o.events) != 0 {
		t.Fatalf("events = %+v", o.events)
	}
}

func TestRBACUsecase_AssignSandbox_OutboxFails_RoleRolledBack(t *testing.T) {
	uc, rbac, id := sandboxFixture(t, &downOutbox{})
	if err := uc.AssignRole(context.Background(), id, RoleSandbox, nil); err == nil {
		t.Fatal("want error")
	}
	if len(rbac.accountRoles[id]) != 0 {
		t.Fatalf("role kept after failed event: %v", rbac.accountRoles[id])
	}
}

func TestRBACUsecase_AssignSandbox_NoTx_Fails(t *testing.T) {
	uc, accts, rbac := newRBACFixture(t)
	rbac.roles = append(rbac.roles, entity.Role{ID: 9, Code: RoleSandbox})
	id := uuid.New()
	accts.accounts[id] = &entity.Account{ID: id}
	if err := uc.AssignRole(context.Background(), id, RoleSandbox, nil); err == nil {
		t.Fatal("want error without a transaction manager")
	}
}
