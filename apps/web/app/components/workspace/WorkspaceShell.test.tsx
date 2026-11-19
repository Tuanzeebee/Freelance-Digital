import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { List, Users } from 'lucide-react';

import WorkspaceShell from './WorkspaceShell';

afterEach(cleanup);

const groups = [
  { items: [{ id: 'a', label: 'Alpha', icon: List, badge: '3' }, { id: 'b', label: 'Beta', icon: Users }] },
  { title: 'MORE', items: [{ id: 'c', label: 'Gamma', icon: List }], tourId: 'sidebar-assets' },
];

function shell(active: string, onSelect = vi.fn()) {
  render(
    <WorkspaceShell page="admin/a" section="Prova Admin" breadcrumb={active} roleLabel="ADMIN" groups={groups}
      mobileTabs={[{ id: 'a', label: 'A', icon: List }]} isActive={(id) => id === active} onSelect={onSelect}
      headerRight={<span>net</span>}>
      <p>content</p>
    </WorkspaceShell>,
  );
  return onSelect;
}

describe('WorkspaceShell', () => {
  it('TestWorkspaceShell_RendersGroupsAndMarksTheActiveItem', () => {
    shell('b');
    const nav = screen.getByRole('complementary');
    expect(nav.querySelector('button.bg-brand-cobalt')?.textContent).toBe('Beta');
    expect(screen.getByText('MORE')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('content')).toBeTruthy();
    expect(screen.getByText('Prova Admin')).toBeTruthy();
    expect(screen.getByText('ADMIN')).toBeTruthy();
    expect(screen.getByText('net')).toBeTruthy();
    expect(document.querySelector('[data-workspace-page="admin/a"]')).toBeTruthy();
  });

  it('TestWorkspaceShell_ClickingAnItem_CallsOnSelect', () => {
    const onSelect = shell('a');
    fireEvent.click(screen.getByText('Gamma'));
    fireEvent.click(screen.getByText('A'));
    expect(onSelect.mock.calls).toEqual([['c'], ['a']]);
  });
  it('TestWorkspaceShell_HoverOrFocusOnAnItem_PrefetchesItsScreen', () => {
    const onPrefetch = vi.fn();
    render(
      <WorkspaceShell page="x/a" section="s" breadcrumb="a" roleLabel="r" groups={groups} mobileTabs={[]}
        isActive={() => false} onSelect={vi.fn()} onPrefetch={onPrefetch}>
        <p />
      </WorkspaceShell>,
    );
    fireEvent.pointerEnter(screen.getByText('Beta'));
    fireEvent.focus(screen.getByText('Gamma').closest('button')!);
    expect(onPrefetch.mock.calls).toEqual([['b'], ['c']]);
  });
  it('TestWorkspaceShell_TourTargets_SidebarAndGroup', () => {
    shell('a');
    const nav = screen.getByRole('complementary');
    expect(nav.getAttribute('data-tour')).toBe('sidebar');
    expect(nav.querySelector('[data-tour="sidebar-assets"]')?.textContent).toContain('Gamma');
  });
});
