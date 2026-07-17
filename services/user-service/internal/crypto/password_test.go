package crypto

import (
	"errors"
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestHashPassword_RoundTrip(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatalf("hash failed: %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=65536,t=3,p=4$") {
		t.Fatalf("unexpected PHC prefix: %s", hash)
	}
	ok, rehash, err := VerifyPassword(hash, "correct horse battery staple")
	if err != nil || !ok {
		t.Fatalf("verify failed: ok=%v err=%v", ok, err)
	}
	if rehash {
		t.Fatal("argon2id hash must not request rehash")
	}
}

func TestVerifyPassword_WrongPassword_Fails(t *testing.T) {
	hash, _ := HashPassword("correct horse battery staple")
	ok, _, err := VerifyPassword(hash, "wrong password entirely")
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if ok {
		t.Fatal("expected mismatch")
	}
}

func TestHashPassword_SaltsDiffer(t *testing.T) {
	a, _ := HashPassword("same input")
	b, _ := HashPassword("same input")
	if a == b {
		t.Fatal("two hashes of same password must differ (random salt)")
	}
}

func TestVerifyPassword_LegacyBcrypt_MatchesAndRequestsRehash(t *testing.T) {
	legacy, err := bcrypt.GenerateFromPassword([]byte("old-style-password"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("bcrypt: %v", err)
	}
	ok, rehash, err := VerifyPassword(string(legacy), "old-style-password")
	if err != nil || !ok {
		t.Fatalf("bcrypt verify failed: ok=%v err=%v", ok, err)
	}
	if !rehash {
		t.Fatal("bcrypt hash must request rehash to argon2id")
	}

	ok, _, err = VerifyPassword(string(legacy), "not-the-password")
	if err != nil || ok {
		t.Fatalf("expected bcrypt mismatch: ok=%v err=%v", ok, err)
	}
}

func TestVerifyPassword_UnknownFormat_Errors(t *testing.T) {
	if _, _, err := VerifyPassword("plaintext-oops", "x"); err == nil {
		t.Fatal("expected error for unrecognized hash format")
	}
}

func TestValidatePassword_TooShort(t *testing.T) {
	if err := ValidatePassword("short123"); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("want ErrWeakPassword; got %v", err)
	}
}

func TestValidatePassword_CommonPassword_Rejected(t *testing.T) {
	// "1234567890" is 10 chars (passes length) but is in the top-10k list.
	if err := ValidatePassword("1234567890"); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("want ErrWeakPassword for common password; got %v", err)
	}
}

func TestValidatePassword_StrongPassword_OK(t *testing.T) {
	if err := ValidatePassword("kQ9#vLm2xTz8wp"); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
}

func TestCommonPasswordList_Loaded(t *testing.T) {
	if len(commonPasswords) < 9000 {
		t.Fatalf("expected ~10k common passwords embedded; got %d", len(commonPasswords))
	}
}

func TestDummyVerify_DoesNotPanic(t *testing.T) {
	DummyVerify()
}
