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

## Part A evidence (local, 04/12/2026, branch `feature/verified-pe2`)

- office-renderer tests with the real LibreOffice inside the image under the production restrictions (`--network none --read-only`, noexec `/tmp`, `cap_drop ALL`, 1 GiB, 64 pids): every format → PDF of at most 25 pages; the image has no script engine (no StarBasic runtime, no pyuno, no JRE), so a macro fixture never runs, under the hardened profile or a permissive one; a linked image is never fetched; corrupt OLE2 `.doc`/`.ppt` and a truncated `.docx` → `OFFICE_CORRUPT`; a 1,000-slide deck converts in 2.8 s; a 1M-cell sheet hits the 60 s deadline → `OFFICE_LIMIT`; 20 hostile files in a row leave the server healthy, the work dir empty and no LibreOffice process.
- Found and fixed: the kernel killing `soffice.bin` for memory left `oosplash` exiting normally, which read as `OFFICE_CORRUPT`; the server now compares the cgroup `oom_kill` counter around each document (`OFFICE_LIMIT`).
- `scripts/test-office-renderer-isolation.sh`: ISOLATED (no route to Postgres, Redis, MinIO, RabbitMQ, asset-service, the gateway or pdf-renderer by name or IP, no metadata, Internet or DNS; read-only, noexec tmpfs, init, `cap_drop ALL`, no-new-privileges, 64 pids, 1 GiB, 0.5 CPU, uid 65532, only on the internal `office` network). pdf-renderer still ISOLATED. arm64 image builds and runs LibreOffice under emulation.
- `e2e_office.py` 30/30 with all flags on: the seven formats READY (pptx 8 s cold, the others about 4 s each, office-renderer peak 58 MiB); pptx 12 slides → 2 pages, NSFW-approved, published by hash; `P1_RENDER` anchored on Anvil with the office source, the intermediate PDF and both builds; `verify_asset.mjs` VERIFIED; served pages equal the receipt and no bundle file. An encrypted OOXML file passes ClamAV and is stopped by the worker (`OFFICE_ENCRYPTED`). Renderer stopped → `RENDERER_OFF` after 3 attempts, images unaffected. Flag off hides published office previews (old key 403), on brings them back.
- Regression on the same image with `PREVIEW_OFFICE_ENABLED=false`: `e2e_preview.py` 84/84 (PDF section on), `e2e_evidence.py` 32/32, `e2e_images.py` 29/29, `e2e_p4.py` 16/16, `e2e_p3.py` 35/35 (ai-service stopped). The 0021 down migration refuses while office rows exist.
- Go: asset-service `./...` green (usecase 86.7 %); web vitest for the preview files 30/30, tsc and eslint clean; mobile `flutter analyze` clean, `flutter test` 822/822. Browser (guest, real stack): the Document tab shows the converted deck with Vietnamese text, the burned-in watermark, the converted-document note; 1280 px light and 390 px dark, no horizontal scroll.
