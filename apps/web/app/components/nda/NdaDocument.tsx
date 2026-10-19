"use client";

import React from 'react';
import { Printer } from 'lucide-react';

import type { NdaTerms } from '../../../lib/jobs';

const T = {
  VN: {
    nation: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    motto: 'Độc lập - Tự do - Hạnh phúc',
    title: 'THỎA THUẬN BẢO MẬT THÔNG TIN',
    version: (n: number) => (n ? `Phiên bản ${n}` : 'Bản nháp (chưa đăng)'),
    demo: 'BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật.',
    article: (n: number) => `Điều ${n}.`,
    partyA: 'BÊN A (bên tiết lộ)',
    partyB: 'BÊN B (bên nhận)',
    aSigned: 'Đã xác nhận khi đăng job trên Prova',
    signed: 'Đã ký trên Prova',
    unsigned: 'Chưa ký',
    hash: 'Mã SHA-256 của văn bản được ký',
    exact: 'Văn bản được ký (đúng từng ký tự)',
    print: 'Tải PDF',
  },
  EN: {
    nation: 'SOCIALIST REPUBLIC OF VIETNAM',
    motto: 'Independence - Freedom - Happiness',
    title: 'NON-DISCLOSURE AGREEMENT',
    version: (n: number) => (n ? `Version ${n}` : 'Draft (not published)'),
    demo: 'DEMO: not reviewed by a lawyer, not for real transactions.',
    article: (n: number) => `Article ${n}.`,
    partyA: 'PARTY A (discloser)',
    partyB: 'PARTY B (recipient)',
    aSigned: 'Confirmed when the job was posted on Prova',
    signed: 'Signed on Prova',
    unsigned: 'Not signed',
    hash: 'SHA-256 of the signed text',
    exact: 'The signed text (character for character)',
    print: 'Download PDF',
  },
};

const shortHash = (h: string) => (h.length > 20 ? `${h.slice(0, 8)}…${h.slice(-8)}` : h);

// A template-mode NDA laid out as an A4 page. The articles come from the server with the
// penalty written in; the exact text that is hashed and signed is one click away, so the
// page never claims more than the signature covers. Printing gives the PDF.
export default function NdaDocument({ lang, terms, jobId }: { lang: 'VN' | 'EN'; terms: NdaTerms; jobId: string }) {
  const t = T[lang];
  return (
    <article
      aria-label={t.title}
      className="nda-document mx-auto w-full max-w-[210mm] min-h-[297mm] bg-white text-slate-900 shadow-sm border border-slate-200 rounded-sm px-[14mm] py-[16mm] font-serif text-[13px] leading-relaxed print:shadow-none print:border-0"
    >
      <header className="text-center space-y-0.5">
        <p className="font-bold">{t.nation}</p>
        <p className="italic underline underline-offset-4">{t.motto}</p>
        <h3 className="pt-5 text-base font-bold tracking-wide">{t.title}</h3>
        <p className="text-xs text-slate-600">
          Job ID: <span className="font-mono">{jobId}</span> · {t.version(terms.version)}
        </p>
      </header>

      <p role="note" className="my-4 border border-amber-300 bg-amber-50 text-amber-800 text-xs font-sans font-bold px-3 py-2 rounded">
        {t.demo}
      </p>

      {terms.articles.length > 0 ? (
        <ol className="space-y-3">
          {terms.articles.map((a, i) => (
            <li key={i}>
              <p className="font-bold">
                {t.article(i + 1)} {a.title}
              </p>
              <p className="whitespace-pre-line break-words text-justify">{a.body}</p>
            </li>
          ))}
        </ol>
      ) : (
        // nda-v1 (P0): the text as signed, no article structure to lay out.
        <pre className="whitespace-pre-wrap break-words font-serif">{terms.text}</pre>
      )}

      <section className="grid grid-cols-2 gap-6 pt-8 text-center">
        <div>
          <p className="font-bold">{t.partyA}</p>
          <p className="text-xs text-slate-600 pt-6">{terms.version ? t.aSigned : t.unsigned}</p>
        </div>
        <div>
          <p className="font-bold">{t.partyB}</p>
          <p className="text-xs text-slate-600 pt-6">{terms.accepted ? t.signed : t.unsigned}</p>
        </div>
      </section>

      <footer className="pt-8 space-y-2 font-sans text-xs text-slate-500">
        {terms.nda_hash && (
          <p>
            {t.hash}: <span className="font-mono" title={terms.nda_hash}>{shortHash(terms.nda_hash)}</span>
          </p>
        )}
        {terms.articles.length > 0 && (
          <details className="print:hidden">
            <summary className="cursor-pointer font-bold">{t.exact}</summary>
            <pre tabIndex={0} className="mt-2 whitespace-pre-wrap break-words bg-slate-50 border border-slate-100 rounded p-3 text-[11px]">{terms.text}</pre>
          </details>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden />
          {t.print}
        </button>
      </footer>
    </article>
  );
}
