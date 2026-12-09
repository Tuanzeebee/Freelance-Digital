package main

// Go port of docs/planning/verified-marketplace/pdf-probe/mkpdf.py: the 13 probe fixtures, built
// in memory so no binary file lives in git.

import (
	"bytes"
	"compress/zlib"
	"crypto/rand"
	"fmt"
	"strings"
)

func rawPDF(objs [][]byte, extra string) []byte {
	var b bytes.Buffer
	b.WriteString("%PDF-1.7\n")
	off := make([]int, len(objs))
	for i, o := range objs {
		off[i] = b.Len()
		fmt.Fprintf(&b, "%d 0 obj\n", i+1)
		b.Write(o)
		b.WriteString("\nendobj\n")
	}
	x := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", len(objs)+1)
	for _, o := range off {
		fmt.Fprintf(&b, "%010d 00000 n \n", o)
	}
	fmt.Fprintf(&b, "trailer\n<< /Size %d /Root 1 0 R %s>>\nstartxref\n%d\n%%%%EOF", len(objs)+1, extra, x)
	return b.Bytes()
}

func stream(data []byte, extra string) []byte {
	return append(append([]byte(fmt.Sprintf("<< /Length %d %s>>\nstream\n", len(data), extra)), data...), []byte("\nendstream")...)
}

func simplePDF(content []byte, box, extra, res string, more ...[]byte) []byte {
	objs := [][]byte{
		[]byte("<< /Type /Catalog /Pages 2 0 R >>"),
		[]byte("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
		[]byte("<< /Type /Page /Parent 2 0 R /MediaBox [" + box + "] /Contents 4 0 R /Resources " + res + " >>"),
		stream(content, extra),
	}
	return rawPDF(append(objs, more...), "")
}

func deflateRepeat(unit []byte, n int) []byte {
	var b bytes.Buffer
	w, _ := zlib.NewWriterLevel(&b, zlib.BestCompression)
	block := bytes.Repeat(unit, 200_000)
	for i := 0; i < n/200_000; i++ {
		_, _ = w.Write(block)
	}
	_ = w.Close()
	return b.Bytes()
}

func random(n int) []byte {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return b
}

const (
	a4    = "0 0 595 842"
	flate = "/Filter /FlateDecode "
	form  = "/Type /XObject /Subtype /Form /BBox [0 0 595 842] "
)

var okText = simplePDF([]byte("BT /F1 24 Tf 72 700 Td (Prova) Tj ET"), a4, "",
	"<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>")

var fixtureCache map[string][]byte

// fixtures returns the probe's 13 files by name (spec §9.4), built once per test binary.
func fixtures() map[string][]byte {
	if fixtureCache != nil {
		return fixtureCache
	}
	f := map[string][]byte{
		"ok_text":    okText,
		"huge_box":   simplePDF([]byte("0 0 m 100 100 l S"), "0 0 2000000 2000000", "", "<< >>"),
		"flate_bomb": simplePDF(deflateRepeat([]byte("0 0 m 1 1 l S\n"), 40_000_000), a4, flate, "<< >>"),
		"many_ops":   simplePDF(deflateRepeat([]byte("0 0 595 842 re f\n"), 3_000_000), a4, flate, "<< >>"),
		"image_bomb": simplePDF([]byte("q 595 0 0 842 0 0 cm /I Do Q"), a4, "", "<< /XObject << /I 5 0 R >> >>",
			stream(deflateRepeat(bytes.Repeat([]byte{0xff}, 60), 20_000_000),
				"/Type /XObject /Subtype /Image /Width 20000 /Height 20000 /ColorSpace /DeviceRGB /BitsPerComponent 8 "+flate)),
		"recursive": simplePDF([]byte("/X Do"), a4, "", "<< /XObject << /X 5 0 R >> >>",
			stream([]byte("/X Do /X Do"), form+"/Resources << /XObject << /X 5 0 R >> >> ")),
		"corrupt":   append([]byte("%PDF-1.7\n"), random(200_000)...),
		"truncated": okText[:200],
		"not_pdf":   append([]byte("MZ"), random(1000)...),
		"encrypted": rawPDF([][]byte{[]byte("<< /Type /Catalog /Pages 2 0 R >>"), []byte("<< /Type /Pages /Kids [] /Count 0 >>")},
			"/Encrypt << /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <"+strings.Repeat("41", 32)+"> /U <"+strings.Repeat("42", 32)+"> >> /ID [<00><00>] "),
		"js_action": rawPDF([][]byte{
			[]byte("<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (while(true){}) >> >>"),
			[]byte("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
			[]byte("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>")}, ""),
	}
	var laughs [][]byte
	for i := 0; i < 12; i++ {
		if i < 11 {
			laughs = append(laughs, stream(bytes.Repeat([]byte("/X Do "), 10), form+fmt.Sprintf("/Resources << /XObject << /X %d 0 R >> >> ", 5+i+1)))
		} else {
			laughs = append(laughs, stream([]byte("0 0 595 842 re f "), form+"/Resources << >> "))
		}
	}
	f["billion_laughs"] = simplePDF([]byte("/X Do"), a4, "", "<< /XObject << /X 5 0 R >> >>", laughs...)
	kids := make([]string, 20000)
	objs := [][]byte{[]byte("<< /Type /Catalog /Pages 2 0 R >>"), nil}
	for i := range kids {
		kids[i] = fmt.Sprintf("%d 0 R", 3+i)
		objs = append(objs, []byte("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"))
	}
	objs[1] = []byte("<< /Type /Pages /Kids [" + strings.Join(kids, " ") + "] /Count 20000 >>")
	f["many_pages"] = rawPDF(objs, "")
	fixtureCache = f
	return f
}

// deck is a 13-page landscape text document, like a short slide deck.
func deck() []byte {
	objs := [][]byte{[]byte("<< /Type /Catalog /Pages 2 0 R >>"), nil,
		[]byte("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")}
	var kids []string
	for i := 0; i < 13; i++ {
		page, content := len(objs)+1, len(objs)+2
		kids = append(kids, fmt.Sprintf("%d 0 R", page))
		objs = append(objs,
			[]byte(fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents %d 0 R /Resources << /Font << /F1 3 0 R >> >> >>", content)),
			stream([]byte(fmt.Sprintf("0.2 0.3 0.6 rg 0 495 842 100 re f BT /F1 40 Tf 1 1 1 rg 60 530 Td (Slide %d) Tj ET BT /F1 18 Tf 0 0 0 rg 60 400 Td (Prova preview test deck) Tj ET", i+1)), ""))
	}
	objs[1] = []byte("<< /Type /Pages /Kids [" + strings.Join(kids, " ") + "] /Count 13 >>")
	return rawPDF(objs, "")
}
