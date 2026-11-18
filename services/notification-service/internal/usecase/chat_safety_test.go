package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/google/uuid"
)

type safetyFake struct {
	*chatFake
	blocks   map[[2]uuid.UUID]bool
	message  *entity.ChatMessage
	reports  map[string]uuid.UUID
	stored   []entity.SafetyReport
	today    int
	answered int
	started  int
	opened   int
}

func newSafetyFake(peer uuid.UUID) *safetyFake {
	return &safetyFake{chatFake: &chatFake{peer: peer}, blocks: map[[2]uuid.UUID]bool{}, reports: map[string]uuid.UUID{}}
}

func (f *safetyFake) ChatBlocked(_ context.Context, a, b uuid.UUID) (bool, error) {
	return f.blocks[[2]uuid.UUID{a, b}] || f.blocks[[2]uuid.UUID{b, a}], nil
}
func (f *safetyFake) ChatAccountExists(context.Context, uuid.UUID) (bool, error) { return true, nil }
func (f *safetyFake) BlockChatUser(_ context.Context, a, b uuid.UUID) error {
	f.blocks[[2]uuid.UUID{a, b}] = true
	return nil
}
func (f *safetyFake) OpenChat(context.Context, uuid.UUID, uuid.UUID) (uuid.UUID, error) {
	f.opened++
	return uuid.New(), nil
}
func (f *safetyFake) ChatCounterpart(context.Context, uuid.UUID, entity.ChatContextRef) (uuid.UUID, error) {
	return f.peer, nil
}
func (f *safetyFake) StartChatCall(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, string) (*entity.ChatCall, error) {
	f.started++
	return &entity.ChatCall{ID: uuid.New(), CalleeID: f.peer}, nil
}
func (f *safetyFake) AnswerChatCall(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, int) (*entity.ChatCall, error) {
	f.answered++
	return &entity.ChatCall{ID: uuid.New(), CallerID: f.peer}, nil
}
func (f *safetyFake) ChatMessageForReport(_ context.Context, _, id uuid.UUID) (*entity.ChatMessage, error) {
	if f.message == nil || f.message.ID != id {
		return nil, repository.ErrNotFound
	}
	return f.message, nil
}
func (f *safetyFake) SafetyReportID(_ context.Context, _ uuid.UUID, kind, target string) (uuid.UUID, bool, error) {
	id, ok := f.reports[kind+target]
	return id, ok, nil
}
func (f *safetyFake) SafetyReportsToday(context.Context, uuid.UUID) (int, error) { return f.today, nil }
func (f *safetyFake) InsertSafetyReport(_ context.Context, r entity.SafetyReport) (uuid.UUID, bool, error) {
	f.stored = append(f.stored, r)
	f.reports[r.TargetKind+r.TargetID] = r.ID
	return r.ID, true, nil
}

type signalSpy struct{ events []string }

func (s *signalSpy) ChatEvent(_ context.Context, _, _, _ uuid.UUID, event string, _ json.RawMessage) {
	s.events = append(s.events, event)
}

const testSDP = "v=0\r\n"

func callUsecase(f *safetyFake, s ChatSignaler) *ChatUsecase {
	return NewChatUsecase(f, nil).WithSignals(s).WithCalls(CallConfig{})
}

func TestChatSend_BlockedEitherWay_ReturnsErrChatBlocked(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	for _, pair := range [][2]uuid.UUID{{self, peer}, {peer, self}} {
		f := newSafetyFake(peer)
		f.blocks[pair] = true
		_, err := NewChatUsecase(f, nil).Send(context.Background(), self, uuid.New(), uuid.New(), "xin chào", nil, nil)
		if !errors.Is(err, ErrChatBlocked) {
			t.Fatalf("got %v", err)
		}
		if f.writes != 0 {
			t.Fatal("a blocked message was stored")
		}
	}
}

func TestStartCall_Blocked_NoInviteSignal(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	f.blocks[[2]uuid.UUID{peer, self}] = true
	spy := &signalSpy{}
	_, err := callUsecase(f, spy).StartCall(context.Background(), self, uuid.New(), "audio", testSDP)
	if !errors.Is(err, ErrChatBlocked) {
		t.Fatalf("got %v", err)
	}
	if f.started != 0 || len(spy.events) != 0 {
		t.Fatalf("started=%d events=%v", f.started, spy.events)
	}
}

func TestAnswerCall_BlockedAfterRinging_Rejected(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	f.blocks[[2]uuid.UUID{self, peer}] = true
	spy := &signalSpy{}
	_, err := callUsecase(f, spy).AnswerCall(context.Background(), self, uuid.New(), uuid.New(), testSDP)
	if !errors.Is(err, ErrChatBlocked) {
		t.Fatalf("got %v", err)
	}
	if f.answered != 0 || len(spy.events) != 0 {
		t.Fatalf("answered=%d events=%v", f.answered, spy.events)
	}
}

func TestChatOpen_Blocked_ReturnsErrChatBlocked(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	f.blocks[[2]uuid.UUID{peer, self}] = true
	if _, err := NewChatUsecase(f, nil).Open(context.Background(), self, peer); !errors.Is(err, ErrChatBlocked) {
		t.Fatalf("got %v", err)
	}
	if f.opened != 0 {
		t.Fatal("conversation opened")
	}
}

