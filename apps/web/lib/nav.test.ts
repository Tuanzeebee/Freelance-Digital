import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import { landingRedirect, loginHandoffUrl, readLoginHandoff, readNav, requestOpen, useOpenRequests, workspaceHint, workspaceRedirect, writeNav } from './nav';

describe('login handoff (method picked on the landing domain starts on the workspace, ADR-039)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));
  const app = 'https://provaspace.app';
  it('TestLoginHandoffUrl_LandingOrigin_CarriesMethodAndEmailInFragment', () => {
    expect(loginHandoffUrl(app, 'https://provaspace.me', { method: 'google' })).toBe('https://provaspace.app/?v=dashboard&login=google');
    expect(loginHandoffUrl(app, 'https://provaspace.me', { method: 'email', email: 'a+b@x.vn' }))
      .toBe('https://provaspace.app/?v=dashboard&login=email#email=a%2Bb%40x.vn');
  });
  it('TestLoginHandoffUrl_WorkspaceOriginOrUnset_SignsInHere', () => {
    expect(loginHandoffUrl(app, app, { method: 'metamask' })).toBeNull();
    expect(loginHandoffUrl(undefined, 'http://localhost:3000', { method: 'github' })).toBeNull();
  });
  it('TestReadLoginHandoff_RoundTrip_ConsumesTheUrl', () => {
    const url = new URL(loginHandoffUrl(app, 'https://provaspace.me', { method: 'email', email: 'a+b@x.vn' })!);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    expect(readLoginHandoff()).toEqual({ method: 'email', email: 'a+b@x.vn' });
    expect(window.location.search).toBe('?v=dashboard');
    expect(window.location.hash).toBe('');
    expect(readLoginHandoff()).toBeNull();
  });
  it('TestReadLoginHandoff_UnknownMethodOrEmailWithoutAddress_Ignored', () => {
    window.history.replaceState(null, '', '/?login=phantom');
    expect(readLoginHandoff()).toBeNull();
    expect(window.location.search).toBe('');
    window.history.replaceState(null, '', '/?login=email');
    expect(readLoginHandoff()).toBeNull();
    window.history.replaceState(null, '', '/?login=okx');
    expect(readLoginHandoff()).toEqual({ method: 'okx' });
  });
});

describe('landingRedirect + workspaceHint (workspace domain hands Home/logout back, ADR-039)', () => {
  afterEach(() => { window.history.replaceState(null, '', '/'); localStorage.clear(); });
  it('TestLandingRedirect_WorkspaceOrigin_GoesToLandingWithHint', () => {
    expect(landingRedirect('https://provaspace.me', 'https://provaspace.app', true)).toBe('https://provaspace.me/?ws=1');
    expect(landingRedirect('https://provaspace.me/', 'https://provaspace.app', false)).toBe('https://provaspace.me/?ws=0');
  });
  it('TestLandingRedirect_LandingOriginOrUnset_Stays', () => {
    expect(landingRedirect('https://provaspace.me', 'https://provaspace.me', true)).toBeNull();
    expect(landingRedirect(undefined, 'http://localhost:3000', true)).toBeNull();
  });
  it('TestWorkspaceHint_WsParam_RememberedThenCleared', () => {
    window.history.replaceState(null, '', '/?ws=1&x=2');
    expect(workspaceHint()).toBe(true);
    expect(window.location.search).toBe('?x=2');
    expect(workspaceHint()).toBe(true); // a reload without the param keeps it
    window.history.replaceState(null, '', '/?ws=0');
    expect(workspaceHint()).toBe(false);
    expect(window.location.search).toBe('');
  });
});

describe('workspaceRedirect (landing domain hands sign-in to the workspace, ADR-039)', () => {
  const app = 'https://provaspace.app';
  it('TestWorkspaceRedirect_LandingOrigin_GoesToWorkspace', () => {
    expect(workspaceRedirect(app, 'https://provaspace.me', true)).toBe('https://provaspace.app/?v=dashboard');
  });
  it('TestWorkspaceRedirect_WorkspaceOriginOrPublicScreen_Stays', () => {
    expect(workspaceRedirect(app, 'https://provaspace.app', true)).toBeNull();
    expect(workspaceRedirect(`${app}/`, 'https://provaspace.app', true)).toBeNull();
    expect(workspaceRedirect(app, 'https://provaspace.me', false)).toBeNull();
  });
  it('TestWorkspaceRedirect_Unset_StaysOnOneOrigin', () => {
    expect(workspaceRedirect(undefined, 'http://localhost:3000', true)).toBeNull();
    expect(workspaceRedirect('', 'http://localhost:3000', true)).toBeNull();
  });
});

