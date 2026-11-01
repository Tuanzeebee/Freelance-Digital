package kycdoc

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"testing"

	"github.com/makiuchi-d/gozxing"
	"github.com/makiuchi-d/gozxing/qrcode"
)

const samplePayload = "079203001234|123456789|Nguyễn Văn An|01021999|Nam|12 Lê Lợi, Quận 1|15082021"

// cardPhoto draws a QR on a pale background, like a card filling the frame.
func cardPhoto(t *testing.T, text string) []byte {
	t.Helper()
	matrix, err := qrcode.NewQRCodeWriter().Encode(text, gozxing.BarcodeFormat_QR_CODE, 300, 300, map[gozxing.EncodeHintType]interface{}{gozxing.EncodeHintType_CHARACTER_SET: "UTF-8"})
	if err != nil {
		t.Fatalf("encode: %v", err)
	}
	canvas := image.NewRGBA(image.Rect(0, 0, 900, 570))
	draw.Draw(canvas, canvas.Bounds(), image.NewUniform(color.RGBA{235, 240, 235, 255}), image.Point{}, draw.Src)
	for y := 0; y < matrix.GetHeight(); y++ {
		for x := 0; x < matrix.GetWidth(); x++ {
			c := color.White
			if matrix.Get(x, y) {
				c = color.Black
			}
			canvas.Set(560+x, 40+y, c)
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, canvas, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("jpeg: %v", err)
	}
	return buf.Bytes()
}

func TestParseQR_IDCard_KeepsOnlyWhatIsNeeded(t *testing.T) {
	read, ok := ParseQR(samplePayload)
	if !ok {
		t.Fatal("a card payload must parse")
	}
	if read.Number != "079203001234" || read.OldNumber != "123456789" || read.Name != "Nguyễn Văn An" || read.DOB != "1999-02-01" {
		t.Fatalf("read = %+v", read)
	}
}

func TestParseQR_OldNumber_OnlyFromANumberField(t *testing.T) {
	for text, want := range map[string]string{
		"079203001234||Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021":             "",
		"079203001234|079203001234|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021": "",
		"079203001234|079203009999|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021": "079203009999",
	} {
		read, ok := ParseQR(text)
		if !ok || read.OldNumber != want {
			t.Errorf("%q gave %+v", text, read)
		}
	}
}

func TestParseQR_OtherLayouts_FoundByShape(t *testing.T) {
	for _, text := range []string{
		"079203001234||Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021",             // no old number
		"079203001234|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021",              // field removed
		"079203001234|123456789|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021|x|", // fields added
		"079203001234|Nguyễn Văn An|01021999",                                     // the minimum
	} {
		read, ok := ParseQR(text)
		if !ok {
			t.Errorf("%q must parse", text)
			continue
		}
		if read.Number != "079203001234" || read.Name != "Nguyễn Văn An" || read.DOB != "1999-02-01" {
			t.Errorf("%q gave %+v", text, read)
		}
	}
}

func TestParseQR_NotAnIDCard_Rejected(t *testing.T) {
	for _, text := range []string{
		"https://example.com/promo",
		"a|b|c|d|e|f",
		"079203001234|123|Name|99999999|Nam|Addr|15082021",
		"079203001234|123||01021999|Nam|Addr|15082021",
		"12345|123|Name|01021999|Nam|Addr|15082021",
	} {
		if _, ok := ParseQR(text); ok {
			t.Errorf("%q must not parse", text)
		}
	}
}

func TestReadQR_FindsTheCardOnEitherSide(t *testing.T) {
	blank := cardPhoto(t, "https://example.com")
	read, unknown := ReadQR(blank, cardPhoto(t, samplePayload))
	if read == nil || read.Number != "079203001234" || unknown {
		t.Fatalf("read = %+v, unknown = %v", read, unknown)
	}
}

func TestReadQR_AnotherQR_ReportedAsUnknown(t *testing.T) {
	read, unknown := ReadQR(cardPhoto(t, "https://example.com"), nil)
	if read != nil || !unknown {
		t.Fatalf("read = %+v, unknown = %v", read, unknown)
	}
}

func TestReadQR_GarbagePhoto_ReturnsNothing(t *testing.T) {
	read, unknown := ReadQR([]byte("not an image"), nil)
	if read != nil || unknown {
		t.Fatalf("read = %+v, unknown = %v", read, unknown)
	}
}

func TestSameName_IgnoresCaseAccentsAndSpacing(t *testing.T) {
	for _, pair := range [][2]string{
		{"Nguyễn Văn An", "NGUYỄN  VĂN AN"},
		{"Nguyễn Văn An", "nguyen van an"},
		{"Đặng Thị Đào", "DANG THI DAO"},
		{"Nguyễn Van An", "Nguyễn Văn An"}, // decomposed, as macOS may type it
	} {
		if !SameName(pair[0], pair[1]) {
			t.Errorf("%q and %q must match", pair[0], pair[1])
		}
	}
	if SameName("Nguyễn Văn An", "Nguyễn Văn Anh") {
		t.Error("different names must not match")
	}
}
