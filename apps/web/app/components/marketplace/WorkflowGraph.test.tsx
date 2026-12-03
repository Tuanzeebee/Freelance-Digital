import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import type { Graph } from '@/lib/previews';

import { WorkflowGraph } from './WorkflowGraph';

afterEach(cleanup);

const graph: Graph = {
  nodes: [
    { id: 'a', name: 'Webhook', type: 'n8n-nodes-base.webhook', x: 0, y: 0 },
    { id: 'b', name: '<img src=x onerror=alert(1)>', type: 'n8n-nodes-base.set', x: 240, y: 0 },
  ],
  edges: [{ from: 'a', to: 'b' }],
};

describe('WorkflowGraph', () => {
  it('draws names as text, never as markup, and lists the steps for keyboard and screen readers', () => {
    const { container } = render(<WorkflowGraph lang="EN" graph={graph} labels="names" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getAllByText('<img src=x onerror=alert(1)>').length).toBeGreaterThan(0);
    const list = screen.getByRole('list', { name: /steps/i });
    expect(list.textContent).toContain('Webhook');
    expect(list.textContent!.indexOf('Webhook')).toBeLessThan(list.textContent!.indexOf('<img src=x onerror=alert(1)>'));
  });

  it('generic mode shows no node name anywhere', () => {
    const { container } = render(<WorkflowGraph lang="EN" graph={graph} labels="generic" />);
    expect(container.textContent).not.toContain('Webhook');
    expect(container.textContent).not.toContain('onerror');
    expect(screen.getAllByText('Step 1').length).toBeGreaterThan(0);
  });

  it('renders a 300-node workflow as text', () => {
    const big: Graph = {
      nodes: Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, name: `Node ${i}`, type: 't', x: (i % 20) * 240, y: Math.floor(i / 20) * 120 })),
      edges: Array.from({ length: 299 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })),
    };
    const { container } = render(<WorkflowGraph lang="VN" graph={big} labels="names" />);
    expect(container.querySelectorAll('svg text').length).toBeGreaterThanOrEqual(300);
    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(300);
  });

  it('has no dangerouslySetInnerHTML in its source', () => {
    const src = readFileSync(join(__dirname, 'WorkflowGraph.tsx'), 'utf8');
    expect(src).not.toMatch(/dangerouslySetInnerHTML/);
  });
});
