package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
)

// Reporting and blocking (ADR-055). A block works in both directions and is never announced: the
// other person only learns that messages cannot be sent.
var (
	ErrChatBlocked = errors.New("chat blocked")
	ErrReportLimit = errors.New("too many reports today")
)

const (
	maxReportNote    = 1000
	maxReportsPerDay = 20
)

var reportReasons = map[string]bool{
	"harassment": true, "spam": true, "fraud": true, "illegal": true, "sexual": true, "other": true,
}

// ReportInput is what a client sends. Message text is never part of it: the server copies it.
type ReportInput struct {
	TargetKind string
	TargetID   string
	Reason     string
	Note       string
}

func (u *ChatUsecase) ensureNotBlocked(ctx context.Context, self, peer uuid.UUID) error {
	blocked, err := u.store.ChatBlocked(ctx, self, peer)
	if err != nil {
		return fmt.Errorf("ChatUsecase.ensureNotBlocked: %w", err)
	}
	if blocked {
		return ErrChatBlocked
	}
	return nil
}

// ensurePeerReachable is the check for actions inside an existing conversation.
func (u *ChatUsecase) ensurePeerReachable(ctx context.Context, self, id uuid.UUID) error {
	peer, err := u.store.ChatPeer(ctx, self, id)
	if err != nil {
		return fmt.Errorf("ChatUsecase.ensurePeerReachable: %w", err)
	}
	return u.ensureNotBlocked(ctx, self, peer)
}

// Block stops messages and calls between the caller and target. History stays.
func (u *ChatUsecase) Block(ctx context.Context, self, target uuid.UUID) error {
	if self == target || target == uuid.Nil {
		return fmt.Errorf("usecase.ChatBlock: %w", ErrValidation)
	}
	ok, err := u.store.ChatAccountExists(ctx, target)
	if err != nil {
		return chatError("Block", err)
	}
	if !ok {
		return fmt.Errorf("usecase.ChatBlock: %w", ErrNotFound)
	}
	return chatError("Block", u.store.BlockChatUser(ctx, self, target))
}

func (u *ChatUsecase) Unblock(ctx context.Context, self, target uuid.UUID) error {
	if target == uuid.Nil {
		return fmt.Errorf("usecase.ChatUnblock: %w", ErrValidation)
	}
	return chatError("Unblock", u.store.UnblockChatUser(ctx, self, target))
}

func (u *ChatUsecase) Blocks(ctx context.Context, self uuid.UUID) ([]entity.ChatBlock, error) {
	out, err := u.store.ChatBlocks(ctx, self)
	return out, chatError("Blocks", err)
}

// Report records a report of a user, a message or a job for moderators. Reporting the same target
// again returns the first report (created=false).
func (u *ChatUsecase) Report(ctx context.Context, self uuid.UUID, in ReportInput) (uuid.UUID, bool, error) {
	note := strings.TrimSpace(in.Note)
	target, err := uuid.Parse(strings.TrimSpace(in.TargetID))
	if err != nil || target == uuid.Nil || !reportReasons[in.Reason] || !utf8.ValidString(note) ||
		utf8.RuneCountInString(note) > maxReportNote || strings.ContainsRune(note, 0) {
		return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: %w", ErrValidation)
	}
	r := entity.SafetyReport{ID: uuid.New(), ReporterID: self, TargetKind: in.TargetKind, TargetID: target.String(), Reason: in.Reason, Note: note}
	switch in.TargetKind {
	case entity.ReportUser:
		if target == self {
			return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: %w", ErrValidation)
		}
		ok, err := u.store.ChatAccountExists(ctx, target)
		if err != nil {
			return uuid.Nil, false, chatError("Report", err)
		}
		if !ok {
			return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: %w", ErrNotFound)
		}
		r.TargetAccountID = &target
	case entity.ReportMessage:
		m, err := u.store.ChatMessageForReport(ctx, self, target)
		if err != nil {
			return uuid.Nil, false, chatError("Report", err)
		}
		if m.SenderID == self {
			return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: own message: %w", ErrValidation)
		}
		r.TargetAccountID, r.ConversationID, r.MessageSnapshot = &m.SenderID, &m.ConversationID, &m.Body
	case entity.ReportJob:
	default:
		return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: %w", ErrValidation)
	}

	id, found, err := u.store.SafetyReportID(ctx, self, r.TargetKind, r.TargetID)
	if err != nil {
		return uuid.Nil, false, chatError("Report", err)
	}
	if found {
		return id, false, nil
	}
	today, err := u.store.SafetyReportsToday(ctx, self)
	if err != nil {
		return uuid.Nil, false, chatError("Report", err)
	}
	if today >= maxReportsPerDay {
		return uuid.Nil, false, fmt.Errorf("usecase.ChatReport: %w", ErrReportLimit)
	}
	id, created, err := u.store.InsertSafetyReport(ctx, r)
	return id, created, chatError("Report", err)
}
