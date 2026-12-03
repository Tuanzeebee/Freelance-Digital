# ADR-065: Office document previews and interactive static-site previews (PE-2)

- **Status:** Proposed (04/12/2026, branch `feature/verified-pe2`; Accepted only at STOP D)
- **Context:** plan and spec `docs/superpowers/plans/2026-12-03-verified-pe2.md` (owner decisions Q1–Q8 of 03/12 and D-23 of 04/12). Extends ADR-064 (PE-1: receipts, watermarked image/workflow/PDF previews).

## Context

PE-1 previews cover images, n8n workflows and PDFs. Sellers of slide decks, documents and spreadsheets, and of static web templates, still had only the file tree and the README to show.

## Decision (Part A: Office documents)

| # | Decision |
|---|---|
| A1 | New strategy `office` for one PPTX, DOCX, XLSX, ODP, ODT, PPT or DOC member of the sealed bundle (≤ 20 MiB). asset-worker confirms the type from bytes (OOXML zip parts, ODF `mimetype`, OLE2 magic) and refuses encrypted files (`OFFICE_ENCRYPTED`) before any conversion. |
| A2 | `office-renderer` is its own image (Debian trixie + LibreOffice nogui, no Java, bundled Liberation/Carlito/Caladea/DejaVu fonts) and container: no environment but its own, read-only root, tmpfs `/work` and `/tmp`, `cap_drop: ALL`, no-new-privileges, 64 pids, 1 GiB, 0.5 CPU, only on the internal `render` network. One document at a time; each in a fresh temp dir with a fresh LibreOffice profile (macros disabled, links never updated), a process group with an empty environment, killed at 60 s, then removed. |
| A3 | Only pages 1–25 are exported to PDF: the PE-1 page rule `min(5, max(1, floor(pages/5)))` saturates at 25, so the preview is the same and the PDF stays small. The PDF then follows the PE-1 PDF path unchanged (pdf-renderer, watermark, NSFW, publish by hash, 15-minute keys). |
| A4 | `P1_RENDER` names the office file as the source and both renderers (LibreOffice version, pdf-renderer build) plus the sha256 of the intermediate PDF. |
| A5 | `PREVIEW_OFFICE_ENABLED=false` (default) hides published office previews at once, offers no office strategy and fails queued ones `RENDERER_OFF`. |

## Measurements (A0, dev box, amd64, 04/12/2026)

Each conversion in its own container with the caps above but 1 CPU: 20-slide PPTX 0.5 s, 59 MiB; 30-page DOCX 0.7–1.0 s, ≤ 105 MiB; 200k-cell XLSX 0.8 s with the page range (5 s, 325 MiB and a 53 MB PDF without it); 1M-cell XLSX 2.4 s, 72 MiB; 1,000-slide PPTX 6.4 s, 838 MiB (the known edge: above 1 GiB the kernel kills LibreOffice and the preview fails `OFFICE_LIMIT`). Image 775 MB. VPS gate G-A: asked with the staging step (Part C).

## Consequences

- LibreOffice parses untrusted files; the container boundary, the empty network and the per-document process are what contain a parser bug. The image must be bumped monthly.
- Fonts and layout can differ from the seller's Office; the buyer UI says so.
