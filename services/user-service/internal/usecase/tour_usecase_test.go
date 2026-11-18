package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestTourUsecase_MarkSeen_KnownID_ReturnsSeenList(t *testing.T) {
	uc := NewTourUsecase(newFakeAccountRepo())
	got, err := uc.MarkSeen(context.Background(), uuid.New(), "main")
	if err != nil || !slices.Equal(got, []string{"main"}) {
		t.Fatalf("got %v, %v; want [main], nil", got, err)
	}
}

func TestTourUsecase_MarkSeen_MobileIDs_Accepted(t *testing.T) {
	uc := NewTourUsecase(newFakeAccountRepo())
	for _, id := range []string{"mobile-home", "mobile-post-job"} {
		if _, err := uc.MarkSeen(context.Background(), uuid.New(), id); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
}

func TestTourUsecase_MarkSeen_Twice_StoresOnce(t *testing.T) {
	uc := NewTourUsecase(newFakeAccountRepo())
	id := uuid.New()
	_, _ = uc.MarkSeen(context.Background(), id, "contracts")
	got, err := uc.MarkSeen(context.Background(), id, "contracts")
	if err != nil || !slices.Equal(got, []string{"contracts"}) {
		t.Fatalf("got %v, %v; want [contracts], nil", got, err)
	}
}

func TestTourUsecase_MarkSeen_UnknownID_ReturnsErrUnknownTour(t *testing.T) {
	repo := newFakeAccountRepo()
	uc := NewTourUsecase(repo)
	for _, id := range []string{"", "MAIN", "admin", " main", strings.Repeat("a", 200)} {
		if _, err := uc.MarkSeen(context.Background(), uuid.New(), id); !errors.Is(err, ErrUnknownTour) {
			t.Errorf("%q: err %v; want ErrUnknownTour", id, err)
		}
	}
	if len(repo.tours) != 0 {
		t.Fatalf("repo called for unknown ids: %v", repo.tours)
	}
}

func TestTourUsecase_MarkSeen_RepoError_IsWrapped(t *testing.T) {
	repo := newFakeAccountRepo()
	repo.markTourErr = errors.New("boom")
	_, err := NewTourUsecase(repo).MarkSeen(context.Background(), uuid.New(), "wallet")
	if !errors.Is(err, repo.markTourErr) || !strings.HasPrefix(err.Error(), "usecase.MarkTourSeen:") {
		t.Fatalf("err %v; want wrapped boom", err)
	}
}
