import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import McpPage, { clientFromHash, MCP_URL, tryHref, X402_URL } from './McpPage';

describe('McpPage', () => {
  afterEach(cleanup);

  it('reads the client from the hash and falls back to Claude', () => {
    expect(clientFromHash('#chatgpt')).toBe('chatgpt');
    expect(clientFromHash('#claude-code')).toBe('claude-code');
    expect(clientFromHash('#nope')).toBe('claude');
    expect(clientFromHash('')).toBe('claude');
  });

  it('builds prefilled try links only for clients that have one', () => {
    expect(tryHref('claude', 'a b')).toBe('https://claude.ai/new?q=a+b');
    expect(tryHref('chatgpt', 'a b')).toBe('https://chatgpt.com/?q=a+b');
    expect(tryHref('claude-code', 'a')).toBeNull();
  });

  it('switches tabs, updates the hash and shows the matching setup', () => {
    render(<McpPage lang="EN" />);
    const add = screen.getByRole('link', { name: /Add Prova to Claude/ });
    expect(add.getAttribute('href')).toContain(encodeURIComponent(MCP_URL));

    fireEvent.click(screen.getByRole('tab', { name: /Claude Code/ }));
    expect(window.location.hash).toBe('#claude-code');
    expect(screen.getByRole('tab', { name: /Claude Code/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(`claude mcp add --transport http prova ${MCP_URL}`)).toBeTruthy();

    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(window.location.hash).toBe('#other');
    expect(screen.getByText('npx @modelcontextprotocol/inspector')).toBeTruthy();
  });
  it('shows the x402 agent payment block as a Fuji testnet demo', () => {
    render(<McpPage lang="EN" />);
    expect(screen.getByRole('heading', { name: /Agents pay per check on Avalanche/ })).toBeTruthy();
    expect(screen.getByText(`curl -i -X POST ${X402_URL}`)).toBeTruthy();
    expect(screen.getByText(/Fuji testnet USDC only/)).toBeTruthy();
  });
});
