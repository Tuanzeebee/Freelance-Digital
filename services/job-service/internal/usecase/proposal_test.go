package usecase

import (
	"errors"
	"strings"
	"testing"
)

func okProposal() ProposalInput {
	return ProposalInput{PriceVND: 5_000_000, Days: 10, CoverLetter: strings.Repeat("a", 50)}
}

func TestValidateProposal_Limits_FieldMessages(t *testing.T) {
	for _, tc := range []struct {
		name  string
		edit  func(*ProposalInput)
		field string // "" means valid
	}{
		{"valid", func(*ProposalInput) {}, ""},
		{"price lower bound", func(p *ProposalInput) { p.PriceVND = 100_000 }, ""},
		{"price upper bound", func(p *ProposalInput) { p.PriceVND = 2_000_000_000 }, ""},
		{"price below", func(p *ProposalInput) { p.PriceVND = 99_999 }, "price_vnd"},
		{"price zero", func(p *ProposalInput) { p.PriceVND = 0 }, "price_vnd"},
		{"price negative", func(p *ProposalInput) { p.PriceVND = -5 }, "price_vnd"},
		{"price above", func(p *ProposalInput) { p.PriceVND = 2_000_000_001 }, "price_vnd"},
		{"days one", func(p *ProposalInput) { p.Days = 1 }, ""},
		{"days 365", func(p *ProposalInput) { p.Days = 365 }, ""},
		{"days zero", func(p *ProposalInput) { p.Days = 0 }, "days"},
		{"days above", func(p *ProposalInput) { p.Days = 366 }, "days"},
		{"letter 49", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 49) }, "cover_letter"},
		{"letter 1000", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 1000) }, ""},
		{"letter 1001", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 1001) }, "cover_letter"},
		{"letter counts runes, not bytes", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("ế", 1000) }, ""},
		{"letter padding does not count", func(p *ProposalInput) { p.CoverLetter = "  " + strings.Repeat("a", 49) + "  " }, "cover_letter"},
		{"letter newline tab cr allowed", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 48) + "\n\t\r" + "bb" }, ""},
		{"letter NUL", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 60) + "\x00" }, "cover_letter"},
		{"letter escape", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 60) + "\x1b[31m" }, "cover_letter"},
		{"letter invalid UTF-8", func(p *ProposalInput) { p.CoverLetter = strings.Repeat("a", 60) + "\xff\xfe" }, "cover_letter"},
	} {
		in := okProposal()
		tc.edit(&in)
		err := validateProposal(in)
		var ve *ValidationError
		switch {
		case tc.field == "" && err != nil:
			t.Errorf("%s: err = %v, want nil", tc.name, err)
		case tc.field != "" && (!errors.As(err, &ve) || ve.Fields[tc.field] == "" || len(ve.Fields) != 1):
			t.Errorf("%s: err = %v, want exactly one failure on %s", tc.name, err, tc.field)
		}
	}
}

func TestValidateProposal_EverythingWrong_AllFieldsReported(t *testing.T) {
	var ve *ValidationError
	err := validateProposal(ProposalInput{})
	if !errors.As(err, &ve) || len(ve.Fields) != 3 || !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ValidationError on price_vnd, days, cover_letter", err)
	}
}
