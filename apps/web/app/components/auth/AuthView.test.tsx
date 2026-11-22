import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { privyLogout } from '../../../lib/privy';
import { siweLogin, verifyMfa, type Session } from '../../../lib/session';
import { readWalletBrands } from '../../../lib/walletBrand';
import AuthView from './AuthView';
import { PrivyLoginContext, type PrivyLogin } from './PrivyLoginGate';

const w = vi.hoisted(() => ({ connectors: [] as { id: string; name: string }[], connectAsync: vi.fn() }));

vi.mock('@privy-io/react-auth', () => ({}));
vi.mock('wagmi', () => ({
  useAccount: () => ({}),
  useConnect: () => ({ connectAsync: w.connectAsync, connectors: w.connectors }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113 } }));
vi.mock('../../../lib/privy', async (orig) => ({ ...(await orig<typeof import('../../../lib/privy')>()), privyLogout: vi.fn() }));
vi.mock('../wallet/WalletOnlyView', () => ({ default: () => <div>wallet-only</div> }));
vi.mock('../../../lib/session', async () => ({
  ...(await vi.importActual<typeof import('../../../lib/session')>('../../../lib/session')),
  siweLogin: vi.fn(),
  verifyMfa: vi.fn(),
}));

const renderWith = (status: PrivyLogin['status'], onBack = vi.fn()) => {
  const login = { status } as PrivyLogin;
  const view = render(
    <PrivyLoginContext.Provider value={login}>
      <AuthView lang="EN" onBack={onBack} />
    </PrivyLoginContext.Provider>,
  );
  return { onBack, backdrop: view.container.firstElementChild as HTMLElement };
};

