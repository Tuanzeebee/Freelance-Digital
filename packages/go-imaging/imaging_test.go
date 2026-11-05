package imaging

import (
	"bytes"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"testing"
)

func pngOf(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func solid(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = 0x80
	}
	return img
}

func size(t *testing.T, data []byte) (int, int) {
	t.Helper()
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	return cfg.Width, cfg.Height
}

func TestGallery_LargePNG_ResizedJPEGs(t *testing.T) {
	thumb, large, err := Gallery(pngOf(t, solid(3000, 2000)))
	if err != nil {
		t.Fatal(err)
	}
	for name, v := range map[string]struct {
		v    Variant
		w, h int
	}{"thumb": {thumb, 480, 320}, "large": {large, 1600, 1067}} {
		if w, h := size(t, v.v.Data); w != v.w || h != v.h || v.v.W != v.w || v.v.H != v.h {
			t.Errorf("%s: got %dx%d (W,H %d,%d), want %dx%d", name, w, h, v.v.W, v.v.H, v.w, v.h)
		}
		if ct := http.DetectContentType(v.v.Data); ct != "image/jpeg" {
			t.Errorf("%s: content type %s", name, ct)
		}
	}
}

func TestGallery_SmallImage_NotUpscaled(t *testing.T) {
	thumb, large, err := Gallery(pngOf(t, solid(300, 200)))
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range []Variant{thumb, large} {
		if w, h := size(t, v.Data); w != 300 || h != 200 {
			t.Errorf("got %dx%d, want 300x200", w, h)
		}
	}
}

func TestGallery_JPEGWithEXIF_MetadataDropped(t *testing.T) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, solid(100, 100), nil); err != nil {
		t.Fatal(err)
	}
	src := buf.Bytes()
	payload := append([]byte("Exif\x00\x00"), bytes.Repeat([]byte{'G', 'P', 'S'}, 20)...)
	seg := []byte{0xFF, 0xE1, 0, 0}
	binary.BigEndian.PutUint16(seg[2:], uint16(len(payload)+2))
	withExif := append(append(append([]byte{}, src[:2]...), append(seg, payload...)...), src[2:]...)
	if !bytes.Contains(withExif, []byte("Exif")) {
		t.Fatal("fixture has no Exif")
	}
	thumb, large, err := Gallery(withExif)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(thumb.Data, []byte("Exif")) || bytes.Contains(large.Data, []byte("Exif")) {
		t.Error("output still contains Exif")
	}
}

func TestLogo_WideTransparentPNG_FitsAndKeepsAlpha(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 1000, 250))
	for y := 0; y < 250; y++ {
		for x := 0; x < 1000; x++ {
			if x >= 100 && y >= 50 {
				img.SetNRGBA(x, y, color.NRGBA{200, 10, 10, 255})
			}
		}
	}
	v, err := Logo(pngOf(t, img))
	if err != nil {
		t.Fatal(err)
	}
	if v.W != 256 || v.H != 64 {
		t.Fatalf("got %dx%d, want 256x64", v.W, v.H)
	}
	if ct := http.DetectContentType(v.Data); ct != "image/png" {
		t.Fatalf("content type %s", ct)
	}
	out, err := png.Decode(bytes.NewReader(v.Data))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, a := out.At(0, 0).RGBA(); a != 0 {
		t.Errorf("pixel (0,0) alpha %d, want 0", a)
	}
	if _, _, _, a := out.At(200, 50).RGBA(); a == 0 {
		t.Error("opaque area became transparent")
	}
}

func TestLogo_SmallImage_NotUpscaled(t *testing.T) {
	v, err := Logo(pngOf(t, solid(100, 40)))
	if err != nil {
		t.Fatal(err)
	}
	if v.W != 100 || v.H != 40 {
		t.Errorf("got %dx%d, want 100x40", v.W, v.H)
	}
}

func TestDecode_ExeRenamed_Unsupported(t *testing.T) {
	_, _, err := Gallery(append([]byte("MZ\x90\x00"), bytes.Repeat([]byte{0}, 200)...))
	if !errors.Is(err, ErrUnsupported) {
		t.Errorf("err = %v, want ErrUnsupported", err)
	}
}

// pngHeader is a PNG whose IHDR claims w×h but carries no pixel data.
func pngHeader(w, h uint32) []byte {
	ihdr := make([]byte, 13)
	binary.BigEndian.PutUint32(ihdr[0:], w)
	binary.BigEndian.PutUint32(ihdr[4:], h)
	ihdr[8], ihdr[9] = 8, 6 // 8-bit RGBA
	chunk := append([]byte("IHDR"), ihdr...)
	out := []byte("\x89PNG\r\n\x1a\n")
	out = binary.BigEndian.AppendUint32(out, 13)
	out = append(out, chunk...)
	out = binary.BigEndian.AppendUint32(out, crc32.ChecksumIEEE(chunk))
	return append(out, bytes.Repeat([]byte{0}, 300)...)
}

func TestDecode_HeaderClaims50000px_TooLargeWithoutDecoding(t *testing.T) {
	_, err := Logo(pngHeader(50000, 50000))
	if !errors.Is(err, ErrTooLarge) {
		t.Errorf("err = %v, want ErrTooLarge", err)
	}
}

func TestDecode_Over5MB_TooLarge(t *testing.T) {
	data := append(pngOf(t, solid(10, 10)), make([]byte, MaxBytes)...)
	if _, _, err := Gallery(data); !errors.Is(err, ErrTooLarge) {
		t.Errorf("err = %v, want ErrTooLarge", err)
	}
}

func TestDecode_Empty_Unsupported(t *testing.T) {
	if _, err := Logo(nil); !errors.Is(err, ErrUnsupported) {
		t.Errorf("err = %v, want ErrUnsupported", err)
	}
}

func TestDecode_TruncatedPNG_Unsupported(t *testing.T) {
	data := pngOf(t, solid(200, 200))
	if _, _, err := Gallery(data[:len(data)/2]); !errors.Is(err, ErrUnsupported) {
		t.Errorf("err = %v, want ErrUnsupported", err)
	}
}
