package entity

import "testing"

func TestPreview_StateTable(t *testing.T) {
	allowed := [][2]string{
		{PreviewScanning, PreviewSelecting}, {PreviewScanning, PreviewScanning}, {PreviewSelecting, PreviewQueued},
		{PreviewQueued, PreviewRendering}, {PreviewRendering, PreviewRendering}, {PreviewRendering, PreviewModerating},
		{PreviewRendering, PreviewReady}, {PreviewModerating, PreviewReady}, {PreviewModerating, PreviewFailed},
		{PreviewReady, PreviewFailed}, {PreviewReady, PreviewDisabled}, {PreviewSelecting, PreviewFailed},
		{PreviewQueued, PreviewDisabled},
	}
	for _, m := range allowed {
		if !PreviewMoveAllowed(m[0], m[1]) {
			t.Errorf("%s -> %s refused", m[0], m[1])
		}
	}
	refused := [][2]string{
		{PreviewFailed, PreviewReady}, {PreviewFailed, PreviewQueued}, {PreviewDisabled, PreviewReady},
		{PreviewDisabled, PreviewFailed}, {PreviewReady, PreviewQueued}, {PreviewSelecting, PreviewRendering},
		{PreviewScanning, PreviewQueued}, {PreviewModerating, PreviewRendering}, {PreviewReady, PreviewModerating},
		{"", PreviewReady}, {PreviewReady, "NOPE"},
	}
	for _, m := range refused {
		if PreviewMoveAllowed(m[0], m[1]) {
			t.Errorf("%s -> %s allowed", m[0], m[1])
		}
	}
}
