package repository

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/google/uuid"
)

// Needs migration 0010 at TEST_DATABASE_URL; skips without it (see store_integration_test.go).

func token(n int) string { return fmt.Sprintf("tok-%s-%02d", uuid.NewString(), n) }

func TestStore_SaveDevice_MovesTokenBetweenAccounts(t *testing.T) {
	s, ctx := testStore(t), context.Background()
	a, b, tok := uuid.New(), uuid.New(), token(0)
	if err := s.SaveDevice(ctx, a, tok, "android"); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveDevice(ctx, b, tok, "android"); err != nil {
		t.Fatal(err)
	}
	ofA, _ := s.Devices(ctx, a)
	ofB, _ := s.Devices(ctx, b)
	if len(ofA) != 0 || !slices.Equal(ofB, []string{tok}) {
		t.Fatalf("a=%v b=%v", ofA, ofB)
	}
	// someone else cannot delete it; its owner and ForgetDevice can
	if err := s.DeleteDevice(ctx, a, tok); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Devices(ctx, b); len(got) != 1 {
		t.Fatalf("deleted by a non-owner: %v", got)
	}
	if err := s.ForgetDevice(ctx, tok); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Devices(ctx, b); len(got) != 0 {
		t.Fatalf("not forgotten: %v", got)
	}
}

func TestStore_SaveDevice_KeepsNewestTen(t *testing.T) {
	s, ctx := testStore(t), context.Background()
	a := uuid.New()
	var first string
	for i := range MaxDevicesPerAccount + 1 {
		tok := token(i)
		if i == 0 {
			first = tok
		}
		if err := s.SaveDevice(ctx, a, tok, "android"); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := s.Devices(ctx, a)
	if len(got) != MaxDevicesPerAccount || slices.Contains(got, first) {
		t.Fatalf("got %d devices, oldest kept: %v", len(got), slices.Contains(got, first))
	}
}