describe('nav (screen mirrored in the URL so a reload lands on it)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('TestNav_AdminUserDetail_RoundTripsTheUser', () => {
    writeNav({ v: 'admin', tab: 'admin-user', user: 'u-1' });
    expect(readNav()).toEqual({ v: 'admin', tab: 'admin-user', user: 'u-1' });
  });

  it('round-trips the screen through the query string', () => {
    writeNav({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
    expect(window.location.search).toBe('?v=dashboard&role=client&tab=apply-job&job=j-1');
    expect(readNav()).toEqual({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
  });

  it('carries the open contract and its tab (a reload stays on the task board)', () => {
    writeNav({ tab: 'contracts', contract: 'k-1', ctab: 'board' });
    expect(window.location.search).toBe('?tab=contracts&contract=k-1&ctab=board');
    expect(readNav()).toEqual({ tab: 'contracts', contract: 'k-1', ctab: 'board' });
    writeNav({ contract: '', ctab: '' });
    expect(readNav()).toEqual({ tab: 'contracts' });
  });
  it('preserves a conversation opened from the notification bell across reload', () => {
    writeNav({tab:'messages',conversation:'c-1'});
    expect(readNav()).toEqual({tab:'messages',conversation:'c-1'});
    writeNav({tab:'profile',conversation:''});expect(readNav()).toEqual({tab:'profile'});
  });

  it('merges a patch, and an empty value removes the key', () => {
    writeNav({ v: 'dashboard', role: 'client', tab: 'apply-job', job: 'j-1' });
    writeNav({ tab: 'manage-jobs', job: '' });
    expect(readNav()).toEqual({ v: 'dashboard', role: 'client', tab: 'manage-jobs' });
    writeNav({ v: '', role: '', tab: '' });
    expect(window.location.search).toBe('');
  });

  // Each test waits a task first: writes in one task share one history entry.
  const nextTask = () => new Promise((r) => setTimeout(r, 0));

  it('TestWriteNav_NewScreen_PushesOneEntryAndKeepsUnrelatedParams', async () => {
    await nextTask();
    window.history.replaceState(null, '', '/?ref=mail');
    const before = window.history.length;
    writeNav({ v: 'pricing' });
    expect(window.location.search).toBe('?ref=mail&v=pricing');
    expect(window.history.length).toBe(before + 1);
  });

  it('TestWriteNav_OneNavigation_IsOneBackStep', async () => {
    await nextTask();
    const before = window.history.length;
    writeNav({ role: 'client', tab: 'spending' }); // the dashboard's write
    writeNav({ v: 'dashboard' }); // then ClientLayout's, same task
    expect(window.history.length).toBe(before + 1);
    expect(readNav()).toEqual({ v: 'dashboard', role: 'client', tab: 'spending' });
    await nextTask();
    writeNav({ tab: 'wallet' });
    expect(window.history.length).toBe(before + 2);
  });

  it('TestWriteNav_FixUpOrSameScreen_ReplacesTheEntry', async () => {
    await nextTask();
    writeNav({ tab: 'messages', conversation: 'c-1' });
    await nextTask();
    const before = window.history.length;
    writeNav({ cctx: 'job:j-1' }); // refines the open conversation
    writeNav({ tab: 'manage-jobs', conversation: '' }, { replace: true }); // a stale link falling back
    expect(window.history.length).toBe(before);
    expect(readNav()).toEqual({ tab: 'manage-jobs', cctx: 'job:j-1' });
  });
});

describe('open requests (the header bell asks the dashboard to open a screen)', () => {
  it('reaches every mounted listener, and none after unmount', () => {
    const seen = vi.fn();
    const { unmount } = renderHook(() => useOpenRequests(seen));
    requestOpen({ role: 'client', tab: 'job-applicants', jobId: 'J' });
    expect(seen).toHaveBeenCalledWith({ role: 'client', tab: 'job-applicants', jobId: 'J' });
    unmount();
    requestOpen({ tab: 'settings' });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
