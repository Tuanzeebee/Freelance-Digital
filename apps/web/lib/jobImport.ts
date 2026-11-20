// Text of a job document before a paid job_import (ADR-059 §4.4). Free: .docx/.xlsx/.txt/.csv go to
// ai-service (stdlib parser, nothing stored); .pdf is read here with the pdfjs-dist already used by
// the NDA viewer. .xls/.doc are refused without a request (owner chose no xlrd, D2).
import { api, ApiError } from './api';
import type { JobAiOutput } from './jobAi';

export const MAX_IMPORT_BYTES = 4_000_000; // ai-service MAX_FILE_BYTES, under the gateway's 4 MiB
export const MAX_IMPORT_CHARS = 8_000; // billing.ai_actions.max_input_chars of job_import
export const IMPORT_ACCEPT = '.docx,.xlsx,.txt,.csv,.pdf';

export interface ExtractedText {
  text: string;
  chars: number;
  truncated: boolean;
  format: string;
}

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? '';

function tidy(raw: string): ExtractedText & { format: 'pdf' } {
  const all = raw.normalize('NFC').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const cps = Array.from(all);
  const text = cps.slice(0, MAX_IMPORT_CHARS).join('');
  return { text, chars: Math.min(cps.length, MAX_IMPORT_CHARS), truncated: cps.length > MAX_IMPORT_CHARS, format: 'pdf' };
}

async function pdfText(file: File): Promise<ExtractedText> {
  const pdfjs = await import('pdfjs-dist');
  // Same worker file as PdfViewer (copied into public/ by predev/prebuild).
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  } catch {
    throw new ApiError(415, 'UNSUPPORTED_FORMAT', 'Not a readable PDF');
  }
  const pages: string[] = [];
  let length = 0;
  for (let i = 1; i <= doc.numPages && length <= MAX_IMPORT_CHARS; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    const page = content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('');
    pages.push(page);
    length += page.length;
  }
  void doc.destroy();
  return tidy(pages.join('\n\n'));
}

export async function extractJobFile(file: File): Promise<ExtractedText> {
  const e = ext(file.name);
  if (e === 'xls' || e === 'doc') throw new ApiError(415, 'UNSUPPORTED_FORMAT', 'Save the file as .xlsx or .docx');
  if (file.size > MAX_IMPORT_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', 'File must be at most 4 MB');
  const out = e === 'pdf' ? await pdfText(file) : await (async () => {
    const body = new FormData();
    body.append('file', file);
    return api<ExtractedText>('/ai/job-import/extract', { body });
  })();
  if (!out.text.trim()) throw new ApiError(422, 'EMPTY_DOCUMENT', 'No text found in the document');
  return out;
}

const STEP_OF: Record<string, 1 | 2 | 3> = {
  title: 1, category: 1, project_type: 1, level: 1, skills: 1, nda_required: 1,
  description: 2, deliverables: 2, target_audience: 2,
  budget_min_vnd: 3, budget_max_vnd: 3, effort_days: 3, duration_days: 3, deadline: 3, budget: 3,
};

/** The first wizard step with something the user still has to confirm or add. */
export function firstStepToReview(o: JobAiOutput): 1 | 2 | 3 {
  const keys = [
    ...o.missing,
    ...Object.entries(o).filter(([, f]) => f && typeof f === 'object' && !Array.isArray(f) && (f as { status?: string }).status === 'unclear').map(([k]) => k),
  ];
  const steps = keys.map((k) => STEP_OF[k]).filter((s): s is 1 | 2 | 3 => !!s);
  return steps.length ? (Math.min(...steps) as 1 | 2 | 3) : 1;
}
