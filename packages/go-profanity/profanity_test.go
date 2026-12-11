package profanity

import (
	"strings"
	"testing"

	"golang.org/x/text/unicode/norm"
)

func TestMask_OffensiveWords_Masked(t *testing.T) {
	cases := map[string]string{
		"Đồ ngu, làm ăn kiểu gì vậy":   "** ***, làm ăn kiểu gì vậy",
		"thiết kế như cặc":             "thiết kế như ***",
		"ĐỊT mẹ deadline":              "*** mẹ deadline",
		"đéo hiểu brief":               "*** hiểu brief",
		"logo xấu vcl":                 "logo xấu ***",
		"vcllll luôn":                  "****** luôn",
		"đmmmm":                        "*****",
		"Đ.M khách":                    "*** khách",
		"v c l thật":                   "***** thật",
		"thằng   óc chó":               "thằng   ** ***",
		"what the fuck is this":        "what the **** is this",
		"FUUUUCK":                      "*******",
		"this is sh1t":                 "this is ****",
		"piece of shit work":           "***** ** **** work",
		"mẹ cha mày":                   "** *** ***",
		"tags: lồn, design, bullshit!": "tags: ***, design, ********!",
	}
	for in, want := range cases {
		if got := Mask(in); got != want {
			t.Errorf("Mask(%q) = %q, want %q", in, got, want)
		}
	}
}

// Every one of these reads as an ordinary word to someone: none may change.
func TestMask_OrdinaryText_Unchanged(t *testing.T) {
	for _, in := range []string{
		"Thiết kế logo cho các doanh nghiệp vừa và nhỏ",
		"Quà tặng bố mẹ, buổi sáng đầu buổi họp",
		"Nhân vật cao lớn, tuổi lớn, Tết lớn, một lon nước",
		"Đeo kính, đeo khẩu trang",
		"Bông tai ở dái tai, chim cu gáy, áo cũ",
		"Ngủ ngon, quân ngũ, ngu ngơ",
		"Hãm phanh, vãi lúa, hoảng sảng, chích ngừa, múa xoạc chân",
		"DM mình để trao đổi, câu lệnh SQL DML, phím Del, 5 ml, CL 200",
		"Laptop Dell được giảm giá, Dell chạy nhanh",
		"Bảng màu nude, panties mockup, hardcore gaming, butt joint",
		"Giá XXX VND, tốt nghiệp cum laude, Niger và Nigeria",
		"class, assessment, Scunthorpe, cocktail, Dickens, Essex",
		"Con chó nhà tôi, kệ mẹ nó, chết mẹ rồi, tổ sư nghề mộc",
		"lol 😂 haha",
		"Giá 100.000đ, phiên bản 1.3.5, mã A1B2",
		"a. b. c. d. e",
	} {
		if got := Mask(in); got != in {
			t.Errorf("Mask(%q) = %q, want unchanged", in, got)
		}
	}
}

// Listed words glued together with no space (a title of "cặccặccặc") are one long word:
// it is masked when it splits entirely into listed words or phrases written without spaces.
func TestMask_ListedWordsGlued_Masked(t *testing.T) {
	cases := map[string]string{
		"cặccặccặccặccặccặc":  "******************",
		"CẶCCẶC thiết kế":     "****** thiết kế",
		"địtđịt khách":        "****** khách",
		"đmvcl":               "*****",
		"fuckfuckfuck this":   "************ this",
		"bullshitfuck":        "************",
		"mẹchamày":            "********",
		"cặc cặccặc, lồnlồn!": "*** ******, ******!",
		"sh1tsh1t":            "********",
	}
	for in, want := range cases {
		if got := Mask(in); got != want {
			t.Errorf("Mask(%q) = %q, want %q", in, got, want)
		}
	}
}

// Glued text that is not made only of listed words stays: no substring matching.
func TestMask_GluedWithOrdinaryParts_Unchanged(t *testing.T) {
	for _, in := range []string{
		"cặcxyz", "abccặc", "assassin", "classclass", "Scunthorpe", "cocktailcocktail",
		"Dickens", "buổibuổi", "cáccác", "mẹmẹ", "hashtag #designthinking",
	} {
		if got := Mask(in); got != in {
			t.Errorf("Mask(%q) = %q, want unchanged", in, got)
		}
	}
}

func TestMask_DecomposedInput_MaskedAsNFC(t *testing.T) {
	in := norm.NFD.String("đéo được")
	if in == "đéo được" {
		t.Fatal("test input is not decomposed")
	}
	if got := Mask(in); got != "*** được" {
		t.Fatalf("Mask(NFD) = %q", got)
	}
}

func TestMask_Empty_Unchanged(t *testing.T) {
	if Mask("") != "" {
		t.Fatal("empty")
	}
}

func TestLists_EveryEntryMasksItself(t *testing.T) {
	for first, phrases := range byFirst {
		for _, p := range phrases {
			in := strings.Join(p, " ")
			if got := Mask(in); strings.Trim(got, "* ") != "" {
				t.Errorf("entry %q (first %q) masked to %q", in, first, got)
			}
		}
	}
}
