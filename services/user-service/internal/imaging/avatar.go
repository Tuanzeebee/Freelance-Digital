// Package imaging validates and normalizes user-uploaded images (02 spec
// §6.3): the real type is sniffed from magic bytes (never the Content-Type
// header), the pixels are re-encoded from scratch — which drops EXIF and any
// other embedded metadata by construction (no GPS leaks) — and the avatar is
// center-cropped square and scaled to three fixed sizes.
package imaging

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"net/http"

	_ "image/gif"  // decoder registration only; gif is rejected by the sniff allowlist
	_ "image/png"  // decoder registration
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // decoder registration (input only; output is jpeg)
)

var (
	// ErrUnsupportedImage: magic bytes are not JPEG/PNG/WebP (spec test 17:
	// an .exe renamed to .png must land here).
	ErrUnsupportedImage = errors.New("unsupported or corrupt image")
	// ErrImageTooLarge: byte size or pixel dimensions exceed the caps.
	ErrImageTooLarge = errors.New("image too large")
)

// Limits (spec §6.3: max 5MB upload; dimension cap guards decompression bombs).
const (
	MaxUploadBytes = 5 << 20
	maxDimension   = 8000
	jpegQuality    = 85
)

// AvatarSizes maps variant name → square edge in pixels.
var AvatarSizes = map[string]int{"thumb": 64, "md": 256, "lg": 512}

// ProcessAvatar validates data by magic bytes and returns the resized
// variants as fresh JPEG encodings (variant name → bytes).
func ProcessAvatar(data []byte) (map[string][]byte, error) {
	if len(data) == 0 {
		return nil, ErrUnsupportedImage
	}
	if len(data) > MaxUploadBytes {
		return nil, ErrImageTooLarge
	}

	// §6.3: trust the bytes, not the upload's Content-Type header.
	switch http.DetectContentType(data) {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return nil, ErrUnsupportedImage
	}

	// Reject decompression bombs before decoding pixels.
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupportedImage
	}
	if cfg.Width > maxDimension || cfg.Height > maxDimension || cfg.Width == 0 || cfg.Height == 0 {
		return nil, ErrImageTooLarge
	}

	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupportedImage
	}
	square := centerSquare(src.Bounds())

	out := make(map[string][]byte, len(AvatarSizes))
	for name, edge := range AvatarSizes {
		dst := image.NewRGBA(image.Rect(0, 0, edge, edge))
		draw.CatmullRom.Scale(dst, dst.Bounds(), src, square, draw.Src, nil)
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: jpegQuality}); err != nil {
			return nil, fmt.Errorf("imaging.ProcessAvatar: encode %s: %w", name, err)
		}
		out[name] = buf.Bytes()
	}
	return out, nil
}

// ProcessDocument validates a KYC document image by magic bytes and returns
// it re-encoded as JPEG (metadata/EXIF stripped by construction). Unlike
// avatars it is NOT resized — OCR needs the resolution — and quality stays
// high (q95).
func ProcessDocument(data []byte) ([]byte, error) {
	if len(data) == 0 {
		return nil, ErrUnsupportedImage
	}
	if len(data) > MaxUploadBytes {
		return nil, ErrImageTooLarge
	}
	switch http.DetectContentType(data) {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return nil, ErrUnsupportedImage
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupportedImage
	}
	if cfg.Width > maxDimension || cfg.Height > maxDimension || cfg.Width == 0 || cfg.Height == 0 {
		return nil, ErrImageTooLarge
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnsupportedImage
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, src, &jpeg.Options{Quality: 95}); err != nil {
		return nil, fmt.Errorf("imaging.ProcessDocument: encode: %w", err)
	}
	return buf.Bytes(), nil
}

// centerSquare returns the largest centered square inside b.
func centerSquare(b image.Rectangle) image.Rectangle {
	w, h := b.Dx(), b.Dy()
	edge := w
	if h < w {
		edge = h
	}
	x0 := b.Min.X + (w-edge)/2
	y0 := b.Min.Y + (h-edge)/2
	return image.Rect(x0, y0, x0+edge, y0+edge)
}
