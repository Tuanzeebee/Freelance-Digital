package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"path"
	"strings"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Delivery files (03 §5): the freelancer of a signed contract uploads files for one milestone the way a
// client uploads brief files (presigned PUT, Complete verifies, inspects, scans and seals), then lists
// them in a submission (ContractUsecase.Deliver). A file belongs to its contract and milestone: the
// brief routes never see it (Complete, Content and Remove answer ErrNotFound).

// Moderator download reasons (D6b); "other" needs a 1-200 character text.
var downloadReasons = []string{"dispute_review", "abuse_report", "legal_request", "other"}

const maxDownloadReasonText = 200

// deliveryExt reports whether name may be a delivery file: the brief allowlist without .zip (D22).
func deliveryExt(name string) bool {
	return filescan.AllowedExt(name) && strings.ToLower(path.Ext(name)) != ".zip"
}

// SubmitDeliveryFile records a pending file for milestone seq of a signed contract and returns a
// presigned PUT. Only the contract's freelancer, while the milestone takes a submission (open or
// revision requested), within MaxBytes and maxDeliveryFiles pending files, and not blocked by strikes.
func (u *AttachmentUsecase) SubmitDeliveryFile(ctx context.Context, v Viewer, contractID uuid.UUID, seq int, in AttachmentRequest) (*AttachmentUpload, error) {
	const op = "AttachmentUsecase.SubmitDeliveryFile"
	name := filescan.CleanFilename(in.Filename)
	digest, err := hex.DecodeString(in.SHA256)
	fields := map[string]string{}
	switch {
	case strings.ToLower(path.Ext(name)) == ".zip":
		fields["filename"] = "a delivery cannot be a .zip: upload the files themselves"
	case name == "" || !deliveryExt(name):
		fields["filename"] = "must end in .pdf, .png, .jpg, .jpeg, .webp or .docx"
	}
	if in.Size < 1 || in.Size > u.cfg.MaxBytes {
		fields["size"] = fmt.Sprintf("must be 1 to %d bytes", u.cfg.MaxBytes)
	}
	if err != nil || len(digest) != sha256.Size {
		fields["sha256"] = "must be 64 hex characters"
	}
	if len(fields) > 0 {
		return nil, fmt.Errorf(op+": %w", &ValidationError{Fields: fields})
	}
	var out *AttachmentUpload
	err = lockedContract(ctx, u.store, contractID, func(tx *repository.Tx, _ *entity.Job, c *entity.Contract) error {
		switch role := contractRole(c, &v); {
		case role == "":
			return ErrNotFound
		case role != partyFreelancer:
			return ErrForbidden
		case c.Status != contractSigned:
			return ErrInvalidState
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		rec, err := tx.DeliveryRecord(ctx, c.ID)
		if err != nil {
			return err
		}
		now := u.now()
		md, ok := stateOf(milestoneStates(c, ms, rec, now), seq)
		if !ok {
			return ErrNotFound
		}
		if md.State != milestoneOpen && md.State != milestoneRevisionRequested {
			return ErrInvalidState
		}
		if err := checkNotBlocked(ctx, tx, v.AccountID, now, u.cfg.StrikeLimit, u.cfg.StrikeWindow, u.cfg.RescanAfter); err != nil {
			return err
		}
		n, err := tx.CountPendingDeliveryFiles(ctx, c.ID, seq)
		if err != nil {
			return err
		}
		if n >= maxDeliveryFiles {
			return ErrAttachmentLimit
		}
		a := &entity.Attachment{ID: uuid.New(), JobID: c.JobID, UploadedBy: v.AccountID, Filename: name,
			SizeBytes: in.Size, ContentHash: digest, ScanStatus: scanPending, CreatedAt: now, Purpose: purposeDelivery,
			ContractID: &c.ID, MilestoneSeq: seq}
		a.StorageKey = fmt.Sprintf("contracts/%s/%d/%s", c.ID, seq, a.ID)
		if err := tx.InsertAttachment(ctx, a); err != nil {
			return err
		}
		out = &AttachmentUpload{Attachment: a, ExpiresAt: now.Add(u.cfg.UploadTTL)}
		out.UploadURL, err = u.blob.PresignPut(ctx, u.cfg.StagingBucket, a.StorageKey, u.cfg.UploadTTL)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	return out, nil
}

// CompleteDeliveryFile verifies, inspects, scans and seals the freelancer's own upload (finish).
func (u *AttachmentUsecase) CompleteDeliveryFile(ctx context.Context, v Viewer, contractID uuid.UUID, seq int, id uuid.UUID) (*entity.Attachment, error) {
	const op = "AttachmentUsecase.CompleteDeliveryFile"
	c, a, err := u.deliveryFile(ctx, contractID, seq, id)
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	if contractRole(c, &v) != partyFreelancer || a.UploadedBy != v.AccountID {
		return nil, ErrNotFound
	}
	return u.finish(ctx, a, op)
}

// RemoveDeliveryFile removes one of the freelancer's files not yet in a submission; a submitted file is
// evidence and stays (ErrInvalidState). A removed malicious file still counts as a strike.
func (u *AttachmentUsecase) RemoveDeliveryFile(ctx context.Context, v Viewer, contractID uuid.UUID, seq int, id uuid.UUID) error {
	err := lockedContract(ctx, u.store, contractID, func(tx *repository.Tx, _ *entity.Job, c *entity.Contract) error {
		if contractRole(c, &v) != partyFreelancer {
			return ErrNotFound
		}
		a, err := tx.LockDeliveryFile(ctx, c.ID, seq, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if a.UploadedBy != v.AccountID {
			return ErrNotFound
		}
		if a.DeliveryID != nil || c.Status != contractSigned {
			return ErrInvalidState
		}
		if err := u.removeObjects(ctx, a); err != nil { // objects first, inside the tx: a storage error rolls back (as Remove)
			return err
		}
		a.DeletedAt = ptr(u.now())
		return tx.SaveAttachment(ctx, a)
	})
	if err != nil {
		return fmt.Errorf("AttachmentUsecase.RemoveDeliveryFile: %w", err)
	}
	return nil
}

// DeliveryFileContent returns the plaintext of a clean delivery file. Both parties may read it from
// signing on, after a termination too (D5: contractRole, not readAccess); a file not yet submitted, or an
// image not yet approved, is its uploader's alone. A moderator gives a reason (D6b). Every download by
// anyone but the uploader is logged as download_delivery just before the bytes are returned; no log, no
// bytes.
func (u *AttachmentUsecase) DeliveryFileContent(ctx context.Context, v *Viewer, contractID uuid.UUID, seq int, id uuid.UUID,
	reasonCode, reasonText string) (*entity.Attachment, []byte, error) {
	const op = "AttachmentUsecase.DeliveryFileContent"
	c, a, err := u.deliveryFile(ctx, contractID, seq, id)
	if err != nil {
		return nil, nil, fmt.Errorf(op+": %w", err)
	}
	role := contractRole(c, v)
	own := v != nil && a.UploadedBy == v.AccountID
	switch {
	case role == "" || c.SignedAt == nil:
		return nil, nil, ErrNotFound
	case !own && (a.DeliveryID == nil || (a.Moderation != "" && a.Moderation != moderationApproved)):
		return nil, nil, ErrNotFound
	case a.ScanStatus != scanClean:
		return nil, nil, ErrNotFound
	case a.Expired:
		return nil, nil, ErrFileExpired // D13: name, size and hash stay in the view
	}
	if role != roleModerator {
		reasonCode, reasonText = "", ""
	} else if err := validateDownloadReason(reasonCode, reasonText); err != nil {
		return nil, nil, fmt.Errorf(op+": %w", err)
	}
	a, data, err := u.openClean(ctx, a)
	if errors.Is(err, ErrNotFound) {
		// the object went after we read the row: a retention round purging it now answers 410 (C13)
		if _, again, rerr := u.deliveryFile(ctx, contractID, seq, id); rerr == nil && again.Expired {
			err = ErrFileExpired
		}
	}
	if err != nil {
		return nil, nil, fmt.Errorf(op+": %w", err)
	}
	if !own {
		e := &entity.AccessEntry{ID: uuid.New(), JobID: c.JobID, AccountID: v.AccountID, AttachmentID: &a.ID,
			ContentHash: a.ContentHash, At: u.now(), IP: cleanIP(v.IP), ReasonCode: reasonCode, ReasonText: reasonText}
		if err := u.store.LogDeliveryDownload(ctx, e); err != nil {
			return nil, nil, fmt.Errorf(op+": %w", err)
		}
	}
	return a, data, nil
}

// validateDownloadReason checks a moderator's reason: one of downloadReasons; the text is required
// for "other" and optional otherwise, at most 200 characters.
func validateDownloadReason(code, text string) error {
	ch := &checker{f: map[string]string{}, publish: true}
	ch.enum("reason_code", code, downloadReasons)
	lo := 0
	if code == "other" {
		lo = 1
	}
	ch.signed("reason_text", text, lo, maxDownloadReasonText)
	if len(ch.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: ch.f}
}

// deliveryFile reads a contract and one live delivery file of its milestone seq; either missing is ErrNotFound.
func (u *AttachmentUsecase) deliveryFile(ctx context.Context, contractID uuid.UUID, seq int, id uuid.UUID) (*entity.Contract, *entity.Attachment, error) {
	c, err := u.store.ContractByID(ctx, contractID)
	var a *entity.Attachment
	if err == nil {
		a, err = u.store.DeliveryFile(ctx, contractID, seq, id)
	}
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	return c, a, err
}
