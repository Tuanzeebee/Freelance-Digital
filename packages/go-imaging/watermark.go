package imaging

import (
	"fmt"
	"image"
	"image/color"
	"math"
	"strings"

	"golang.org/x/image/font"
	"golang.org/x/image/font/basicfont"
	"golang.org/x/image/math/fixed"
)

// WatermarkPolicy names how previews are marked (PE-1 spec §6 and §8): the label tiled
// diagonally over every variant at 18 % opacity, drawn into the pixels before JPEG encoding.
const WatermarkPolicy = "prova-wm-v1"

// Watermark parameters of WatermarkPolicy. Changing any of them is a new policy name.
const (
	WatermarkOpacity = 0.18
	WatermarkPattern = "diagonal-tiled"
	watermarkAngle   = -math.Pi / 6 // text rises to the right
	watermarkGray    = 0x80         // visible on light and dark images
)

// Watermarked returns the preview variants of data like Gallery (same caps, same sizes), with
// label burned into both.
func Watermarked(data []byte, label string) (thumb, large Variant, err error) {
	src, err := decode(data)
	if err != nil {
		return Variant{}, Variant{}, err
	}
	b := src.Bounds()
	tw, th := thumbSize(b.Dx(), b.Dy())
	if thumb, err = encodeRGBA(stamp(scaled(src, tw, th), label)); err != nil {
		return Variant{}, Variant{}, fmt.Errorf("imaging.Watermarked: thumb: %w", err)
	}
	lw, lh := fit(b.Dx(), b.Dy(), largeEdge)
	if large, err = encodeRGBA(stamp(scaled(src, lw, lh), label)); err != nil {
		return Variant{}, Variant{}, fmt.Errorf("imaging.Watermarked: large: %w", err)
	}
	return thumb, large, nil
}

// WatermarkedThumb returns only the 480-wide watermarked thumbnail (owner-only candidates).
func WatermarkedThumb(data []byte, label string) (Variant, error) {
	src, err := decode(data)
	if err != nil {
		return Variant{}, err
	}
	tw, th := thumbSize(src.Bounds().Dx(), src.Bounds().Dy())
	v, err := encodeRGBA(stamp(scaled(src, tw, th), label))
	if err != nil {
		return Variant{}, fmt.Errorf("imaging.WatermarkedThumb: %w", err)
	}
	return v, nil
}

// stamp tiles label over dst. Each destination pixel is mapped back into an unrotated,
// unscaled grid of label cells and takes the label's glyph coverage there (nearest sample):
// one pass over the pixels, no per-tile drawing, the same bytes on every run.
func stamp(dst *image.RGBA, label string) *image.RGBA {
	mask := labelMask(label)
	tw, th := mask.Rect.Dx(), mask.Rect.Dy()
	if tw == 0 {
		return dst
	}

	b := dst.Bounds()
	// The label spans about 40 % of the width; never smaller than the bitmap font itself.
	scale := math.Max(1, 0.4*float64(b.Dx())/float64(tw))
	cellW, cellH := float64(tw)*1.3, float64(th)*3.5
	cos, sin := math.Cos(watermarkAngle), math.Sin(watermarkAngle)
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			fx, fy := float64(x)/scale, float64(y)/scale
			u := fx*cos + fy*sin // inverse rotation into the label's frame
			v := -fx*sin + fy*cos
			row := math.Floor(v / cellH)
			if int(row)%2 != 0 {
				u += cellW / 2 // brick pattern
			}
			mu := int(u - cellW*math.Floor(u/cellW))
			mv := int(v - cellH*row)
			if mu >= tw || mv >= th {
				continue
			}
			cov := float64(mask.AlphaAt(mu, mv).A) / 255 * WatermarkOpacity
			if cov == 0 {
				continue
			}
			i := dst.PixOffset(x, y)
			for c := 0; c < 3; c++ {
				p := float64(dst.Pix[i+c])
				dst.Pix[i+c] = uint8(math.Round(p + (watermarkGray-p)*cov))
			}
		}
	}
	return dst
}

// thumbSize is Gallery's thumbnail rule: 480 wide, never upscaled.
func thumbSize(w, h int) (int, int) {
	if w > thumbWidth {
		return thumbWidth, max(1, round(h*thumbWidth, w))
	}
	return w, h
}

// labelMask draws label once in the bitmap font: the glyph coverage stamp tiles. basicfont has no
// U+00B7, which it would draw as a solid missing-glyph box: "·" takes a space's advance and a 2×2 dot
// at mid x-height instead.
func labelMask(label string) *image.Alpha {
	face := basicfont.Face7x13
	text := strings.ReplaceAll(label, "·", " ")
	mask := image.NewAlpha(image.Rect(0, 0, font.MeasureString(face, text).Ceil(), face.Height))
	d := font.Drawer{Dst: mask, Src: image.Opaque, Face: face, Dot: fixed.P(0, face.Ascent)}
	for _, r := range label {
		if r == '·' {
			x, y := d.Dot.X.Floor()+2, face.Ascent-5
			for _, p := range [][2]int{{x, y}, {x + 1, y}, {x, y + 1}, {x + 1, y + 1}} {
				mask.SetAlpha(p[0], p[1], color.Alpha{A: 0xff})
			}
			r = ' '
		}
		d.DrawString(string(r))
	}
	return mask
}
