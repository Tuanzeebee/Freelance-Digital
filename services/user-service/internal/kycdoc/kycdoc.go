// Package kycdoc reads identity data from document photos without any AI: the
// QR code printed on a chip-based Vietnamese ID card carries the holder's data
// as `number|old number|name|ddmmyyyy|gender|address|issue date`.
//
// The QR is not signed. A match shows the photo is consistent with what the
// user declared, never that the user is the holder (ADR-033).
package kycdoc

import (
	"bytes"
	"image"
	_ "image/jpeg" // documents are normalized to JPEG before they get here
	"regexp"
	"strings"
	"time"
	"unicode"

	"github.com/makiuchi-d/gozxing"
	"github.com/makiuchi-d/gozxing/qrcode"
	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// Read is what a document photo gave. The address and the other fields are
// dropped here so they never reach storage.
type Read struct {
	Number string
	// OldNumber is the CMND the card replaced, on cards that list one.
	OldNumber string
	Name      string
	DOB       string // YYYY-MM-DD
}

var (
	cccdNumberRe = regexp.MustCompile(`^[0-9]{12}$`)
	oldNumberRe  = regexp.MustCompile(`^([0-9]{9}|[0-9]{12})$`)
	dobRe        = regexp.MustCompile(`^[0-9]{8}$`)
	// Two words or more, so the gender field ("Nam") is never taken for a name.
	nameRe = regexp.MustCompile(`^\p{L}[\p{L}\p{M}'.-]*( +[\p{L}\p{M}'.-]+)+$`)
)

// ParseQR finds the fields by their shape, not their position: card generations
// differ and the layout of the newest one is not published. The first field of
// each shape wins, which in the known layout means the current number and the
// date of birth, not the issue date. Any other QR (a link, a
// coupon) is not an ID card, so it reports false. The web parses the same way
// (apps/web/lib/kycImage.ts).
func ParseQR(text string) (*Read, bool) {
	var number, oldNumber, name, dob string
	for _, field := range strings.Split(strings.TrimSpace(text), "|") {
		field = strings.TrimSpace(field)
		switch {
		case number == "" && cccdNumberRe.MatchString(field):
			number = field
		case oldNumber == "" && field != number && oldNumberRe.MatchString(field):
			oldNumber = field
		case dob == "" && dobRe.MatchString(field):
			dob = field
		case name == "" && nameRe.MatchString(field):
			name = field
		}
	}
	parsed, err := time.Parse("02012006", dob)
	if number == "" || name == "" || err != nil {
		return nil, false
	}
	return &Read{Number: number, OldNumber: oldNumber, Name: name, DOB: parsed.Format(time.DateOnly)}, true
}

// ReadQR tries each photo in turn and returns the first ID card QR found. The
// side holding the QR differs between card generations. Without a card, unknown
// says a QR did decode but is not one ParseQR understands: a better photo cannot
// change that, and a new card layout would look like this.
func ReadQR(photos ...[]byte) (read *Read, unknown bool) {
	for _, photo := range photos {
		text := decodeQR(photo)
		if text == "" {
			continue
		}
		if card, ok := ParseQR(text); ok {
			return card, false
		}
		unknown = true
	}
	return nil, unknown
}

func decodeQR(photo []byte) (text string) {
	// Untrusted bytes through a third-party decoder: a bad photo is "no QR", not a crash.
	defer func() {
		if recover() != nil {
			text = ""
		}
	}()
	img, _, err := image.Decode(bytes.NewReader(photo))
	if err != nil {
		return ""
	}
	bmp, err := gozxing.NewBinaryBitmapFromImage(img)
	if err != nil {
		return ""
	}
	result, err := qrcode.NewQRCodeReader().Decode(bmp, map[gozxing.DecodeHintType]interface{}{
		gozxing.DecodeHintType_TRY_HARDER:    true,
		gozxing.DecodeHintType_CHARACTER_SET: "UTF-8",
	})
	if err != nil {
		return ""
	}
	return result.GetText()
}

// FoldName reduces a name to the form used for comparing: uppercase, no
// accents, single spaces. Bank account names use the same form (ADR-033).
func FoldName(name string) string {
	strip := transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
	folded, _, err := transform.String(strip, name)
	if err != nil {
		folded = name
	}
	folded = strings.NewReplacer("đ", "d", "Đ", "D").Replace(folded)
	return strings.ToUpper(strings.Join(strings.Fields(folded), " "))
}

// SameName compares two names ignoring case, accents and spacing.
func SameName(a, b string) bool {
	return FoldName(a) == FoldName(b)
}
