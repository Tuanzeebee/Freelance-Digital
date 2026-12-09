"""Job import text extraction (ADR-059): stdlib only, type from the bytes, bounded unzip."""
from __future__ import annotations

import io
import zipfile

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.jobimport.extract import ExtractError, extract_text
from app.jobimport.router import router

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
DOCX_CT = (
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Override PartName="/word/document.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
)
XLSX_CT = (
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Override PartName="/xl/workbook.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>'
)


def zipped(parts: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, body in parts.items():
            z.writestr(name, body)
    return buf.getvalue()


def docx(body: str) -> bytes:
    return zipped({"[Content_Types].xml": DOCX_CT, "word/document.xml": f'<w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>'})


def para(text: str) -> str:
    return f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>"


def xlsx(rows: str, shared: list[str] | None = None, sheet="Job") -> bytes:
    sst = "".join(f"<si><t>{s}</t></si>" for s in shared or [])
    return zipped({
        "[Content_Types].xml": XLSX_CT,
        "xl/workbook.xml": f'<workbook xmlns="{S}" xmlns:r="{R}"><sheets><sheet name="{sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/sharedStrings.xml": f'<sst xmlns="{S}">{sst}</sst>',
        "xl/worksheets/sheet1.xml": f'<worksheet xmlns="{S}"><sheetData>{rows}</sheetData></worksheet>',
    })


def test_extract_docx_paragraphs_and_table():
    tbl = f"<w:tbl><w:tr><w:tc>{para('A')}</w:tc><w:tc>{para('B')}</w:tc></w:tr></w:tbl>"
    out = extract_text(docx(para("Đoạn 1") + para("Đoạn 2") + tbl))
    assert out.format == "docx"
    assert "Đoạn 1\nĐoạn 2" in out.text and "A | B" in out.text


def test_extract_xlsx_shared_strings_rows():
    rows = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
    out = extract_text(xlsx(rows, ["Title", "Logo"]))
    assert out.format == "xlsx" and out.text.startswith("## Job\nTitle | Logo")


def test_extract_xlsx_inline_and_numbers():
    rows = '<row r="1"><c r="A1" t="inlineStr"><is><t>Ngày công</t></is></c><c r="B1"><v>12</v></c></row>'
    out = extract_text(xlsx(rows))
    assert "Ngày công | 12" in out.text


def test_extract_txt_bom_and_cp1258():
    assert extract_text(b"\xef\xbb\xbf" + "Tiêu đề".encode()).text == "Tiêu đề"  # UTF-8 BOM
    # cp1258 writes "ề" as ê + combining grave (0xCC); the text comes back NFC.
    assert extract_text(bytes.fromhex("5469ea7520f0eacc")).text == "Tiêu đề"  # "Ti ê u   đ ê ̀"


def test_extract_csv_as_txt():
    out = extract_text(b"a,b\n1,2")
    assert out.format == "txt" and out.text == "a,b\n1,2"


def status_of(data: bytes) -> tuple[int, str]:
    with pytest.raises(ExtractError) as e:
        extract_text(data)
    return e.value.status, e.value.code


def test_ole_is_unsupported():
    assert status_of(b"\xd0\xcf\x11\xe0" + b"\0" * 100) == (415, "UNSUPPORTED_FORMAT")


def test_renamed_binary_is_unsupported():
    assert status_of(b"\x89PNG\r\n\x1a\n" + b"\0\1\2" * 50) == (415, "UNSUPPORTED_FORMAT")


def test_zip_without_office_content_type_is_unsupported():
    assert status_of(zipped({"a.txt": "hello"})) == (415, "UNSUPPORTED_FORMAT")


def test_zip_bomb_rejected():
    # 21 MB of zeros compresses to a few KB but declares file_size > 20 MB.
    bomb = zipped({"[Content_Types].xml": DOCX_CT, "word/document.xml": "0" * 21_000_000})
    assert status_of(bomb) == (413, "FILE_TOO_LARGE")
    many = zipped({"[Content_Types].xml": DOCX_CT, **{f"p/{i}.xml": "" for i in range(2001)}})
    assert status_of(many) == (413, "FILE_TOO_LARGE")


def test_doctype_rejected():
    evil = zipped({
        "[Content_Types].xml": DOCX_CT,
        "word/document.xml": f'<!DOCTYPE d [<!ENTITY a "aaaa">]><w:document xmlns:w="{W}"><w:body>{para("&a;")}</w:body></w:document>',
    })
    assert status_of(evil) == (415, "UNSUPPORTED_FORMAT")


def test_doctype_in_utf16_part_rejected():
    # expat reads UTF-16 from the BOM, so "<!DOCTYPE" never appears as ASCII bytes: the guard
    # must look at the parsed document, not at the raw bytes.
    xml = f'<?xml version="1.0" encoding="UTF-16"?><!DOCTYPE d [<!ENTITY a "aaaa">]><w:document xmlns:w="{W}"><w:body>{para("&a;")}</w:body></w:document>'
    evil = zipped({"[Content_Types].xml": DOCX_CT, "word/document.xml": xml.encode("utf-16")})
    assert b"<!DOCTYPE" not in xml.encode("utf-16")
    assert status_of(evil) == (415, "UNSUPPORTED_FORMAT")


def test_utf16_part_without_doctype_still_reads():
    xml = f'<?xml version="1.0" encoding="UTF-16"?><w:document xmlns:w="{W}"><w:body>{para("Thiết kế logo")}</w:body></w:document>'
    ok = zipped({"[Content_Types].xml": DOCX_CT, "word/document.xml": xml.encode("utf-16")})
    assert "Thiết kế logo" in extract_text(ok).text


def test_file_over_4mb_rejected():
    assert status_of(b"a" * 4_000_001) == (413, "FILE_TOO_LARGE")


def test_truncated_at_8000():
    out = extract_text(("ă" * 9000).encode())
    assert out.chars == 8000 and len(out.text) == 8000 and out.truncated is True


def test_empty_document_422():
    assert status_of(docx("<w:p/>")) == (422, "EMPTY_DOCUMENT")
    assert status_of(b"  \n\n ") == (422, "EMPTY_DOCUMENT")


def test_route_returns_envelope():
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/ai/job-import")
    client = TestClient(app)
    r = client.post("/api/v1/ai/job-import/extract", files={"file": ("brief.docx", docx(para("Thiết kế logo")), "text/plain")})
    body = r.json()
    assert r.status_code == 200 and body["success"] is True and body["error"] is None
    assert body["data"] == {"text": "Thiết kế logo", "chars": 13, "truncated": False, "format": "docx"}
    assert body["meta"]["request_id"]
    r = client.post("/api/v1/ai/job-import/extract", files={"file": ("x.xls", b"\xd0\xcf\x11\xe0" + b"\0" * 64, "application/vnd.ms-excel")})
    assert r.status_code == 415 and r.json()["error"]["code"] == "UNSUPPORTED_FORMAT" and r.json()["success"] is False
    r = client.post("/api/v1/ai/job-import/extract")
    assert r.status_code == 400 and r.json()["error"]["code"] == "VALIDATION_ERROR"
