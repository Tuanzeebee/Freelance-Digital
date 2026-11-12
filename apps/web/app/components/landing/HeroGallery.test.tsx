import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import HeroGallery from './HeroGallery';

const m = vi.hoisted(() => ({ resize: vi.fn(), render: vi.fn(), dispose: vi.fn(), create: vi.fn(), prepare: vi.fn(), to: vi.fn() }));
vi.mock('./hero-gallery-renderer', () => ({ createGalleryRenderer: m.create }));
vi.mock('@gsap/react', async () => {
  const { useLayoutEffect, useRef } = await import('react');
  return { useGSAP: (callback: () => void) => {
    const initial = useRef(callback);
    useLayoutEffect(() => initial.current(), []);
  } };
});
vi.mock('gsap', () => ({ gsap: {
  registerPlugin: vi.fn(), to: m.to,
  matchMedia: () => ({ add: (_queries: unknown, callback: (context: unknown) => void) => callback({ conditions: { desktop: true } }), revert: vi.fn() }),
} }));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

let media: Map<string, EventTarget & { matches: boolean }>;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
beforeEach(() => {
  vi.clearAllMocks();
  m.prepare.mockResolvedValue(undefined);
  m.create.mockReturnValue({ resize: m.resize, render: m.render, dispose: m.dispose, prepare: m.prepare });
  media = new Map(); frames = new Map(); nextFrame = 0;
  vi.stubGlobal('matchMedia', (query: string) => {
    if (!media.has(query)) media.set(query, Object.assign(new EventTarget(), { matches: false }));
    return media.get(query);
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const mount = () => render(<HeroGallery lang="VN" sectionRef={{ current: null }} />);
const ready = async () => waitFor(() => { act(flushFrames); expect(document.querySelector('[data-gallery-mode="webgl"]')).toBeTruthy(); });
const flushFrames = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((callback) => callback(0)); };

it('binds scroll on the first mount before React attaches the ancestor section ref', async () => {
  function Hero() {
    const sectionRef = React.useRef<HTMLElement>(null);
    return <section ref={sectionRef} data-testid="hero-section"><div><HeroGallery lang="VN" sectionRef={sectionRef} /></div></section>;
  }
  render(<Hero />); await ready();
  expect(m.to).toHaveBeenCalledOnce();
  const section = screen.getByTestId('hero-section');
  const [state, animation] = m.to.mock.calls[0];
  expect(animation.scrollTrigger.trigger).toBe(section);
  Object.defineProperty(section, 'offsetHeight', { value: 1480 });
  Object.defineProperty(section.firstElementChild, 'offsetHeight', { value: 778 });
  expect(animation.scrollTrigger.end()).toBe('+=702');
  m.render.mockClear(); state.progress = 0.5;
  act(() => { animation.onUpdate(); flushFrames(); });
  expect(m.render).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 0.5 }));
});
const preference = (query: string, matches: boolean) => act(() => {
  const entry = media.get(query)!; entry.matches = matches; entry.dispatchEvent(new Event('change'));
});

it('rebuilds at a breakpoint without losing the shared canvas context, and releases it on unmount', async () => {
  const view = mount(); await ready();
  preference('(max-width: 1023px)', true);
  await waitFor(() => expect(m.create).toHaveBeenCalledTimes(2));
  expect(m.dispose).toHaveBeenLastCalledWith(false);
  view.unmount();
  expect(m.dispose).toHaveBeenLastCalledWith(true);
});

it('keeps HTML artwork during shader preparation and safely abandons it on unmount', async () => {
  let finish!: () => void;
  m.prepare.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  const view = mount(); await waitFor(() => expect(m.prepare).toHaveBeenCalledOnce());
  act(flushFrames);
  expect(document.querySelector('[data-gallery-mode="loading"]')).toBeTruthy();
  expect(m.render).not.toHaveBeenCalled();
  view.unmount(); expect(m.dispose).toHaveBeenCalledWith(true);
  await act(async () => finish()); act(flushFrames);
  expect(m.render).not.toHaveBeenCalled();
});

it('disposes failed shader preparation and keeps the HTML fallback usable', async () => {
  m.prepare.mockRejectedValueOnce(new Error('Shader compilation unavailable'));
  mount();
  await waitFor(() => expect(document.querySelector('[data-gallery-mode="fallback"]')).toBeTruthy());
  expect(m.dispose).toHaveBeenCalledWith(false);
  expect(m.render).not.toHaveBeenCalled();
});

it('stops drawing after context loss, then rebuilds when the browser restores it', async () => {
  const view = mount(); await ready(); act(flushFrames);
  m.render.mockClear();
  const canvas = view.container.querySelector('canvas')!;
  act(() => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  expect(screen.getByRole('group', { name: 'Trưng bày Asset 3D tương tác' }).getAttribute('tabindex')).toBe('-1');
  act(() => window.dispatchEvent(new Event('resize'))); act(flushFrames);
  expect(m.render).not.toHaveBeenCalled();
  act(() => canvas.dispatchEvent(new Event('webglcontextrestored')));
  await ready();
  expect(m.create).toHaveBeenCalledTimes(2);
  act(flushFrames); expect(m.render).toHaveBeenCalled();
});

it('uses a static gallery for reduced motion and can resume the WebGL scene', async () => {
  mount(); await ready();
  preference('(prefers-reduced-motion: reduce)', true);
  expect(document.querySelector('[data-gallery-mode="static"]')).toBeTruthy();
  expect(m.dispose).toHaveBeenLastCalledWith(false);
  preference('(prefers-reduced-motion: reduce)', false);
  await ready(); expect(m.create).toHaveBeenCalledTimes(2);
});

it('keeps usable HTML artwork if the GPU fails on its first draw', async () => {
  m.render.mockImplementationOnce(() => { throw new Error('GPU unavailable'); });
  mount();
  await waitFor(() => { act(flushFrames); expect(document.querySelector('[data-gallery-mode="fallback"]')).toBeTruthy(); });
  expect(m.dispose).toHaveBeenCalledWith(false);
  expect(screen.getByRole('group', { name: 'Trưng bày Asset 3D tương tác' }).getAttribute('tabindex')).toBe('-1');
});

it('uses the latest visibility entry in a scroll/resize batch instead of freezing the gallery', async () => {
  let notify!: (entries: IntersectionObserverEntry[]) => void;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: IntersectionObserverEntry[]) => void) { notify = callback; }
    observe() {} disconnect() {}
  });
  const view = mount(); await ready(); m.render.mockClear();
  const element = view.container.querySelector('[data-gallery-mode]')!;
  act(() => notify([
    { target: element, time: 1, isIntersecting: false },
    { target: element, time: 2, isIntersecting: true },
  ] as IntersectionObserverEntry[]));
  act(flushFrames);
  expect(m.render).toHaveBeenCalled();
  m.render.mockClear();
  act(() => notify([
    { target: element, time: 3, isIntersecting: true },
    { target: element, time: 4, isIntersecting: false },
  ] as IntersectionObserverEntry[]));
  act(() => window.dispatchEvent(new Event('resize'))); act(flushFrames);
  expect(m.render).not.toHaveBeenCalled();
});
