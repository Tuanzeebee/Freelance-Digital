package usecase

import (
	"testing"
	"time"
)

// A zero RescanAfter would make every verdict look like a re-scan and so
// silently disable the posting block; zero window or limit disables it too.
func TestNewJobUsecase_NonPositiveSetting_Panics(t *testing.T) {
	for name, mutate := range map[string]func(*JobSettings){
		"RescanAfter":  func(s *JobSettings) { s.RescanAfter = 0 },
		"StrikeWindow": func(s *JobSettings) { s.StrikeWindow = -time.Hour },
		"StrikeLimit":  func(s *JobSettings) { s.StrikeLimit = 0 },
	} {
		t.Run(name, func(t *testing.T) {
			s := JobSettings{JobsPerDay: 10, StrikeLimit: 2, StrikeWindow: 720 * time.Hour, RescanAfter: 168 * time.Hour}
			mutate(&s)
			defer func() {
				if recover() == nil {
					t.Fatalf("NewJobUsecase with %s <= 0 did not panic", name)
				}
			}()
			NewJobUsecase(nil, s)
		})
	}
}

func TestNewAttachmentUsecase_NonPositiveSetting_Panics(t *testing.T) {
	for name, mutate := range map[string]func(*AttachmentSettings){
		"RescanAfter":  func(s *AttachmentSettings) { s.RescanAfter = 0 },
		"StrikeWindow": func(s *AttachmentSettings) { s.StrikeWindow = 0 },
		"StrikeLimit":  func(s *AttachmentSettings) { s.StrikeLimit = -1 },
	} {
		t.Run(name, func(t *testing.T) {
			s := attSettings()
			mutate(&s)
			defer func() {
				if recover() == nil {
					t.Fatalf("NewAttachmentUsecase with %s <= 0 did not panic", name)
				}
			}()
			NewAttachmentUsecase(nil, &fakeBlob{}, &fakeScanner{}, s)
		})
	}
}

func TestNewUsecases_ValidSettings_DoNotPanic(t *testing.T) {
	NewJobUsecase(nil, JobSettings{JobsPerDay: 10, StrikeLimit: 2, StrikeWindow: time.Hour, RescanAfter: time.Hour})
	NewAttachmentUsecase(nil, &fakeBlob{}, &fakeScanner{}, attSettings())
}
