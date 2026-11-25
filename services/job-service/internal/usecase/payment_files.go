package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Payment files (ADR-062 G15-G16): a transfer screenshot backing a payment record (payment_proof, one
// milestone) and the bank QR image the freelancer asks to be paid with (payee_qr, the contract). Images
// only, uploaded like delivery files (presigned PUT, Complete verifies, inspects, scans, seals and sends
// them to moderation). A file is its uploader's alone until it is put on the record (a payment's proof or
// a payee's QR); then both parties may read it once moderation approved it.

const (
	purposePaymentProof = "payment_proof"
	purposePayeeQR      = "payee_qr"

	paymentFileProof = "proof"
	paymentFileQR    = "payee_qr"

	maxPaymentFileBytes = 5 << 20 // the web's MAX_IMAGE_BYTES
	maxPaymentFiles     = 20      // live files per uploader per contract
)

// PaymentFileRequest declares a payment file: Kind proof (MilestoneSeq required) or payee_qr.
type PaymentFileRequest struct {
	Filename     string `json:"filename"`
	Size         int64  `json:"size"`
	SHA256       string `json:"sha256"`
	Kind         string `json:"kind"`
	MilestoneSeq int    `json:"milestone_seq"`
}

// SubmitPaymentFile records a pending payment image and returns a presigned PUT. A proof is any party's,
// for a milestone of the contract; a payee QR is the freelancer's. The contract still records payments.
func (u *AttachmentUsecase) SubmitPaymentFile(ctx context.Context, v Viewer, contractID uuid.UUID, in PaymentFileRequest) (*AttachmentUpload, error) {
	const op = "AttachmentUsecase.SubmitPaymentFile"
	name := filescan.CleanFilename(in.Filename)
	digest, err := hex.DecodeString(in.SHA256)
	fields := map[string]string{}
	if name == "" || !isImageName(name) {
		fields["filename"] = "must end in .png, .jpg, .jpeg or .webp"
	}
	if limit := min(u.cfg.MaxBytes, maxPaymentFileBytes); in.Size < 1 || in.Size > limit {
		fields["size"] = fmt.Sprintf("must be 1 to %d bytes", limit)
	}
	if err != nil || len(digest) != sha256.Size {
		fields["sha256"] = "must be 64 hex characters"
	}
	switch in.Kind {
	case paymentFileProof:
		if in.MilestoneSeq < 1 {
			fields["milestone_seq"] = "required"
		}
	case paymentFileQR:
		in.MilestoneSeq = 0
	default:
		fields["kind"] = "must be proof or payee_qr"
	}
	if len(fields) > 0 {
		return nil, fmt.Errorf(op+": %w", &ValidationError{Fields: fields})
	}
	var out *AttachmentUpload
	err = lockedContract(ctx, u.store, contractID, func(tx *repository.Tx, _ *entity.Job, c *entity.Contract) error {
		switch role := contractRole(c, &v); {
		case role != partyClient && role != partyFreelancer:
			return ErrNotFound
		case in.Kind == paymentFileQR && role != partyFreelancer:
			return ErrForbidden
		case !paymentOpen(c):
			return ErrPaymentClosed
		}
		if in.Kind == paymentFileProof {
			ms, err := tx.Milestones(ctx, c.ID)
			if err != nil {
				return err
			}
			if !slices.ContainsFunc(ms, func(m entity.Milestone) bool { return m.Seq == in.MilestoneSeq }) {
				return ErrNotFound
			}
		}
		now := u.now()
		if err := checkNotBlocked(ctx, tx, v.AccountID, now, u.cfg.StrikeLimit, u.cfg.StrikeWindow, u.cfg.RescanAfter); err != nil {
			return err
		}
		n, err := tx.CountPaymentFiles(ctx, c.ID, v.AccountID)
		if err != nil {
			return err
		}
		if n >= maxPaymentFiles {
			return ErrAttachmentLimit
		}
		purpose := map[string]string{paymentFileProof: purposePaymentProof, paymentFileQR: purposePayeeQR}[in.Kind]
		a := &entity.Attachment{ID: uuid.New(), JobID: c.JobID, UploadedBy: v.AccountID, Filename: name,
			SizeBytes: in.Size, ContentHash: digest, ScanStatus: scanPending, CreatedAt: now, Purpose: purpose,
			ContractID: &c.ID, MilestoneSeq: in.MilestoneSeq}
		a.StorageKey = fmt.Sprintf("contracts/%s/payments/%s", c.ID, a.ID)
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

// CompletePaymentFile verifies, inspects, scans and seals the uploader's own payment image (finish).
func (u *AttachmentUsecase) CompletePaymentFile(ctx context.Context, v Viewer, contractID, id uuid.UUID) (*entity.Attachment, error) {
	const op = "AttachmentUsecase.CompletePaymentFile"
	_, a, err := u.paymentFile(ctx, contractID, id)
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	if a.UploadedBy != v.AccountID {
		return nil, ErrNotFound
	}
	return u.finish(ctx, a, op)
}

// PaymentFileContent returns the plaintext of a clean payment image to a party: the uploader always, the
// other party once the file is on the record and moderation approved it.
func (u *AttachmentUsecase) PaymentFileContent(ctx context.Context, v *Viewer, contractID, id uuid.UUID) (*entity.Attachment, []byte, error) {
	const op = "AttachmentUsecase.PaymentFileContent"
	c, a, err := u.paymentFile(ctx, contractID, id)
	if err != nil {
		return nil, nil, fmt.Errorf(op+": %w", err)
	}
	role := contractRole(c, v)
	own := v != nil && a.UploadedBy == v.AccountID
	if (role != partyClient && role != partyFreelancer) || a.ScanStatus != scanClean {
		return nil, nil, ErrNotFound
	}
	if !own {
		shared, err := u.store.PaymentFileShared(ctx, a.ID)
		if err != nil {
			return nil, nil, fmt.Errorf(op+": %w", err)
		}
		if !shared || (a.Moderation != "" && a.Moderation != moderationApproved) {
			return nil, nil, ErrNotFound
		}
	}
	a, data, err := u.openClean(ctx, a)
	if err != nil {
		return nil, nil, fmt.Errorf(op+": %w", err)
	}
	return a, data, nil
}

// paymentFile reads a contract and one of its live payment files; either missing is ErrNotFound.
func (u *AttachmentUsecase) paymentFile(ctx context.Context, contractID, id uuid.UUID) (*entity.Contract, *entity.Attachment, error) {
	c, err := u.store.ContractByID(ctx, contractID)
	var a *entity.Attachment
	if err == nil {
		a, err = u.store.PaymentFile(ctx, contractID, id)
	}
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	return c, a, err
}

// paymentOpen: the contract still records payments (signed, completed or terminated).
func paymentOpen(c *entity.Contract) bool {
	return slices.Contains([]string{contractSigned, contractCompleted, contractTerminated}, c.Status)
}

// usablePaymentFile checks file id of purpose for a record by account by: uploaded by it, scanned clean
// and not rejected by moderation. For a proof, of milestone seq. Missing or unusable is a field error.
func usablePaymentFile(ctx context.Context, tx *repository.Tx, c *entity.Contract, id uuid.UUID, purpose string, seq int, by uuid.UUID, field string) error {
	a, err := tx.LockPaymentFile(ctx, c.ID, id)
	bad := ""
	switch {
	case errors.Is(err, repository.ErrNotFound):
		bad = "not found"
	case err != nil:
		return err
	case a.Purpose != purpose || a.UploadedBy != by || (purpose == purposePaymentProof && a.MilestoneSeq != seq):
		bad = "not found"
	case a.ScanStatus != scanClean:
		bad = "the image is not scanned clean yet"
	case a.Moderation == moderationRejected:
		bad = "the image was rejected"
	}
	if bad != "" {
		return &ValidationError{Fields: map[string]string{field: bad}}
	}
	return nil
}
