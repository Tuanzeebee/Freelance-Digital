package usecase

import (
	"errors"
	"strings"
	"testing"
)

func TestProfileContacts_InvalidField_ReturnsItsFieldError(t *testing.T) {
	ptr := func(s string) *string { return &s }
	cases := []struct {
		name string
		in   UpdateProfileInput
		want *FieldError
	}{
		{"location too long", UpdateProfileInput{Location: ptr(strings.Repeat("a", 121))}, ErrInvalidLocation},
		{"email", UpdateProfileInput{ContactEmail: ptr("not-an-email")}, ErrInvalidContactEmail},
		{"github url pasted", UpdateProfileInput{Github: ptr("https://github.com/octocat")}, ErrInvalidGithub},
		{"github leading hyphen", UpdateProfileInput{Github: ptr("-octocat")}, ErrInvalidGithub},
		{"github double hyphen", UpdateProfileInput{Github: ptr("octo--cat")}, ErrInvalidGithub},
		{"github too long", UpdateProfileInput{Github: ptr(strings.Repeat("a", 40))}, ErrInvalidGithub},
		{"twitter at sign", UpdateProfileInput{Twitter: ptr("@jack")}, ErrInvalidTwitter},
		{"twitter too long", UpdateProfileInput{Twitter: ptr(strings.Repeat("a", 16))}, ErrInvalidTwitter},
		{"telegram too short", UpdateProfileInput{Telegram: ptr("abcd")}, ErrInvalidTelegram},
		{"telegram starts with digit", UpdateProfileInput{Telegram: ptr("1abcde")}, ErrInvalidTelegram},
		{"telegram trailing underscore", UpdateProfileInput{Telegram: ptr("abcde_")}, ErrInvalidTelegram},
		{"portfolio scheme", UpdateProfileInput{PortfolioURL: ptr("ftp://example.com")}, ErrInvalidPortfolioURL},
		{"timezone", UpdateProfileInput{Timezone: ptr("Mars/Olympus")}, ErrInvalidTimezone},
		{"newline", UpdateProfileInput{Github: ptr("octo\ncat")}, ErrInvalidGithub},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validateProfileContacts(&tc.in)
			var field *FieldError
			if !errors.As(err, &field) || field != tc.want {
				t.Fatalf("want %s; got %v", tc.want.Code, err)
			}
			if !errors.Is(err, ErrValidation) {
				t.Fatal("a field error must still be an ErrValidation")
			}
		})
	}
}

func TestProfileContacts_ValidHandles_Accepted(t *testing.T) {
	ptr := func(s string) *string { return &s }
	in := UpdateProfileInput{
		Github: ptr(" octo-cat "), Twitter: ptr("jack_dorsey"), Telegram: ptr("prova_support"),
		PortfolioURL: ptr("https://example.com/me"), Timezone: ptr("Asia/Ho_Chi_Minh"), ContactEmail: ptr("me@example.com"),
		Location: ptr("Hà Nội"),
	}
	if err := validateProfileContacts(&in); err != nil {
		t.Fatalf("valid contacts rejected: %v", err)
	}
	if *in.Github != "octo-cat" {
		t.Fatalf("surrounding spaces must be trimmed; got %q", *in.Github)
	}
	empty := UpdateProfileInput{Github: ptr(""), Twitter: ptr(""), Telegram: ptr(""), PortfolioURL: ptr(""), Timezone: ptr("")}
	if err := validateProfileContacts(&empty); err != nil {
		t.Fatalf("clearing a field must be allowed: %v", err)
	}
}

func TestValidateProfileInput_BadCountry_ReturnsCountryFieldError(t *testing.T) {
	for _, cc := range []string{"VNM", "V1", "1N"} {
		c := cc
		if err := validateProfileInput(&UpdateProfileInput{Country: &c}, nil); err != ErrInvalidCountry {
			t.Fatalf("%q: want ErrInvalidCountry; got %v", cc, err)
		}
	}
	vn := " vn "
	if err := validateProfileInput(&UpdateProfileInput{Country: &vn}, nil); err != nil || vn != "VN" {
		t.Fatalf("lowercase code must normalize to VN; got %q, %v", vn, err)
	}
}
