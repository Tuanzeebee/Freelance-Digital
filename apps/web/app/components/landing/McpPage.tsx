"use client";
// MCP page (ADR-060): how to connect Claude, ChatGPT, Claude Code or any MCP client to Prova.
// Setup steps, scopes and tool names follow docs/runbooks/mcp-connect.md and services/mcp-server.
// The selected client lives in the URL hash (#claude, #chatgpt, …) so a link opens the right tab;
// ClientLayout owns the query string.
import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Check, Copy, ExternalLink, MessageSquare, Plug, ShieldCheck, Terminal, Bot } from 'lucide-react';

import { dashboardHref } from '@/lib/nav';
import { SITE_URL } from '@/lib/site';

import { Lang, t } from '../marketplace/ui';

export const MCP_URL = `${SITE_URL.replace(/\/$/, '')}/mcp`;
/** Pay-per-call similarity check for agents (x402, ADR-063). */
export const X402_URL = `${SITE_URL.replace(/\/$/, '')}/api/v1/x402/similarity/check`;

export type McpClient = 'claude' | 'chatgpt' | 'claude-code' | 'other';
const CLIENTS: McpClient[] = ['claude', 'chatgpt', 'claude-code', 'other'];
const CLIENT_NAME: Record<McpClient, string> = { claude: 'Claude', chatgpt: 'ChatGPT', 'claude-code': 'Claude Code', other: 'MCP' };
const CLIENT_ICON = { claude: MessageSquare, chatgpt: Bot, 'claude-code': Terminal, other: Plug } as const;

const CLAUDE_CODE_CMD = `claude mcp add --transport http prova ${MCP_URL}`;
const claudeConnectorUrl = () =>
  'https://claude.ai/customize/connectors?' + new URLSearchParams({ modal: 'add-custom-connector', connectorName: 'Prova', connectorUrl: MCP_URL });

/** Link that opens a new chat in the client with the prompt filled in, when the client has one. */
export function tryHref(client: McpClient, prompt: string): string | null {
  if (client === 'claude') return 'https://claude.ai/new?' + new URLSearchParams({ q: prompt });
  if (client === 'chatgpt') return 'https://chatgpt.com/?' + new URLSearchParams({ q: prompt });
  return null;
}

export function clientFromHash(hash: string): McpClient {
  const h = hash.replace(/^#/, '');
  return (CLIENTS as string[]).includes(h) ? (h as McpClient) : 'claude';
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(key);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 1600);
    });
  };
  return { copied, copy };
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary';
const btnPrimary = `inline-flex items-center justify-center gap-2 rounded-full bg-[#0052FF] hover:bg-[#0042D0] text-white font-bold text-[15px] px-6 py-3 shadow-[0_6px_18px_-6px_rgba(0,82,255,0.55)] transition-colors cursor-pointer ${focusRing}`;
const btnSecondary = `inline-flex items-center justify-center gap-2 rounded-full border border-border-primary bg-bg-card hover:border-brand-cobalt/40 text-text-primary font-semibold text-[15px] px-6 py-3 transition-colors cursor-pointer ${focusRing}`;

interface McpPageProps {
  lang: Lang;
}

