package usecase

import (
	"slices"
	"strings"
	"testing"
)

func TestNewOrderCode_Generated_IsValidAndShort(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 1000; i++ {
		c, err := NewOrderCode()
		if err != nil {
			t.Fatal(err)
		}
		if !ValidOrderCode(c) || len(c) != 10 || strings.ContainsAny(c, "01OI") {
			t.Fatalf("bad code %q", c)
		}
		seen[c] = true
	}
	if len(seen) < 999 {
		t.Fatalf("too many collisions: %d unique of 1000", len(seen))
	}
}

func TestValidOrderCode_SingleCharTypo_Detected(t *testing.T) {
	c, _ := NewOrderCode()
	for pos := len(codePrefix); pos < codeLen; pos++ {
		for i := 0; i < len(codeAlphabet); i++ {
			if codeAlphabet[i] == c[pos] {
				continue
			}
			typo := c[:pos] + string(codeAlphabet[i]) + c[pos+1:]
			if ValidOrderCode(typo) {
				t.Fatalf("typo %q of %q passed the checksum", typo, c)
			}
		}
	}
}

func TestValidOrderCode_Malformed_Rejected(t *testing.T) {
	for _, s := range []string{"", "FDA", "XDA7K2Q9MX", "FDA7K2Q9M", "FDA7K2Q9MXX", "FDA0K2Q9MX", "fda7k2q9mx"} {
		if ValidOrderCode(s) {
			t.Errorf("%q accepted", s)
		}
	}
}

// Bank apps mangle transfer content in many ways; the code must survive them.
func TestFindOrderCode_RealWorldVariants_Extracted(t *testing.T) {
	c, _ := NewOrderCode()
	lower := strings.ToLower(c)
	spaced := c[:3] + " " + c[3:6] + " " + c[6:]
	variants := []string{
		c,
		lower,
		spaced,
		"CT " + c,
		c + " chuyen tien",
		"Thanh toán đơn " + c + " cảm ơn",
		"MBVCB.3456789012.123456." + c + ".CT tu 0123456789 NGUYEN VAN A toi 9876",
		"IBFT " + lower + " NGUYEN VAN A",
		c[:3] + "-" + c[3:],
		c[:3] + "." + c[3:7] + "." + c[7:],
		"  " + c + "  ",
		"\t" + c + "\n",
		"NGUYEN VAN A chuyen khoan " + spaced,
		"FDA " + c, // stray prefix before the real code
		"REF" + c + "END",
		"Đ " + c + " ĐƠN",
		"TRAN VAN FDA " + c, // name contains FDA
		"123456789 " + c + " 987654321",
		strings.ToUpper("tt " + lower),
		"ma don: " + c[:5] + " " + c[5:],
	}
	for _, v := range variants {
		if got := FindOrderCodes(v); !slices.Contains(got, c) {
			t.Errorf("FindOrderCodes(%q) = %q; want it to contain %q", v, got, c)
		}
	}
}

func TestFindOrderCode_NoCode_NotFound(t *testing.T) {
	for _, v := range []string{"", "chuyen tien", "FDA", "FDA1234567", "FDA7K2Q9M"} {
		if got := FindOrderCodes(v); len(got) != 0 {
			t.Errorf("FindOrderCodes(%q) = %q, want none", v, got)
		}
	}
}

// codeWith builds a well-formed code with the given prefix around a fixed body.
func codeWith(prefix, body string) string { return prefix + body + string(luhnCheck(body)) }

func TestFindCodes_PVS_FoundFDAIgnored(t *testing.T) {
	pvs, fda := codeWith("PVS", "7K2Q9M"), codeWith("FDA", "8L3R4N")
	content := "CT tu NGUYEN VAN A " + strings.ToLower(pvs) + " ghi chu " + fda
	if got := FindCodes(content, "PVS"); len(got) != 1 || got[0] != pvs {
		t.Fatalf("FindCodes(PVS) = %v, want [%s]", got, pvs)
	}
	if got := FindOrderCodes(content); len(got) != 1 || got[0] != fda {
		t.Fatalf("FindOrderCodes = %v, want [%s]", got, fda)
	}
	if ValidOrderCode(pvs) || !ValidCode(pvs, "PVS") || ValidCode(fda, "PVS") {
		t.Fatal("prefixes must not validate each other")
	}
}
