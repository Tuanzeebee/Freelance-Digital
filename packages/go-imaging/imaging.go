// Package imaging validates user-uploaded images and re-encodes them from
// scratch (ADR-035 D2, D3). The real type is sniffed from magic bytes (never
// the Content-Type header), the header is read before any pixel is decoded
// (decompression bombs), and the output is a fresh encoding: EXIF/GPS and any
// polyglot payload are dropped by construction.
package imaging

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // decoder registration (input only)
)

var (
	// ErrUnsupported: empty, not JPEG/PNG/WebP by magic bytes, or corrupt.
	ErrUnsupported = errors.New("unsupported or corrupt image")
	// ErrTooLarge: byte size or pixel dimensions exceed the caps.
	ErrTooLarge = errors.New("image too large")
)

const (
	MaxBytes = 5 << 20
	// MaxEdge keeps a decode under ~67MB of RGBA (4096² × 4).
	MaxEdge = 4096

	thumbWidth  = 480
	largeEdge   = 1600
	logoEdge    = 256
	jpegQuality = 85
)

// Variant is one re-encoded output.
type Variant struct {
	Data []byte
	W, H int
}

// Gallery returns the asset preview variants as JPEG: thumb is 480 wide and
// large fits a 1600 box. Smaller images are never upscaled.
func Gallery(data []byte) (thumb, large Variant, err error) {
	src, err := decode(data)
	if err != nil {
		return Variant{}, Variant{}, err
	}
	b := src.Bounds()
	tw, th := thumbSize(b.Dx(), b.Dy())
	if thumb, err = encodeJPEG(src, tw, th); err != nil {
		return Variant{}, Variant{}, fmt.Errorf("imaging.Gallery: thumb: %w", err)
	}
	lw, lh := fit(b.Dx(), b.Dy(), largeEdge)
	if large, err = encodeJPEG(src, lw, lh); err != nil {
		return Variant{}, Variant{}, fmt.Errorf("imaging.Gallery: large: %w", err)
	}
	return thumb, large, nil
}

// Logo returns a PNG that fits a 256 box, keeps transparency and is never
// cropped or upscaled.
func Logo(data []byte) (Variant, error) {
	src, err := decode(data)
	if err != nil {
		return Variant{}, err
	}
	w, h := fit(src.Bounds().Dx(), src.Bounds().Dy(), logoEdge)
	dst := image.NewNRGBA(image.Rect(0, 0, w, h))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Src, nil)
	var buf bytes.Buffer
	if err := png.Encode(&buf, dst); err != nil {
		return Variant{}, fmt.Errorf("imaging.Logo: encode: %w", err)
	}
	return Variant{Data: buf.Bytes(), W: w, H: h}, nil
}

func decode(data []byte) (image.Image, error) {
	if len(data) == 0 {
		return nil, ErrUnsupported
	}
	if len(data) > MaxBytes {
		return nil, ErrTooLarge
	}
	switch http.DetectContentType(data) {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return nil, ErrUnsupported
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupported
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > MaxEdge || cfg.Height > MaxEdge {
		return nil, ErrTooLarge
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupported
	}
	return src, nil
}

func encodeJPEG(src image.Image, w, h int) (Variant, error) {
	return encodeRGBA(scaled(src, w, h))
}

// scaled draws src into a fresh opaque w×h canvas.
func scaled(src image.Image, w, h int) *image.RGBA {
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	// JPEG has no alpha: transparent areas become white, not black.
	draw.Draw(dst, dst.Bounds(), image.White, image.Point{}, draw.Src)
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	return dst
}

func encodeRGBA(dst *image.RGBA) (Variant, error) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: jpegQuality}); err != nil {
		return Variant{}, err
	}
	return Variant{Data: buf.Bytes(), W: dst.Bounds().Dx(), H: dst.Bounds().Dy()}, nil
}

// fit scales w×h down so the longer edge is at most edge.
func fit(w, h, edge int) (int, int) {
	switch {
	case w <= edge && h <= edge:
		return w, h
	case w >= h:
		return edge, max(1, round(h*edge, w))
	default:
		return max(1, round(w*edge, h)), edge
	}
}

// round returns a/b rounded to the nearest integer (a, b > 0).
func round(a, b int) int { return (2*a + b) / (2 * b) }
