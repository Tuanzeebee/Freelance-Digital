"use client";

import React, { useCallback } from 'react';

import { fetchNdaFile, type NdaTerms } from '../../../lib/jobs';
import NdaDocument from './NdaDocument';
import PdfViewer from './PdfViewer';

// One NDA version as a reader sees it: the A4 page of a template NDA, or the PDF drawn by pdf.js.
// `fileVersion` is the version whose PDF NDAFile serves (0 = current, or the owner's draft).
export default function NdaTermsView({ lang, terms, jobId, fileVersion = 0 }: { lang: 'VN' | 'EN'; terms: NdaTerms; jobId: string; fileVersion?: number }) {
  const load = useCallback(() => fetchNdaFile(jobId, fileVersion), [jobId, fileVersion]);
  if (terms.mode === 'file') {
    return <PdfViewer lang={lang} load={load} filename={terms.file?.filename || 'nda.pdf'} />;
  }
  return <NdaDocument lang={lang} terms={terms} jobId={jobId} />;
}
