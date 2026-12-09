package imaging

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"net/http"
	"testing"
)

const testLabel = "PROVA PREVIEW · 1a2b3c4d"

func white(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = 0xff
	}
	return img
}

func decodeJPEG(t *testing.T, b []byte) image.Image {
	t.Helper()
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	return img
}

func lum(c color.Color) int {
	r, g, b, _ := c.RGBA()
	return int((r + g + b) / 3 >> 8)
}

func TestWatermarked_PixelsDiffer_InEveryQuadrant(t *testing.T) {
	src := pngOf(t, white(1200, 900))
	_, plain, err := Gallery(src)
	if err != nil {
		t.Fatal(err)
	}
	thumb, large, err := Watermarked(src, testLabel)
	if err != nil {
		t.Fatal(err)
	}
	for name, pair := range map[string][2][]byte{"large": {plain.Data, large.Data}, "thumb": {mustThumb(t, src), thumb.Data}} {
		a, b := decodeJPEG(t, pair[0]), decodeJPEG(t, pair[1])
		r := a.Bounds()
		hw, hh := r.Dx()/2, r.Dy()/2
		for q, rect := range []image.Rectangle{image.Rect(0, 0, hw, hh), image.Rect(hw, 0, r.Dx(), hh), image.Rect(0, hh, hw, r.Dy()), image.Rect(hw, hh, r.Dx(), r.Dy())} {
			changed, total := 0, 0
			for y := rect.Min.Y; y < rect.Max.Y; y++ {
				for x := rect.Min.X; x < rect.Max.X; x++ {
					total++
					if d := lum(a.At(x, y)) - lum(b.At(x, y)); d > 8 || d < -8 {
						changed++
					}
				}
			}
			if changed*100 < total { // at least 1 % of every quadrant carries the mark
				t.Errorf("%s quadrant %d: %d of %d pixels changed", name, q, changed, total)
			}
		}
	}
}

func mustThumb(t *testing.T, src []byte) []byte {
	t.Helper()
	thumb, _, err := Gallery(src)
	if err != nil {
		t.Fatal(err)
	}
	return thumb.Data
}

func TestWatermarked_SameCapsAsGallery(t *testing.T) {
	for _, src := range [][]byte{pngOf(t, white(3000, 1000)), pngOf(t, white(300, 200))} {
		gt, gl, _ := Gallery(src)
		wt, wl, err := Watermarked(src, testLabel)
		if err != nil {
			t.Fatal(err)
		}
		if gt.W != wt.W || gt.H != wt.H || gl.W != wl.W || gl.H != wl.H {
			t.Fatalf("sizes differ: gallery %dx%d/%dx%d, watermarked %dx%d/%dx%d", gt.W, gt.H, gl.W, gl.H, wt.W, wt.H, wl.W, wl.H)
		}
	}
	if _, _, err := Watermarked(pngHeader(50000, 50000), testLabel); !errors.Is(err, ErrTooLarge) {
		t.Errorf("bomb header: %v", err)
	}
	if _, _, err := Watermarked([]byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), testLabel); !errors.Is(err, ErrUnsupported) {
		t.Errorf("svg: %v", err)
	}
	if _, err := WatermarkedThumb(make([]byte, MaxBytes+1), testLabel); !errors.Is(err, ErrTooLarge) {
		t.Errorf("over 5 MB: %v", err)
	}
}

func TestWatermarked_DeterministicBytes(t *testing.T) {
	src := pngOf(t, white(700, 500))
	t1, l1, err := Watermarked(src, testLabel)
	if err != nil {
		t.Fatal(err)
	}
	t2, l2, _ := Watermarked(src, testLabel)
	if !bytes.Equal(t1.Data, t2.Data) || !bytes.Equal(l1.Data, l2.Data) {
		t.Fatal("same input, different bytes")
	}
	_, other, _ := Watermarked(src, "PROVA PREVIEW · ffffffff")
	if bytes.Equal(other.Data, l1.Data) {
		t.Fatal("the label does not reach the pixels")
	}
}

func TestWatermarkedThumb_480(t *testing.T) {
	v, err := WatermarkedThumb(pngOf(t, white(1000, 500)), testLabel)
	if err != nil {
		t.Fatal(err)
	}
	if w, h := size(t, v.Data); w != 480 || h != 240 || v.W != 480 || v.H != 240 {
		t.Fatalf("%dx%d", w, h)
	}
	if http.DetectContentType(v.Data) != "image/jpeg" {
		t.Fatal("not a JPEG")
	}
}

// basicfont has no U+00B7: drawn as is, the spec's "PROVA PREVIEW · <asset8>" separator came out as a
// solid missing-glyph box on every page (C6 browser check). It must be a small dot at mid x-height.
func TestLabelMask_MiddleDot_IsADotNotABox(t *testing.T) {
	m := labelMask("·")
	lit, minY, maxY := 0, 99, -1
	for y := m.Rect.Min.Y; y < m.Rect.Max.Y; y++ {
		for x := m.Rect.Min.X; x < m.Rect.Max.X; x++ {
			if m.AlphaAt(x, y).A > 0 {
				lit++
				minY, maxY = min(minY, y), max(maxY, y)
			}
		}
	}
	if lit < 1 || lit > 6 || minY < 4 || maxY > 10 {
		t.Fatalf("middle dot: %d lit pixels in rows %d..%d", lit, minY, maxY)
	}
	if w := m.Rect.Dx(); w != labelMask(" ").Rect.Dx() {
		t.Fatalf("dot advance %d, space %d", w, labelMask(" ").Rect.Dx())
	}
}
