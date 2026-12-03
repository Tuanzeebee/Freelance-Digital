'use client';
// An n8n workflow as Prova projected it (id, name, type, position, connections; D-17 C-6). Every
// string reaches the page as React text: names are seller input even after the server cleaned them.
import React, { useId, useMemo } from 'react';

import { nodeLabel, type Graph, type LabelMode } from '@/lib/previews';

import { Lang, t } from './ui';

const W = 168; // node box
const H = 48;
const PAD = 24;

/** "n8n-nodes-base.httpRequest" → "httpRequest": the part a person recognises. */
const shortType = (type: string) => type.slice(type.lastIndexOf('.') + 1) || type;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function WorkflowGraph({ lang, graph, labels }: { lang: Lang; graph: Graph; labels: LabelMode }) {
  const listId = useId();
  const layout = useMemo(() => {
    const xs = graph.nodes.map((n) => n.x);
    const ys = graph.nodes.map((n) => n.y);
    const minX = Math.min(0, ...xs);
    const minY = Math.min(0, ...ys);
    const at = new Map(graph.nodes.map((n, i) => [n.id, { x: n.x - minX + PAD, y: n.y - minY + PAD, i }]));
    const width = Math.max(W, ...xs.map((x) => x - minX)) + W + PAD * 2;
    const height = Math.max(H, ...ys.map((y) => y - minY)) + H + PAD * 2;
    return { at, width, height };
  }, [graph]);
  const names = graph.nodes.map((n, i) => nodeLabel(n, i, labels, lang));
  const targets = (id: string) => graph.edges.filter((e) => e.from === id).map((e) => layout.at.get(e.to)?.i).filter((i): i is number => i !== undefined);

  return (
    <div className="space-y-3">
      <div className="overflow-auto max-h-[32rem] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-[#FAFBFD] dark:bg-[#0B111C]">
        <svg
          width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img" aria-describedby={listId}
          aria-label={t(lang, `Sơ đồ workflow: ${graph.nodes.length} bước, ${graph.edges.length} kết nối`, `Workflow diagram: ${graph.nodes.length} steps, ${graph.edges.length} connections`)}
          className="block"
        >
          <g className="stroke-slate-300 dark:stroke-white/20" fill="none" strokeWidth={1.5}>
            {graph.edges.map((e, k) => {
              const a = layout.at.get(e.from);
              const b = layout.at.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
              const bend = Math.max(40, Math.abs(x2 - x1) / 2);
              return <path key={k} d={`M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`} />;
            })}
          </g>
          {graph.nodes.map((n, i) => {
            const p = layout.at.get(n.id)!;
            return (
              <g key={n.id} transform={`translate(${p.x},${p.y})`}>
                <title>{`${names[i]} · ${n.type}`}</title>
                <rect width={W} height={H} rx={10} className="fill-white dark:fill-[#1E293B] stroke-slate-200 dark:stroke-white/[0.12]" />
                <rect x={0} y={10} width={3} height={H - 20} rx={1.5} className="fill-brand-cobalt" />
                <text x={14} y={21} className="fill-[#0A2540] dark:fill-slate-100 text-[12px] font-semibold">{clip(names[i], 22)}</text>
                <text x={14} y={37} className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono">{clip(shortType(n.type), 26)}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <details className="group">
        <summary className="cursor-pointer text-[13px] font-semibold text-brand-cobalt hover:underline w-fit">
          {t(lang, `Danh sách ${graph.nodes.length} bước`, `List of ${graph.nodes.length} steps`)}
        </summary>
        <ol id={listId} aria-label={t(lang, 'Các bước của workflow', 'Workflow steps')} className="mt-2 max-h-72 overflow-auto divide-y divide-slate-100 dark:divide-white/[0.05] text-[13px]">
          {graph.nodes.map((n, i) => {
            const next = targets(n.id);
            return (
              <li key={n.id} className="py-1.5 flex flex-wrap gap-x-2">
                <span className="font-semibold text-[#0A2540] dark:text-slate-100">{names[i]}</span>
                <span className="font-mono text-[12px] text-slate-500">{shortType(n.type)}</span>
                {next.length > 0 && (
                  <span className="text-slate-500">{t(lang, '→ nối tới ', '→ goes to ')}{next.map((k) => names[k]).join(', ')}</span>
                )}
              </li>
            );
          })}
        </ol>
      </details>
    </div>
  );
}