export default function McpPage({ lang }: McpPageProps) {
  // 'claude' on the server and first client render; the hash is read after mount (ADR-027).
  const [client, setClient] = useState<McpClient>('claude');
  const { copied, copy } = useCopy();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const sync = () => setClient(clientFromHash(window.location.hash));
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const select = (c: McpClient, focus = false) => {
    setClient(c);
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#' + c);
    if (focus) tabRefs.current[c]?.focus();
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = CLIENTS.indexOf(client);
    const next = e.key === 'ArrowRight' ? CLIENTS[(i + 1) % CLIENTS.length]
      : e.key === 'ArrowLeft' ? CLIENTS[(i + CLIENTS.length - 1) % CLIENTS.length]
      : e.key === 'Home' ? CLIENTS[0]
      : e.key === 'End' ? CLIENTS[CLIENTS.length - 1] : null;
    if (next) { e.preventDefault(); select(next, true); }
  };

  const name = CLIENT_NAME[client];
  const scrollToSteps = () => document.getElementById('mcp-connect')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <MotionConfig reducedMotion="user">
      <main className="text-text-primary selection:bg-brand-cobalt/20">
        {/* Hero: client tabs, headline, connect action, and a sample chat in the chosen client */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-14 sm:pb-20">
          <div role="tablist" aria-label={t(lang, 'Ứng dụng AI', 'AI app')} onKeyDown={onTabKey}
            className="flex gap-1 p-1 rounded-full bg-bg-secondary border border-border-primary w-fit max-w-full overflow-x-auto [scrollbar-width:none]">
            {CLIENTS.map((c) => {
              const Icon = CLIENT_ICON[c];
              const active = c === client;
              return (
                <button key={c} ref={(el) => { tabRefs.current[c] = el; }} role="tab" id={`mcp-tab-${c}`}
                  aria-selected={active} aria-controls="mcp-panel" tabIndex={active ? 0 : -1}
                  onClick={() => select(c)}
                  className={`relative shrink-0 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${focusRing} ${active ? 'text-white' : 'text-text-muted hover:text-text-primary'}`}>
                  {active && <motion.span layoutId="mcp-tab-pill" className="absolute inset-0 rounded-full bg-[#0A2540] dark:bg-brand-cobalt" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                  <Icon className="relative w-4 h-4" aria-hidden />
                  <span className="relative">{c === 'other' ? t(lang, 'Ứng dụng khác', 'Other apps') : CLIENT_NAME[c]}</span>
                </button>
              );
            })}
          </div>

          <div id="mcp-panel" role="tabpanel" aria-labelledby={`mcp-tab-${client}`}
            className="mt-10 grid gap-10 lg:gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-center">
            <div>
              <h1 className="text-[2.25rem] sm:text-5xl lg:text-[3.5rem] leading-[1.05] font-extrabold tracking-[-0.03em] [text-wrap:balance]">
                {client === 'other'
                  ? t(lang, 'Đưa Prova vào ứng dụng AI bạn đang dùng', 'Bring Prova into the AI app you already use')
                  : t(lang, `Tìm freelancer và đăng job ngay trong ${name}`, `Find freelancers and post jobs right from ${name}`)}
              </h1>
              <p className="mt-5 text-lg text-text-muted max-w-[34rem] leading-relaxed">
                {t(lang,
                  'Kết nối một lần bằng tài khoản Prova. Hỏi bằng lời thường: tìm người phù hợp, xem job đang mở, biến bản mô tả thành bản nháp job. Mọi lượt AI tốn Credit đều chờ bạn xác nhận.',
                  'Connect once with your Prova account. Ask in plain words: find the right people, browse open jobs, turn a brief into a job draft. Every AI run that costs Credits waits for your confirmation.')}
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                {client === 'claude' && (
                  <a href={claudeConnectorUrl()} target="_blank" rel="noopener noreferrer" className={btnPrimary}>
                    {t(lang, 'Thêm Prova vào Claude', 'Add Prova to Claude')} <ExternalLink className="w-4 h-4" aria-hidden />
                  </a>
                )}
                {client === 'claude-code' && (
                  <button type="button" onClick={() => copy('hero', CLAUDE_CODE_CMD)} className={btnPrimary}>
                    {copied === 'hero' ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
                    {copied === 'hero' ? t(lang, 'Đã sao chép lệnh', 'Command copied') : t(lang, 'Sao chép lệnh cài', 'Copy install command')}
                  </button>
                )}
                {(client === 'chatgpt' || client === 'other') && (
                  <button type="button" onClick={() => copy('hero', MCP_URL)} className={btnPrimary}>
                    {copied === 'hero' ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
                    {copied === 'hero' ? t(lang, 'Đã sao chép URL', 'URL copied') : t(lang, 'Sao chép URL máy chủ', 'Copy server URL')}
                  </button>
                )}
                <button type="button" onClick={scrollToSteps} className={btnSecondary}>
                  {t(lang, 'Cách kết nối', 'How to connect')}
                </button>
              </div>

              <p className="mt-6 text-sm text-text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{t(lang, 'URL máy chủ', 'Server URL')}</span>
                <button type="button" onClick={() => copy('url', MCP_URL)}
                  className={`inline-flex items-center gap-1.5 font-mono text-[13px] text-text-primary hover:text-brand-cobalt rounded-md px-1 cursor-pointer ${focusRing}`}
                  aria-label={t(lang, `Sao chép ${MCP_URL}`, `Copy ${MCP_URL}`)}>
                  {MCP_URL}
                  {copied === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden /> : <Copy className="w-3.5 h-3.5 opacity-50" aria-hidden />}
                </button>
              </p>
            </div>

            <SampleChat key={client} client={client} lang={lang} />
          </div>
        </section>

        <ConnectSteps client={client} lang={lang} copied={copied} copy={copy} />
        <Prompts client={client} lang={lang} copied={copied} copy={copy} />
        <Tools lang={lang} />
        <AgentPayments lang={lang} copied={copied} copy={copy} />
        <Safety lang={lang} />
      </main>
    </MotionConfig>
  );
}

/** A sample conversation drawn in the chosen client's style. Illustrative, labelled as such. */
function SampleChat({ client, lang }: { client: McpClient; lang: Lang }) {
  const terminal = client === 'claude-code';
  const step = (i: number) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.15 + i * 0.35, duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } });
  const prompt = t(lang, 'Biến file brief.docx này thành bản nháp job trên Prova.', 'Turn this brief.docx into a job draft on Prova.');

  if (terminal) {
    return (
      <figure className="rounded-2xl bg-[#0A2540] text-[#dbe6ff] shadow-[0_24px_60px_-24px_rgba(10,37,64,0.55)] overflow-hidden font-mono text-[13px] leading-relaxed">
        <div className="flex items-center gap-1.5 px-4 py-3 border-b border-white/10">
          <span className="w-2.5 h-2.5 rounded-full bg-white/20" /><span className="w-2.5 h-2.5 rounded-full bg-white/20" /><span className="w-2.5 h-2.5 rounded-full bg-white/20" />
          <span className="ml-3 text-white/60 text-xs">claude</span>
        </div>
        <div className="p-5 space-y-3 min-h-[320px]">
          <motion.p {...step(0)}><span className="text-[#60A5FA]">&gt;</span> {prompt}</motion.p>
          <motion.p {...step(1)} className="text-white/60">● prova · extract_document_text <span className="text-emerald-400">✓</span></motion.p>
          <motion.p {...step(2)} className="text-white/60">● prova · quote_ai_generation</motion.p>
          <motion.div {...step(3)} className="rounded-lg border border-[#60A5FA]/40 p-3">
            <p className="text-white">{t(lang, 'Prova: tạo job từ tài liệu tốn 50 Credit.', 'Prova: a job from a document costs 50 Credits.')}</p>
            <p className="mt-1 text-white/70">{t(lang, 'Xác nhận? (y/N)', 'Confirm? (y/N)')} <span className="text-[#60A5FA]">y</span></p>
          </motion.div>
          <motion.p {...step(4)} className="text-white/60">● prova · create_job_draft <span className="text-emerald-400">✓</span></motion.p>
          <motion.p {...step(5)}>{t(lang, 'Đã có bản nháp. Mở trên Prova để xem lại và đăng.', 'Draft ready. Open it on Prova to review and publish.')}</motion.p>
        </div>
        <figcaption className="px-5 pb-4 text-[11px] text-white/45">{t(lang, 'Ví dụ minh hoạ', 'Illustrative example')}</figcaption>
      </figure>
    );
  }

  return (
    <figure className="rounded-2xl bg-bg-card border border-border-primary shadow-[0_24px_60px_-28px_rgba(10,37,64,0.35)] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-primary">
        <span className="text-sm font-bold">{CLIENT_NAME[client] === 'MCP' ? t(lang, 'Ứng dụng AI của bạn', 'Your AI app') : CLIENT_NAME[client]}</span>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> {t(lang, 'Prova đã kết nối', 'Prova connected')}
        </span>
      </div>
      <div className="p-5 space-y-4 min-h-[320px] text-[14px]">
        <motion.div {...step(0)} className="ml-auto max-w-[85%] w-fit rounded-2xl rounded-br-md bg-bg-secondary px-4 py-2.5">
          {prompt}
          <span className="mt-2 flex w-fit items-center gap-1.5 rounded-lg border border-border-primary bg-bg-card px-2 py-1 text-xs text-text-muted font-mono">brief.docx</span>
        </motion.div>
        <motion.p {...step(1)} className="text-xs text-text-muted font-mono">{t(lang, 'Đã dùng', 'Used')} prova · extract_document_text, quote_ai_generation</motion.p>
        <motion.div {...step(2)} className="rounded-xl border border-brand-cobalt/30 bg-brand-badge p-4">
          <p className="font-bold">{t(lang, 'Prova cần bạn xác nhận', 'Prova needs your confirmation')}</p>
          <p className="mt-1 text-text-muted">{t(lang, 'Tạo job từ tài liệu: 50 Credit. Chỉ trừ khi AI trả kết quả.', 'Job from a document: 50 Credits. Charged only if the AI returns a result.')}</p>
          <div className="mt-3 flex gap-2" aria-hidden>
            <span className="rounded-full bg-[#0052FF] text-white text-xs font-bold px-3.5 py-1.5">{t(lang, 'Xác nhận', 'Confirm')}</span>
            <span className="rounded-full border border-border-primary text-xs font-semibold px-3.5 py-1.5">{t(lang, 'Huỷ', 'Cancel')}</span>
          </div>
        </motion.div>
        <motion.p {...step(3)} className="max-w-[90%] leading-relaxed">
          {t(lang, 'Xong. Bản nháp "Thiết kế landing page cho quán cà phê" đang chờ bạn trên Prova: xem lại ngân sách và hình thức làm việc rồi bấm Đăng.',
            'Done. The draft "Landing page for a coffee shop" is waiting on Prova: check the budget and work type, then press Publish.')}
        </motion.p>
      </div>
      <figcaption className="px-5 pb-4 text-[11px] text-text-muted">{t(lang, 'Ví dụ minh hoạ', 'Illustrative example')}</figcaption>
    </figure>
  );
}

