# Hostile and normal fixtures, hand written (stdlib only). Throwaway probe input.
import os
import sys
import zlib

out = sys.argv[1]
os.makedirs(out, exist_ok=True)


def pdf(objs, extra=b""):
    b = b"%PDF-1.7\n"
    off = []
    for i, o in enumerate(objs, 1):
        off.append(len(b))
        b += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    x = len(b)
    b += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for o in off:
        b += b"%010d 00000 n \n" % o
    return b + b"trailer\n<< /Size %d /Root 1 0 R %s>>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, extra, x)


def stream(data, extra=b""):
    return b"<< /Length %d %s>>\nstream\n" % (len(data), extra) + data + b"\nendstream"


def simple(content, box=b"0 0 595 842", extra=b"", res=b"<< >>", more=()):
    return pdf([
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [" + box + b"] /Contents 4 0 R /Resources " + res + b" >>",
        stream(content, extra),
        *more,
    ])


def w(n, d):
    with open(os.path.join(out, n), "wb") as f:
        f.write(d)


FLATE = b"/Filter /FlateDecode "
ok = simple(b"BT /F1 24 Tf 72 700 Td (Prova) Tj ET",
            res=b"<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>")
w("ok_text.pdf", ok)
w("huge_box.pdf", simple(b"0 0 m 100 100 l S", box=b"0 0 2000000 2000000"))


def deflate_repeat(unit, n, chunk=200_000):
    c = zlib.compressobj(9)
    parts = []
    block = unit * chunk
    for _ in range(n // chunk):
        parts.append(c.compress(block))
    parts.append(c.flush())
    return b"".join(parts)


w("flate_bomb.pdf", simple(deflate_repeat(b"0 0 m 1 1 l S\n", 40_000_000), extra=FLATE))
w("many_ops.pdf", simple(deflate_repeat(b"0 0 595 842 re f\n", 3_000_000), extra=FLATE))
w("image_bomb.pdf", simple(
    b"q 595 0 0 842 0 0 cm /I Do Q",
    res=b"<< /XObject << /I 5 0 R >> >>",
    more=[stream(deflate_repeat(b"\xff" * 60, 20_000_000),
                 b"/Type /XObject /Subtype /Image /Width 20000 /Height 20000 /ColorSpace /DeviceRGB /BitsPerComponent 8 " + FLATE)]))
FORM = b"/Type /XObject /Subtype /Form /BBox [0 0 595 842] "
w("recursive.pdf", simple(b"/X Do", res=b"<< /XObject << /X 5 0 R >> >>",
                          more=[stream(b"/X Do /X Do", FORM + b"/Resources << /XObject << /X 5 0 R >> >> ")]))
more = []
N = 12
for i in range(N):
    if i < N - 1:
        more.append(stream(b"/X Do " * 10, FORM + b"/Resources << /XObject << /X %d 0 R >> >> " % (5 + i + 1)))
    else:
        more.append(stream(b"0 0 595 842 re f ", FORM + b"/Resources << >> "))
w("billion_laughs.pdf", simple(b"/X Do", res=b"<< /XObject << /X 5 0 R >> >>", more=more))
w("corrupt.pdf", b"%PDF-1.7\n" + os.urandom(200_000))
w("truncated.pdf", ok[:200])
w("not_pdf.pdf", b"MZ" + os.urandom(1000))
w("encrypted.pdf", pdf(
    [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [] /Count 0 >>"],
    b"/Encrypt << /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <" + b"41" * 32 + b"> /U <" + b"42" * 32 + b"> >> /ID [<00><00>] "))
kids = b" ".join(b"%d 0 R" % (3 + i) for i in range(20000))
w("many_pages.pdf", pdf(
    [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [" + kids + b"] /Count 20000 >>"]
    + [b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"] * 20000))
w("js_action.pdf", pdf([
    b"<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (while(true){}) >> >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"]))
for f in sorted(os.listdir(out)):
    print(f, os.path.getsize(os.path.join(out, f)))