func TestChatOpenAbout_Blocked_ReturnsErrChatBlocked(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	f.blocks[[2]uuid.UUID{self, peer}] = true
	ref := entity.ChatContextRef{Kind: entity.ChatContextOrder, ID: uuid.New()}
	if _, _, err := NewChatUsecase(f, nil).OpenAbout(context.Background(), self, uuid.Nil, ref); !errors.Is(err, ErrChatBlocked) {
		t.Fatalf("got %v", err)
	}
	if f.opened != 0 {
		t.Fatal("conversation opened")
	}
}

func TestChatBlock_Self_ReturnsValidation(t *testing.T) {
	self := uuid.New()
	err := NewChatUsecase(newSafetyFake(self), nil).Block(context.Background(), self, self)
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("got %v", err)
	}
}

func TestChatBlock_Twice_Idempotent(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	u := NewChatUsecase(f, nil)
	for i := 0; i < 2; i++ {
		if err := u.Block(context.Background(), self, peer); err != nil {
			t.Fatal(err)
		}
	}
	if len(f.blocks) != 1 {
		t.Fatalf("blocks=%d", len(f.blocks))
	}
}

func TestReportMessage_Member_StoresServerSnapshot(t *testing.T) {
	self, peer := uuid.New(), uuid.New()
	f := newSafetyFake(peer)
	f.message = &entity.ChatMessage{ID: uuid.New(), ConversationID: uuid.New(), SenderID: peer, Body: "nội dung thật"}
	id, created, err := NewChatUsecase(f, nil).Report(context.Background(), self, ReportInput{
		TargetKind: entity.ReportMessage, TargetID: f.message.ID.String(), Reason: "harassment", Note: " ghi chú ",
	})
	if err != nil || !created || id == uuid.Nil {
		t.Fatalf("id=%v created=%v err=%v", id, created, err)
	}
	r := f.stored[0]
	if r.MessageSnapshot == nil || *r.MessageSnapshot != "nội dung thật" {
		t.Fatalf("snapshot=%v", r.MessageSnapshot)
	}
	if *r.TargetAccountID != peer || *r.ConversationID != f.message.ConversationID || r.Note != "ghi chú" {
		t.Fatalf("report=%+v", r)
	}
}

func TestReportMessage_NonMember_ReturnsNotFound(t *testing.T) {
	_, _, err := NewChatUsecase(newSafetyFake(uuid.New()), nil).Report(context.Background(), uuid.New(), ReportInput{
		TargetKind: entity.ReportMessage, TargetID: uuid.NewString(), Reason: "spam",
	})
	if !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("got %v", err)
	}
}

func TestReportMessage_Own_ReturnsValidation(t *testing.T) {
	self := uuid.New()
	f := newSafetyFake(uuid.New())
	f.message = &entity.ChatMessage{ID: uuid.New(), SenderID: self}
	_, _, err := NewChatUsecase(f, nil).Report(context.Background(), self, ReportInput{
		TargetKind: entity.ReportMessage, TargetID: f.message.ID.String(), Reason: "spam",
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("got %v", err)
	}
}

func TestReport_Duplicate_ReturnsSameID(t *testing.T) {
	f := newSafetyFake(uuid.New())
	u := NewChatUsecase(f, nil)
	in := ReportInput{TargetKind: entity.ReportJob, TargetID: uuid.NewString(), Reason: "fraud"}
	first, created, err := u.Report(context.Background(), uuid.New(), in)
	if err != nil || !created {
		t.Fatal(created, err)
	}
	f.today = maxReportsPerDay // a repeat is not a new report, so the limit does not apply
	again, created, err := u.Report(context.Background(), uuid.New(), in)
	if err != nil || created || again != first {
		t.Fatalf("again=%v created=%v err=%v", again, created, err)
	}
}

func TestReport_NoteTooLong_ReturnsValidation(t *testing.T) {
	_, _, err := NewChatUsecase(newSafetyFake(uuid.New()), nil).Report(context.Background(), uuid.New(), ReportInput{
		TargetKind: entity.ReportJob, TargetID: uuid.NewString(), Reason: "other", Note: strings.Repeat("đ", maxReportNote+1),
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("got %v", err)
	}
}

func TestReport_UnknownReasonOrKind_ReturnsValidation(t *testing.T) {
	u := NewChatUsecase(newSafetyFake(uuid.New()), nil)
	for _, in := range []ReportInput{
		{TargetKind: entity.ReportJob, TargetID: uuid.NewString(), Reason: "nope"},
		{TargetKind: "asset", TargetID: uuid.NewString(), Reason: "spam"},
		{TargetKind: entity.ReportJob, TargetID: "not-a-uuid", Reason: "spam"},
	} {
		if _, _, err := u.Report(context.Background(), uuid.New(), in); !errors.Is(err, ErrValidation) {
			t.Fatalf("%+v: got %v", in, err)
		}
	}
}

func TestReport_DailyLimit_Returns429(t *testing.T) {
	f := newSafetyFake(uuid.New())
	f.today = maxReportsPerDay
	_, _, err := NewChatUsecase(f, nil).Report(context.Background(), uuid.New(), ReportInput{
		TargetKind: entity.ReportJob, TargetID: uuid.NewString(), Reason: "spam",
	})
	if !errors.Is(err, ErrReportLimit) {
		t.Fatalf("got %v", err)
	}
	if len(f.stored) != 0 {
		t.Fatal("stored past the limit")
	}
}
