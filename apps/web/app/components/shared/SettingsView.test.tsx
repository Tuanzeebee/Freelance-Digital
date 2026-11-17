import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('@/lib/privy', () => ({ PRIVY_ENABLED: false }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ toursSeen: ['main'] }) }));
vi.mock('../tour/TourProvider', () => ({ useTour: () => ({ start: h.start, active: null }) }));

import SettingsView from './SettingsView';

afterEach(() => { cleanup(); h.start.mockReset(); });

describe('SettingsView product tours (ADR-052)', () => {
  it('TestSettingsView_Guide_ListsToursAndReplaysMain', () => {
    const open = vi.fn();
    render(<SettingsView lang="VN" role="client" onOpenScreen={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hướng dẫn sử dụng' }));
    const row = screen.getByText('Làm quen với workspace').closest('li')!;
    expect(row.textContent).toContain('Đã xem');
    fireEvent.click(row.querySelector('button')!);
    expect(h.start).toHaveBeenCalledWith('main');
    expect(open).not.toHaveBeenCalled(); // the main tour runs where you are
  });

  it('TestSettingsView_NoRole_HasNoGuideTab', () => {
    render(<SettingsView lang="EN" />);
    expect(screen.queryByRole('button', { name: 'Product tours' })).toBeNull();
  });
});