describe('AuthView closing', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  // M2: on a shared computer the next person could reopen the modal and land in
  // WalletOnlyView with Export key, so closing it ends the Privy session.
  it.each([
    ['Esc', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['X', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['backdrop', (b: HTMLElement) => fireEvent.click(b)],
  ])('restricted: %s logs out of Privy, then goes back', (_, close) => {
    const { onBack, backdrop } = renderWith('restricted');
    close(backdrop);
    expect(privyLogout).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('idle: closing keeps the Privy session', () => {
    const { onBack } = renderWith('idle');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(privyLogout).not.toHaveBeenCalled();
  });
});

describe('AuthView captcha reload', () => {
  afterEach(cleanup);
  const renderLogin = (login: Partial<PrivyLogin> | null) =>
    render(
      <PrivyLoginContext.Provider value={login as PrivyLogin | null}>
        <AuthView lang="EN" onBack={vi.fn()} />
      </PrivyLoginContext.Provider>,
    );
  const failed = { status: 'idle' as const, ready: true, error: 'We could not confirm you are human.' };

  it('offers a reload once the automatic ones are used up', () => {
    const reloadCaptcha = vi.fn();
    renderLogin({ ...failed, captchaStuck: true, reloadCaptcha });
    fireEvent.click(screen.getByRole('button', { name: 'Reload verification' }));
    expect(reloadCaptcha).toHaveBeenCalledTimes(1);
  });

  it('has no reload button while retries remain', () => {
    renderLogin({ ...failed, captchaStuck: false, reloadCaptcha: vi.fn() });
    expect(screen.queryByRole('button', { name: 'Reload verification' })).toBeNull();
  });

  it('has no reload button when Privy is off', () => {
    renderLogin(null);
    expect(screen.queryByRole('button', { name: 'Reload verification' })).toBeNull();
  });
});

describe('AuthView wallet sign-in', () => {
  it('does not issue another connection on repeated clicks while the first prompt is pending',async()=>{
    let resolve!:(value:unknown)=>void;
    w.connectAsync.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    vi.mocked(siweLogin).mockResolvedValue({session:{accountId:'real',displayName:'User',email:'',roles:['CLIENT'],wallets:[],createdAt:0}});
    render(<AuthView lang="EN" onBack={vi.fn()}/>);
    const button=screen.getByRole('button',{name:/MetaMask/});
    act(()=>{fireEvent.click(button);fireEvent.click(button);});
    expect(w.connectAsync).toHaveBeenCalledTimes(1);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await act(async()=>resolve({accounts:['0xabc0000000000000000000000000000000000001'],chainId:43113}));
    // ADR-028: the wallet software is sent so every device shows its icon.
    await waitFor(()=>expect(siweLogin).toHaveBeenCalledWith('0xabc0000000000000000000000000000000000001',43113,expect.any(Function),'metamask'));
  });
  it('does not reopen a permission prompt when the modal is remounted before the first request finishes',async()=>{
    let resolve!:(value:unknown)=>void;
    w.connectAsync.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    vi.mocked(siweLogin).mockResolvedValue({session:{accountId:'real',displayName:'User',email:'',roles:['CLIENT'],wallets:[],createdAt:0}});
    const first=render(<AuthView lang="EN" onBack={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button',{name:/MetaMask/}));first.unmount();
    render(<AuthView lang="EN" onBack={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button',{name:/MetaMask/}));
    expect((await screen.findByRole('alert')).textContent).toContain('already pending');
    expect(w.connectAsync).toHaveBeenCalledTimes(1);
    await act(async()=>resolve({accounts:['0xabc0000000000000000000000000000000000001'],chainId:43113}));
    fireEvent.click(screen.getByRole('button',{name:/MetaMask/}));
    await waitFor(()=>expect(w.connectAsync).toHaveBeenCalledTimes(2));
  });
  it('shows how to resolve a request already pending in the extension without retrying automatically',async()=>{
    w.connectAsync.mockRejectedValueOnce(Object.assign(new Error('wagmi connect failed'),{cause:{code:-32002}}));
    render(<AuthView lang="EN" onBack={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button',{name:/MetaMask/}));
    expect((await screen.findByRole('alert')).textContent).toContain('approve or reject the previous request');
    expect(w.connectAsync).toHaveBeenCalledTimes(1);expect(siweLogin).not.toHaveBeenCalled();
    expect(readWalletBrands('real')).toEqual({});
  });
  it('does not remember a brand when the server rejects the signed wallet login',async()=>{
    vi.mocked(siweLogin).mockRejectedValueOnce(new Error('Login rejected'));
    render(<AuthView lang="EN" onBack={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button',{name:/MetaMask/}));
    await screen.findByRole('alert');
    expect(readWalletBrands('real')).toEqual({});
  });
  it('replaces Install with Detected when OKX injects after installation, without reloading', async () => {
    vi.useFakeTimers();
    w.connectors.splice(0,w.connectors.length,{id:'prova-okx',name:'OKX Wallet'});
    const done=vi.fn();
    vi.mocked(siweLogin).mockResolvedValue({session:{accountId:'okx',email:'',displayName:'OKX User',roles:['CLIENT'],wallets:[],createdAt:0}});
    const descriptor=Object.getOwnPropertyDescriptor(window,'okxwallet');
    try {
      render(<AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={done}/>);
      fireEvent.click(screen.getByRole('link',{name:/OKX Wallet/}));
      expect(screen.getByRole('status').textContent).toContain('Waiting for OKX Wallet');
      Object.defineProperty(window,'okxwallet',{configurable:true,value:{request:vi.fn()}});
      act(()=>vi.advanceTimersByTime(1000));
      const connect=screen.getByRole('button',{name:/OKX Wallet.*Detected/});
      expect(screen.queryByRole('link',{name:/OKX Wallet/})).toBeNull();
      await act(async()=>{fireEvent.click(connect);});
      expect(done).toHaveBeenCalledTimes(1);
      expect(w.connectAsync).toHaveBeenCalledWith({connector:expect.objectContaining({id:'prova-okx'}),chainId:43113});
    } finally {
      if(descriptor)Object.defineProperty(window,'okxwallet',descriptor);else Reflect.deleteProperty(window,'okxwallet');
      cleanup();vi.useRealTimers();
    }
  });
  it.each([['com.okex.wallet', 'OKX Wallet'], ['app.core.extension', 'Core']])('connects and signs with the selected %s provider', async (id, name) => {
    w.connectors.splice(0, w.connectors.length, { id, name });
    vi.mocked(siweLogin).mockResolvedValue({ session: { accountId: 'real', displayName: name, email: '', roles: ['CLIENT'], wallets: [], createdAt: 0 } });
    const done = vi.fn();
    render(<AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={done} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(w.connectAsync).toHaveBeenCalledWith({ connector: expect.objectContaining({ id }), chainId: 43113 });
    expect(readWalletBrands('real')).toEqual({ '0xabc0000000000000000000000000000000000001': id === 'com.okex.wallet' ? 'okx' : 'core' });
  });
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    w.connectors.splice(0, w.connectors.length, { id: 'io.metamask', name: 'MetaMask' });
    w.connectAsync.mockResolvedValue({ accounts: ['0xabc0000000000000000000000000000000000001'], chainId: 43113 });
  });
  afterEach(() => {
    cleanup();
    w.connectors.splice(0, w.connectors.length);
  });

  it('asks a TOTP-enabled account for its code and verifies with the wallet MFA token', async () => {
    const session = { accountId: 'acc-1', email: '', displayName: 'Ann', roles: ['CLIENT'], wallets: [], createdAt: 0 } as Session;
    vi.mocked(siweLogin).mockResolvedValue({ mfaToken: 'mfa-wallet' });
    vi.mocked(verifyMfa).mockResolvedValue(session);
    const onAuthSuccess = vi.fn();
    render(
      <PrivyLoginContext.Provider value={{ status: 'idle' } as PrivyLogin}>
        <AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={onAuthSuccess} />
      </PrivyLoginContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    const input = await screen.findByLabelText('Verification code');
    expect(onAuthSuccess).not.toHaveBeenCalled();
    expect(readWalletBrands('acc-1')).toEqual({});
    vi.mocked(verifyMfa).mockRejectedValueOnce(new Error('Incorrect code'));
    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByRole('alert');
    expect(readWalletBrands('acc-1')).toEqual({});
    expect(onAuthSuccess).not.toHaveBeenCalled();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(verifyMfa).toHaveBeenCalledWith('mfa-wallet', '123456'));
    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledTimes(1));
    expect(readWalletBrands('acc-1')).toEqual({ '0xabc0000000000000000000000000000000000001': 'metamask' });
  });

  it('signs in directly when the account has no TOTP', async () => {
    const session = { accountId: 'acc-1', email: '', displayName: 'Ann', roles: ['CLIENT'], wallets: [], createdAt: 0 } as Session;
    vi.mocked(siweLogin).mockResolvedValue({ session });
    const onAuthSuccess = vi.fn();
    render(
      <PrivyLoginContext.Provider value={{ status: 'idle' } as PrivyLogin}>
        <AuthView lang="EN" onBack={vi.fn()} onAuthSuccess={onAuthSuccess} />
      </PrivyLoginContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledTimes(1));
    expect(readWalletBrands('acc-1')).toEqual({ '0xabc0000000000000000000000000000000000001': 'metamask' });
    expect(screen.queryByLabelText('Verification code')).toBeNull();
    expect(verifyMfa).not.toHaveBeenCalled();
  });
});

describe('AuthView wallet being installed (ADR-029)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    w.connectors.splice(0, w.connectors.length);
    window.history.replaceState(null, '', '/?v=pricing');
  });
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('guides in three steps with one same-tab reload back to this page, instead of a new tab', () => {
    render(<AuthView lang="EN" onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('link', { name: /OKX Wallet/ }));
    const guide = screen.getByRole('status');
    expect(guide.textContent).toContain('Waiting for OKX Wallet');
    expect(guide.querySelectorAll('li')).toHaveLength(3);
    const links = guide.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Reload to detect the wallet');
    expect(links[0].getAttribute('target')).toBeNull();
    const target = new URL(links[0].getAttribute('href')!);
    expect(target.searchParams.get('v')).toBe('pricing'); // the page the user was on, not a login page
    expect(target.searchParams.get('wallet')).toBe('okx');
    expect(screen.queryByText(/new Prova tab/)).toBeNull();
  });

  it('comes back from the reload waiting for that wallet and drops the request from the URL', () => {
    window.history.replaceState(null, '', '/?v=pricing&wallet=core');
    render(<AuthView lang="EN" onBack={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('Waiting for Core');
    expect(window.location.search).toBe('?v=pricing');
  });
});

describe('AuthView across the two domains (ADR-039)', () => {
  const metamask = { id: 'io.metamask', name: 'MetaMask' };
  const privyLogin = (ready = true) => ({
    ready, status: 'idle',
    loginWithGoogle: vi.fn().mockResolvedValue(undefined),
    loginWithGithub: vi.fn().mockResolvedValue(undefined),
    sendEmailCode: vi.fn().mockResolvedValue(undefined),
  }) as unknown as PrivyLogin;
  const renderAuth = (privy: PrivyLogin, props: Partial<React.ComponentProps<typeof AuthView>>) =>
    render(<PrivyLoginContext.Provider value={privy}><AuthView lang="EN" onBack={vi.fn()} {...props} /></PrivyLoginContext.Provider>);
  beforeEach(() => { vi.clearAllMocks(); w.connectors.splice(0, w.connectors.length, metamask); });
  afterEach(cleanup);

  it('landing: the picked method is handed over instead of starting here', async () => {
    const privy = privyLogin();
    const onHandoff = vi.fn().mockReturnValue(true);
    renderAuth(privy, { onHandoff });
    fireEvent.click(screen.getByRole('button', { name: /Google/ }));
    await waitFor(() => expect(onHandoff).toHaveBeenCalledWith({ method: 'google' }));
    fireEvent.click(screen.getByRole('button', { name: /MetaMask/ }));
    await waitFor(() => expect(onHandoff).toHaveBeenCalledWith({ method: 'metamask' }));
    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    fireEvent.change(screen.getByPlaceholderText('email@example.com'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send login code' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid email'); // checked before leaving
    fireEvent.change(screen.getByPlaceholderText('email@example.com'), { target: { value: 'me@x.vn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send login code' }));
    await waitFor(() => expect(onHandoff).toHaveBeenCalledWith({ method: 'email', email: 'me@x.vn' }));
    expect(privy.loginWithGoogle).not.toHaveBeenCalled();
    expect(privy.sendEmailCode).not.toHaveBeenCalled();
    expect(w.connectAsync).not.toHaveBeenCalled();
  });

  it('workspace: a handed-over Google sign-in waits for the SDK, then starts once', async () => {
    const notReady = privyLogin(false);
    const view = renderAuth(notReady, { autoStart: { method: 'google' } });
    expect(notReady.loginWithGoogle).not.toHaveBeenCalled();
    const ready = privyLogin(true);
    view.rerender(<PrivyLoginContext.Provider value={ready}><AuthView lang="EN" onBack={vi.fn()} autoStart={{ method: 'google' }} /></PrivyLoginContext.Provider>);
    await waitFor(() => expect(ready.loginWithGoogle).toHaveBeenCalledTimes(1));
    view.rerender(<PrivyLoginContext.Provider value={{ ...ready }}><AuthView lang="EN" onBack={vi.fn()} autoStart={{ method: 'google' }} /></PrivyLoginContext.Provider>);
    expect(ready.loginWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('Privy sign-in buttons stay disabled until the SDK is ready (it mounts with the modal, ADR-056)', () => {
    const view = renderAuth(privyLogin(false), {});
    const google = () => screen.getByRole('button', { name: /Google/ }) as HTMLButtonElement;
    expect(google().disabled).toBe(true);
    expect((screen.getByRole('button', { name: /GitHub/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    expect((screen.getByRole('button', { name: 'Send login code' }) as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<PrivyLoginContext.Provider value={privyLogin(true)}><AuthView lang="EN" onBack={vi.fn()} /></PrivyLoginContext.Provider>);
    expect((screen.getByRole('button', { name: 'Send login code' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('workspace: a handed-over email gets its code sent and the code step shown', async () => {
    const privy = privyLogin();
    renderAuth(privy, { autoStart: { method: 'email', email: 'me@x.vn' } });
    await waitFor(() => expect(privy.sendEmailCode).toHaveBeenCalledWith('me@x.vn'));
    expect(await screen.findByLabelText('Verification code')).toBeTruthy();
  });

  it('workspace: a handed-over wallet connects once its connector is there', async () => {
    w.connectAsync.mockReturnValue(new Promise(() => {}));
    renderAuth(privyLogin(), { autoStart: { method: 'metamask' } });
    await waitFor(() => expect(w.connectAsync).toHaveBeenCalledTimes(1));
  });
});
