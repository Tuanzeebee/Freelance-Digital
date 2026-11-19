package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func TestTerms_CurrentVersion_Stored(t *testing.T) {
	repo := newFakeAccountRepo()
	now := time.Date(2026, 11, 19, 1, 0, 0, 0, time.UTC)
	id := uuid.New()
	at, err := NewTermsUsecase(repo, func() time.Time { return now }).Accept(context.Background(), id, entity.PlatformTermsVersion)
	if err != nil || !at.Equal(now) {
		t.Fatalf("at %v err %v", at, err)
	}
	if repo.terms[id].version != entity.PlatformTermsVersion {
		t.Fatalf("stored %+v", repo.terms[id])
	}
}

func TestTerms_OldVersion_ReturnsInvalid(t *testing.T) {
	repo := newFakeAccountRepo()
	uc := NewTermsUsecase(repo, time.Now)
	for _, version := range []string{"", "2025-01", " 2026-11"} {
		if _, err := uc.Accept(context.Background(), uuid.New(), version); !errors.Is(err, ErrTermsVersionInvalid) {
			t.Fatalf("%q: got %v", version, err)
		}
	}
	if len(repo.terms) != 0 {
		t.Fatalf("stored %v", repo.terms)
	}
}

func TestTerms_Repeat_Idempotent(t *testing.T) {
	repo := newFakeAccountRepo()
	now := time.Date(2026, 11, 19, 1, 0, 0, 0, time.UTC)
	uc := NewTermsUsecase(repo, func() time.Time { return now })
	id := uuid.New()
	first, err := uc.Accept(context.Background(), id, entity.PlatformTermsVersion)
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Hour)
	again, err := uc.Accept(context.Background(), id, entity.PlatformTermsVersion)
	if err != nil || !again.Equal(first) {
		t.Fatalf("again %v first %v err %v", again, first, err)
	}
}

func TestTerms_RepoError_IsWrapped(t *testing.T) {
	repo := newFakeAccountRepo()
	repo.markTourErr = errors.New("db down")
	_, err := NewTermsUsecase(repo, time.Now).Accept(context.Background(), uuid.New(), entity.PlatformTermsVersion)
	if !errors.Is(err, repo.markTourErr) {
		t.Fatalf("got %v", err)
	}
}
