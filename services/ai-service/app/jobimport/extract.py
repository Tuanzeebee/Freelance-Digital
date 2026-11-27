"""Text of a job document for AI import (ADR-059). Stdlib only, nothing stored, nothing logged.

The type comes from the bytes, never from the name or Content-Type: a zip whose
[Content_Types].xml declares a Word or Excel main part, OLE (.doc/.xls, unsupported), or text
(UTF-8, else Windows-1258). Unzipping is bounded by entry count and by bytes actually read;
an XML part with a DTD is refused (OOXML never has one), which closes entity expansion.
"""
from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass
from typing import Literal
from xml.etree import ElementTree as ET
from xml.parsers import expat

MAX_FILE_BYTES = 4_000_000  # under the gateway's 4 MiB body limit with multipart overhead
MAX_ENTRIES = 2_000
MAX_UNZIPPED_BYTES = 20_000_000
MAX_CHARS = 8_000  # billing.ai_actions.max_input_chars of job_import

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
PKG_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"


class ExtractError(Exception):
    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status, self.code = status, code


def _unsupported() -> ExtractError:
    return ExtractError(415, "UNSUPPORTED_FORMAT")


def _too_large() -> ExtractError:
    return ExtractError(413, "FILE_TOO_LARGE")


@dataclass(frozen=True)
class Extracted:
    text: str
    chars: int
    truncated: bool
    format: Literal["docx", "xlsx", "txt"]


class _Zip:
    """Reads parts of an OOXML package within the byte budget."""

    def __init__(self, data: bytes):
        try:
            self.z = zipfile.ZipFile(io.BytesIO(data))
            infos = self.z.infolist()
        except (zipfile.BadZipFile, ValueError):
            raise _unsupported() from None
        if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNZIPPED_BYTES:
            raise _too_large()
        self.names = {i.filename for i in infos}
        self.budget = MAX_UNZIPPED_BYTES

    def read(self, name: str) -> bytes | None:
        if name not in self.names:
            return None
        try:
            with self.z.open(name) as f:
                data = f.read(self.budget + 1)  # declared sizes can lie: count what comes out
        except (zipfile.BadZipFile, OSError, RuntimeError, NotImplementedError):
            raise _unsupported() from None
        self.budget -= len(data)
        if self.budget < 0:
            raise _too_large()
        return data

    def xml(self, name: str) -> ET.Element | None:
        data = self.read(name)
        if data is None:
            return None
        if b"<!DOCTYPE" in data or b"<!ENTITY" in data or _has_dtd(data):
            raise _unsupported()
        try:
            return ET.fromstring(data)
        except ET.ParseError:
            raise _unsupported() from None


class _DTD(Exception):
    pass


def _deny(*_):
    raise _DTD


def _has_dtd(data: bytes) -> bool:
    """Whether the XML declares a DTD or an entity, in any encoding. The byte check above misses
    UTF-16 parts (expat decodes them from the BOM), so expat itself is asked, and stops at the
    declaration before anything is expanded. Malformed XML is left to ET.fromstring."""
    p = expat.ParserCreate()
    p.StartDoctypeDeclHandler = _deny
    p.EntityDeclHandler = _deny
    try:
        p.Parse(data, True)
    except _DTD:
        return True
    except expat.ExpatError:
        return False
    return False


def _texts(el: ET.Element, tag: str) -> str:
    return "".join(t.text or "" for t in el.iter(tag))


def _docx(z: _Zip) -> str:
    root = z.xml("word/document.xml")
    body = root.find(f"{W}body") if root is not None else None
    if body is None:
        raise _unsupported()
    lines = []
    for el in body:
        if el.tag == f"{W}p":
            lines.append(_texts(el, f"{W}t"))
        elif el.tag == f"{W}tbl":
            for tr in el.iter(f"{W}tr"):
                cells = [" ".join(_texts(p, f"{W}t") for p in tc.iter(f"{W}p")).strip() for tc in tr.iter(f"{W}tc")]
                lines.append(" | ".join(cells))
    return "\n".join(lines)


def _xlsx(z: _Zip) -> str:
    wb = z.xml("xl/workbook.xml")
    if wb is None:
        raise _unsupported()
    sst = z.xml("xl/sharedStrings.xml")
    shared = [_texts(si, f"{S}t") for si in sst.iter(f"{S}si")] if sst is not None else []
    rels = z.xml("xl/_rels/workbook.xml.rels")
    targets = {r.get("Id"): r.get("Target", "") for r in rels.iter(f"{PKG_REL}Relationship")} if rels is not None else {}
    out = []
    for i, sheet in enumerate(wb.iter(f"{S}sheet"), start=1):
        target = targets.get(sheet.get(REL), f"worksheets/sheet{i}.xml")
        path = target.lstrip("/") if target.startswith("/") else "xl/" + target
        ws = z.xml(path)
        if ws is None:
            continue
        out.append(f"## {sheet.get('name', '')}")
        for row in ws.iter(f"{S}row"):
            cells = []
            for c in row.iter(f"{S}c"):
                kind, v = c.get("t"), c.find(f"{S}v")
                if kind == "s" and v is not None and (v.text or "").isdigit() and int(v.text) < len(shared):
                    cells.append(shared[int(v.text)])
                elif kind == "inlineStr":
                    cells.append(_texts(c, f"{S}t"))
                else:
                    cells.append(v.text or "" if v is not None else "")
            if any(x.strip() for x in cells):
                out.append(" | ".join(x.strip() for x in cells))
    return "\n".join(out)


def _office(data: bytes) -> tuple[str, Literal["docx", "xlsx"]]:
    z = _Zip(data)
    ct = z.read("[Content_Types].xml") or b""
    if b"wordprocessingml.document.main" in ct:
        return _docx(z), "docx"
    if b"spreadsheetml.sheet.main" in ct:
        return _xlsx(z), "xlsx"
    raise _unsupported()


def _plain(data: bytes) -> str:
    if b"\0" in data:
        raise _unsupported()
    for enc in ("utf-8-sig", "cp1258"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise _unsupported()


def _tidy(text: str) -> str:
    text = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n")
    text = "\n".join(line.rstrip() for line in text.split("\n"))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def extract_text(data: bytes) -> Extracted:
    if len(data) > MAX_FILE_BYTES:
        raise _too_large()
    if data[:4] == b"\xd0\xcf\x11\xe0":  # OLE: .xls/.doc, owner chose not to add xlrd (D2)
        raise _unsupported()
    if data[:4] == b"PK\x03\x04":
        raw, fmt = _office(data)
    else:
        raw, fmt = _plain(data), "txt"
    text = _tidy(raw)
    if not text:
        raise ExtractError(422, "EMPTY_DOCUMENT")
    truncated = len(text) > MAX_CHARS
    text = text[:MAX_CHARS]
    return Extracted(text=text, chars=len(text), truncated=truncated, format=fmt)
