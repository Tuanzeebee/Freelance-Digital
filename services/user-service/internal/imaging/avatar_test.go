package imaging

import (
	"bytes"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func pngBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, w, h))); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

func TestProcessAvatar_ValidPNG_ThreeSquareJPEGs(t *testing.T) {
	out, err := ProcessAvatar(pngBytes(t, 1000, 800))
	if err != nil {
		t.Fatalf("ProcessAvatar: %v", err)
	}
	for name, edge := range AvatarSizes {
		img, format, err := image.Decode(bytes.NewReader(out[name]))
		if err != nil {
			t.Fatalf("variant %s does not decode: %v", name, err)
		}
		if format != "jpeg" {
			t.Errorf("variant %s format = %s, want jpeg (re-encode strips EXIF)", name, format)
		}
		if img.Bounds().Dx() != edge || img.Bounds().Dy() != edge {
			t.Errorf("variant %s = %dx%d, want %dx%d", name, img.Bounds().Dx(), img.Bounds().Dy(), edge, edge)
		}
	}
}

// Spec integration test 17: an .exe renamed to .png is caught by magic bytes.
func TestProcessAvatar_ExeRenamedToPNG_Rejected(t *testing.T) {
	exe := append([]byte("MZ\x90\x00\x03\x00\x00\x00"), bytes.Repeat([]byte{0x4b}, 600)...)
	if _, err := ProcessAvatar(exe); !errors.Is(err, ErrUnsupportedImage) {
		t.Fatalf("err = %v, want ErrUnsupportedImage", err)
	}
}

func TestProcessAvatar_OversizeBytes_Rejected(t *testing.T) {
	big := make([]byte, MaxUploadBytes+1)
	if _, err := ProcessAvatar(big); !errors.Is(err, ErrImageTooLarge) {
		t.Fatalf("err = %v, want ErrImageTooLarge", err)
	}
}

func TestProcessAvatar_DimensionBomb_Rejected(t *testing.T) {
	// 8001x1 is cheap to encode but crosses the dimension cap — must be
	// rejected from the header, before full pixel decode.
	if _, err := ProcessAvatar(pngBytes(t, maxDimension+1, 1)); !errors.Is(err, ErrImageTooLarge) {
		t.Fatalf("err = %v, want ErrImageTooLarge", err)
	}
}

func TestProcessAvatar_JPEGInput_Accepted(t *testing.T) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 30, 90)), nil); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	out, err := ProcessAvatar(buf.Bytes())
	if err != nil {
		t.Fatalf("ProcessAvatar(jpeg): %v", err)
	}
	if len(out) != len(AvatarSizes) {
		t.Fatalf("variants = %d, want %d", len(out), len(AvatarSizes))
	}
}