type CopyProps = { client: McpClient; lang: Lang; copied: string | null; copy: (key: string, value: string) => void };

function CodeLine({ value, id, lang, copied, copy }: { value: string; id: string; lang: Lang; copied: string | null; copy: CopyProps['copy'] }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#0A2540] text-[#dbe6ff] pl-4 pr-1.5 py-1.5 font-mono text-[13px]">
      <code className="flex-1 overflow-x-auto whitespace-nowrap py-1.5 [scrollbar-width:thin]">{value}</code>
      <button type="button" onClick={() => copy(id, value)} aria-label={t(lang, 'Sao chép', 'Copy')}
        className={`shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-white/10 cursor-pointer ${focusRing}`}>
        {copied === id ? <Check className="w-4 h-4 text-emerald-400" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
      </button>
    </div>
  );
}

function ConnectSteps({ client, lang, copied, copy }: CopyProps) {
  const url = <CodeLine value={MCP_URL} id="step-url" lang={lang} copied={copied} copy={copy} />;
  const consent = t(lang,
    'Trình duyệt mở trang đăng nhập Prova. Đăng nhập, bỏ chọn quyền bạn không muốn cấp, rồi bấm Cho phép.',
    'Your browser opens Prova sign-in. Sign in, untick any permission you do not want to grant, then press Allow.');
  const steps: { title: string; body?: string; extra?: React.ReactNode }[] =
    client === 'claude' ? [
      { title: t(lang, 'Mở Settings → Connectors → Add custom connector', 'Open Settings → Connectors → Add custom connector'),
        body: t(lang, 'Nút "Thêm Prova vào Claude" ở trên mở sẵn hộp thoại này với URL đã điền. Hoặc dán URL:', 'The "Add Prova to Claude" button above opens this dialog with the URL filled in. Or paste the URL:'), extra: url },
      { title: t(lang, 'Bấm Connect', 'Press Connect'), body: consent },
      { title: t(lang, 'Hỏi Claude về Prova', 'Ask Claude about Prova'), body: t(lang, 'Thử một câu bên dưới. Claude gọi công cụ Prova khi cần.', 'Try a prompt below. Claude calls Prova tools when it needs them.') },
    ] : client === 'chatgpt' ? [
      { title: t(lang, 'Bật developer mode', 'Turn on developer mode'), body: t(lang, 'Trong ChatGPT: Settings → Apps → Advanced → Developer mode.', 'In ChatGPT: Settings → Apps → Advanced → Developer mode.') },
      { title: t(lang, 'Tạo app với URL của Prova', 'Create an app with the Prova URL'), body: t(lang, 'Bấm Create app, đặt tên Prova, dán URL máy chủ và chọn xác thực OAuth.', 'Press Create app, name it Prova, paste the server URL and pick OAuth authentication.'), extra: url },
      { title: t(lang, 'Kết nối tài khoản', 'Connect your account'), body: consent },
    ] : client === 'claude-code' ? [
      { title: t(lang, 'Thêm máy chủ Prova', 'Add the Prova server'), extra: <CodeLine value={CLAUDE_CODE_CMD} id="step-cmd" lang={lang} copied={copied} copy={copy} /> },
      { title: t(lang, 'Gõ /mcp, chọn prova → Authenticate', 'Type /mcp, pick prova → Authenticate'), body: consent },
      { title: t(lang, 'Làm việc như bình thường', 'Carry on working'), body: t(lang, 'Nhờ Claude Code tìm job khớp kỹ năng của bạn hoặc soạn job từ file trong repo.', 'Ask Claude Code for jobs that match your skills, or to draft a job from a file in your repo.') },
    ] : [
      { title: t(lang, 'Thêm máy chủ MCP từ xa', 'Add a remote MCP server'), body: t(lang, 'Ứng dụng cần hỗ trợ Streamable HTTP và OAuth. Dán URL:', 'Your app needs Streamable HTTP and OAuth support. Paste the URL:'), extra: url },
      { title: t(lang, 'Kết nối tài khoản', 'Connect your account'), body: consent },
      { title: t(lang, 'Kiểm thử bằng MCP Inspector', 'Test with MCP Inspector'), body: t(lang, 'Chọn transport Streamable HTTP, URL ở trên, xác thực OAuth.', 'Pick Streamable HTTP transport, the URL above, OAuth authentication.'),
        extra: <CodeLine value="npx @modelcontextprotocol/inspector" id="step-inspector" lang={lang} copied={copied} copy={copy} /> },
    ];

  return (
    <section id="mcp-connect" className="scroll-mt-6 bg-bg-secondary border-y border-border-primary">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <h2 className="text-2xl sm:text-[2rem] font-extrabold tracking-[-0.025em] [text-wrap:balance]">
          {client === 'other' ? t(lang, 'Kết nối ứng dụng MCP khác', 'Connect another MCP app') : t(lang, `Kết nối ${CLIENT_NAME[client]} trong ba bước`, `Connect ${CLIENT_NAME[client]} in three steps`)}
        </h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="min-w-0">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#0052FF] text-white text-sm font-bold tabular-nums">{i + 1}</span>
              <h3 className="mt-4 font-bold text-[17px] leading-snug">{s.title}</h3>
              {s.body && <p className="mt-2 text-text-muted leading-relaxed">{s.body}</p>}
              {s.extra}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Prompts({ client, lang, copied, copy }: CopyProps) {
  const prompts = [
    { title: t(lang, 'Tìm freelancer', 'Find freelancers'), cost: t(lang, 'Miễn phí', 'Free'),
      text: t(lang, 'Tìm 3 freelancer React trên Prova cho job làm landing page trong 2 tuần, kèm kỹ năng khớp của từng người.', 'Find 3 React freelancers on Prova for a 2-week landing page job, with the skills each one matches.') },
    { title: t(lang, 'Job hợp với bạn', 'Jobs that fit you'), cost: t(lang, 'Miễn phí', 'Free'),
      text: t(lang, 'Liệt kê các job đang mở trên Prova khớp với kỹ năng trong hồ sơ của tôi.', 'List the open Prova jobs that match the skills on my profile.') },
    { title: t(lang, 'Từ brief thành job', 'Brief to job'), cost: t(lang, 'Tốn Credit, bạn xác nhận', 'Costs Credits, you confirm'),
      text: t(lang, 'Đọc file brief tôi gửi và tạo bản nháp job trên Prova. Báo giá Credit trước khi chạy.', 'Read the brief I attached and create a job draft on Prova. Quote the Credit cost before running.') },
    { title: t(lang, 'Số dư Credit', 'Credit balance'), cost: t(lang, 'Miễn phí', 'Free'),
      text: t(lang, 'Tôi còn bao nhiêu AI Credit trên Prova, và tháng này đã dùng vào việc gì?', 'How many AI Credits do I have left on Prova, and what did I spend them on this month?') },
  ];
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <h2 className="text-2xl sm:text-[2rem] font-extrabold tracking-[-0.025em]">{t(lang, 'Thử ngay sau khi kết nối', 'Try these once connected')}</h2>
      <ul className="mt-8 grid gap-x-10 gap-y-2 md:grid-cols-2">
        {prompts.map((p, i) => {
          const href = tryHref(client, p.text);
          return (
            <li key={p.title} className="py-6 border-t border-border-primary">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-bold">{p.title}</h3>
                <span className="text-xs font-semibold text-text-muted shrink-0">{p.cost}</span>
              </div>
              <p className="mt-2 text-[15px] leading-relaxed max-w-[60ch]">“{p.text}”</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {href && (
                  <a href={href} target="_blank" rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 rounded-full bg-[#0A2540] dark:bg-brand-cobalt text-white text-sm font-semibold px-4 py-2 hover:opacity-90 ${focusRing}`}>
                    {t(lang, `Thử trong ${CLIENT_NAME[client]}`, `Try in ${CLIENT_NAME[client]}`)} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                  </a>
                )}
                <button type="button" onClick={() => copy(`prompt-${i}`, p.text)}
                  className={`inline-flex items-center gap-1.5 rounded-full border border-border-primary text-sm font-semibold px-4 py-2 hover:border-brand-cobalt/40 cursor-pointer ${focusRing}`}>
                  {copied === `prompt-${i}` ? <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden /> : <Copy className="w-3.5 h-3.5" aria-hidden />}
                  {copied === `prompt-${i}` ? t(lang, 'Đã sao chép', 'Copied') : t(lang, 'Sao chép câu hỏi', 'Copy prompt')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Tools({ lang }: { lang: Lang }) {
  const groups = [
    { scope: 'search', what: t(lang, 'Đọc job đang mở, hồ sơ công khai và kỹ năng trên hồ sơ của bạn.', 'Read open jobs, public profiles and the skills on your profile.'),
      tools: ['search_freelancers', 'search_jobs', 'get_job', 'get_freelancer', 'extract_document_text'] },
    { scope: 'credits', what: t(lang, 'Xem gói, số dư và lịch sử Credit. Chỉ đọc.', 'See your plan, Credit balance and history. Read only.'),
      tools: ['get_credit_balance', 'list_credit_transactions'] },
    { scope: 'ai.generate', what: t(lang, 'Nhờ Prova AI xử lý nội dung của bạn. Báo giá trước, bạn xác nhận rồi mới chạy.', 'Ask Prova AI to work on your content. Priced first; it runs only after you confirm.'),
      tools: ['quote_ai_generation', 'get_quote', 'run_ai_generation', 'get_ai_generation'] },
    { scope: 'drafts.create', what: t(lang, 'Tạo bản nháp job hoặc tài sản từ kết quả AI. Bạn xem, sửa và đăng trên Prova.', 'Make job or asset drafts from Prova AI results. You review, edit and publish on Prova.'),
      tools: ['create_job_draft', 'create_asset_draft'] },
  ];
  return (
    <section className="bg-bg-secondary border-y border-border-primary">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <h2 className="text-2xl sm:text-[2rem] font-extrabold tracking-[-0.025em]">{t(lang, 'Bạn cấp quyền nào, ứng dụng dùng được công cụ đó', 'The permissions you grant decide the tools')}</h2>
        <p className="mt-3 text-text-muted max-w-2xl">{t(lang, 'Mỗi quyền mở một nhóm công cụ. Bỏ chọn quyền nào trên trang đồng ý thì nhóm đó bị khoá.', 'Each permission unlocks one group of tools. Untick a permission on the consent page and that group stays locked.')}</p>
        <dl className="mt-10 divide-y divide-border-primary border-y border-border-primary">
          {groups.map((g) => (
            <div key={g.scope} className="grid gap-3 py-6 md:grid-cols-[180px_minmax(0,1fr)_minmax(0,1.2fr)] md:gap-8 md:items-baseline">
              <dt className="font-mono text-sm font-bold text-brand-cobalt">{g.scope}</dt>
              <dd className="text-text-muted leading-relaxed">{g.what}</dd>
              <dd className="flex flex-wrap gap-1.5">
                {g.tools.map((tool) => (
                  <code key={tool} className="rounded-md bg-bg-card border border-border-primary px-2 py-0.5 text-[12.5px] font-mono">{tool}</code>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** x402: any agent buys one similarity check with testnet USDC, no Prova account (ADR-063). */
function AgentPayments({ lang, copied, copy }: Omit<CopyProps, 'client'>) {
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 sm:pt-20">
      <p className="text-sm font-semibold text-brand-cobalt">Avalanche Fuji · Testnet</p>
      <h2 className="mt-2 text-2xl sm:text-[2rem] font-extrabold tracking-[-0.025em] max-w-2xl [text-wrap:balance]">
        {t(lang, 'Agent trả tiền theo từng lượt kiểm tra trên Avalanche', 'Agents pay per check on Avalanche')}
      </h2>
      <p className="mt-3 text-text-muted max-w-2xl leading-relaxed">
        {t(lang,
          'Không cần tài khoản: agent gọi API đối chiếu mã nguồn, nhận HTTP 402, ký một uỷ quyền EIP-3009 0,01 USDC rồi gọi lại theo chuẩn x402. Prova chỉ thu tiền sau khi trả kết quả. Mã được so với một kho tham chiếu, không so với tài sản trên Prova hay web; kết quả ghi rõ phạm vi. Chỉ USDC testnet trên Fuji, không quy đổi ra tiền thật.',
          'No account needed: an agent calls the code comparison, gets HTTP 402, signs a 0.01 USDC EIP-3009 authorization and calls again, following x402. Prova settles only after it returns the result. Code is compared with one reference corpus, not with Prova assets or the web; the answer states its coverage. Fuji testnet USDC only, never exchanged for real money.')}
      </p>
      <CodeLine id="x402-curl" value={`curl -i -X POST ${X402_URL}`} lang={lang} copied={copied} copy={copy} />
      <CodeLine id="x402-agent" value={`AGENT_PRIVATE_KEY=0x… node scripts/x402-agent/agent.mjs main.py python ${X402_URL}`} lang={lang} copied={copied} copy={copy} />
    </section>
  );
}

function Safety({ lang }: { lang: Lang }) {
  const points = [
    [t(lang, 'Không trừ Credit khi chưa có bạn', 'No Credits spent without you'),
      t(lang, 'Mỗi lượt AI tốn Credit được báo giá trước. Bạn xác nhận trong ứng dụng hoặc trên trang Prova; nút "cho phép công cụ" của ứng dụng không tính là xác nhận.',
        'Every AI run that costs Credits is quoted first. You confirm it in the app or on a Prova page; the app\'s own "allow this tool" prompt does not count.')],
    [t(lang, 'Chỉ tạo bản nháp', 'Drafts only'),
      t(lang, 'Ứng dụng AI không đăng, sửa hay thanh toán thay bạn. Job và tài sản chỉ lên Prova khi bạn tự bấm Đăng.',
        'The AI app never publishes, edits or pays for you. Jobs and assets go live only when you press Publish on Prova.')],
    [t(lang, 'Ngắt kết nối bất cứ lúc nào', 'Disconnect any time'),
      t(lang, 'Cài đặt → Ứng dụng đã kết nối → Ngắt kết nối. Refresh token hết hiệu lực ngay; access token còn tối đa 15 phút.',
        'Settings → Connected apps → Disconnect. The refresh token stops at once; an access token lasts 15 minutes at most.')],
  ];
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <div className="flex items-start gap-4">
        <ShieldCheck className="w-7 h-7 text-brand-cobalt shrink-0 mt-1" aria-hidden />
        <h2 className="text-2xl sm:text-[2rem] font-extrabold tracking-[-0.025em] max-w-2xl [text-wrap:balance]">
          {t(lang, 'AI làm phần tìm kiếm, bạn giữ quyền quyết định', 'The AI does the searching, you keep the decisions')}
        </h2>
      </div>
      <dl className="mt-10 grid gap-8 md:grid-cols-3">
        {points.map(([q, a]) => (
          <div key={q}>
            <dt className="font-bold">{q}</dt>
            <dd className="mt-2 text-text-muted leading-relaxed">{a}</dd>
          </div>
        ))}
      </dl>
      <a href={dashboardHref('settings')}
        className={`mt-10 inline-flex items-center gap-2 font-semibold text-brand-cobalt underline underline-offset-4 decoration-brand-cobalt/40 hover:decoration-brand-cobalt rounded ${focusRing}`}>
        {t(lang, 'Quản lý ứng dụng đã kết nối', 'Manage connected apps')}
      </a>
    </section>
  );
}
