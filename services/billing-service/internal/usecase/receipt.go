package usecase

import (
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"strings"

	"github.com/golang-jwt/jwt/v5"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// ParseReceiptKey reads GEN_RECEIPT_SIGNING_KEY: an Ed25519 PKCS#8 key as PEM, or as base64 DER
// (one line, for .env files). Returns the key and its kid.
func ParseReceiptKey(v string) (ed25519.PrivateKey, string, error) {
	v = strings.TrimSpace(v)
	var der []byte
	if b, _ := pem.Decode([]byte(v)); b != nil {
		der = b.Bytes
	} else {
		d, err := base64.StdEncoding.DecodeString(v)
		if err != nil {
			return nil, "", errors.New("usecase.ParseReceiptKey: not PEM or base64")
		}
		der = d
	}
	k, err := x509.ParsePKCS8PrivateKey(der)
	if err != nil {
		return nil, "", fmt.Errorf("usecase.ParseReceiptKey: %w", err)
	}
	priv, ok := k.(ed25519.PrivateKey)
	if !ok {
		return nil, "", errors.New("usecase.ParseReceiptKey: not an Ed25519 key")
	}
	return priv, goauth.ReceiptKeyID(priv.Public().(ed25519.PublicKey)), nil
}

// SetReceiptKey turns on receipts (ADR-060 §9); without a key no generation gets one.
func (u *CreditUsecase) SetReceiptKey(priv ed25519.PrivateKey, kid string) {
	u.receiptKey, u.receiptKID = priv, kid
}

// receipt signs a draftable, succeeded generation whose output is still kept; "" otherwise.
func (u *CreditUsecase) receipt(g *entity.Generation) (string, error) {
	aud := goauth.ReceiptAudience(g.Action)
	if u.receiptKey == nil || aud == "" || g.Status != "succeeded" || g.Output == "" || g.FinishedAt == nil {
		return "", nil
	}
	s, err := goauth.SignReceipt(u.receiptKey, u.receiptKID, goauth.ReceiptClaims{SV: goauth.ReceiptSchemaVersion,
		Act: g.Action, St: g.Status, OH: goauth.OutputHash(g.Output),
		RegisteredClaims: jwt.RegisteredClaims{Issuer: goauth.ReceiptIssuer, Audience: jwt.ClaimStrings{aud},
			Subject: g.AccountID.String(), ID: g.ID.String(), IssuedAt: jwt.NewNumericDate(*g.FinishedAt),
			ExpiresAt: jwt.NewNumericDate(g.FinishedAt.Add(OutputTTL))}})
	if err != nil {
		return "", fmt.Errorf("usecase.receipt: %w", err)
	}
	return s, nil
}
