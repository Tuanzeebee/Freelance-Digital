import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import KycPhotoViewer from './KycPhotoViewer';

const photos = [
  { side: 'front' as const, url: 'blob:front', title: 'Front' },
  { side: 'selfie' as const, url: 'blob:selfie', title: 'Selfie' },
  { side: 'back' as const, url: 'blob:back', title: 'Back' },
];

afterEach(cleanup);

const mount = (start: 'front' | 'selfie' | 'back' = 'front') => {
  const onClose = vi.fn();
  render(<KycPhotoViewer photos={photos} start={start} lang="EN" onClose={onClose} />);
  return onClose;
};
const image = () => screen.getByRole('img') as HTMLImageElement;
const percent = () => screen.getByText(/^\d+%$/).textContent;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
// jsdom's pointer events carry no coordinates, so these are mouse events under the pointer event names.
const pointer = (type: string, clientX: number, clientY: number) => fireEvent(image().parentElement as HTMLElement, new MouseEvent(type, { clientX, clientY, bubbles: true }));
const dragBy = (x: number, y: number) => {
  pointer('pointerdown', 10, 10);
  pointer('pointermove', 10 + x, 10 + y);
  pointer('pointerup', 10 + x, 10 + y);
};

describe('KycPhotoViewer', () => {
  it('opens on the photo that was clicked', () => {
    mount('selfie');
    expect(screen.getByRole('dialog', { name: 'Selfie' })).toBeTruthy();
    expect(image().src).toBe('blob:selfie');
    expect(percent()).toBe('100%');
  });

  it('zooms in and out within limits', () => {
    mount();
    expect(button('Zoom out').disabled).toBe(true);
    fireEvent.click(button('Zoom in'));
    expect(percent()).toBe('150%');
    expect(image().style.transform).toContain('scale(1.5)');
    for (let step = 0; step < 20; step++) fireEvent.click(button('Zoom in'));
    expect(percent()).toBe('600%');
    expect(button('Zoom in').disabled).toBe(true);
    fireEvent.click(button('Zoom out'));
    expect(percent()).toBe('550%');
  });

  it('zooms with the mouse wheel and keeps the page from scrolling', () => {
    mount();
    const stage = image().parentElement as HTMLElement;
    const up = new WheelEvent('wheel', { deltaY: -100, cancelable: true, bubbles: true });
    fireEvent(stage, up);
    expect(percent()).toBe('150%');
    expect(up.defaultPrevented).toBe(true);
    fireEvent(stage, new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true }));
    expect(percent()).toBe('100%');
  });

  it('moves a zoomed photo by dragging, but not one at full view', () => {
    mount();
    dragBy(50, 50);
    expect(image().style.transform).toContain('translate(0px, 0px)');
    fireEvent.click(button('Zoom in'));
    dragBy(50, 30);
    expect(image().style.transform).toContain('translate(50px, 30px)');
    pointer('pointermove', 300, 300);
    expect(image().style.transform).toContain('translate(50px, 30px)');
  });

  it('resets the zoom and the position', () => {
    mount();
    fireEvent.click(button('Zoom in'));
    dragBy(20, 20);
    expect(image().style.transform).toContain('translate(20px, 20px)');
    fireEvent.click(button('Reset'));
    expect(percent()).toBe('100%');
    expect(image().style.transform).toContain('translate(0px, 0px)');
  });

  it('centers the photo again when zoomed fully out', () => {
    mount();
    fireEvent.click(button('Zoom in'));
    dragBy(20, 20);
    fireEvent.click(button('Zoom out'));
    expect(image().style.transform).toContain('translate(0px, 0px)');
  });

  it('turns to the other photos, wraps around and starts unzoomed', () => {
    mount();
    fireEvent.click(button('Zoom in'));
    fireEvent.click(button('Next photo'));
    expect(image().src).toBe('blob:selfie');
    expect(percent()).toBe('100%');
    fireEvent.click(button('Previous photo'));
    fireEvent.click(button('Previous photo'));
    expect(image().src).toBe('blob:back');
  });

  it('rotates a quarter turn each way, also from the keyboard', () => {
    mount();
    fireEvent.click(button('Rotate right'));
    expect(image().style.transform).toContain('rotate(90deg)');
    fireEvent.click(button('Rotate left'));
    fireEvent.click(button('Rotate left'));
    expect(image().style.transform).toContain('rotate(270deg)');
    fireEvent.keyDown(window, { key: 'r' });
    expect(image().style.transform).toContain('rotate(0deg)');
  });

  it('keeps each photo at its own angle while turning between them', () => {
    mount();
    fireEvent.click(button('Rotate right'));
    fireEvent.click(button('Next photo'));
    expect(image().style.transform).toContain('rotate(0deg)');
    fireEvent.click(button('Previous photo'));
    expect(image().style.transform).toContain('rotate(90deg)');
  });

  it('resets the angle of the photo on screen only', () => {
    mount();
    fireEvent.click(button('Rotate right'));
    fireEvent.click(button('Next photo'));
    fireEvent.click(button('Rotate right'));
    fireEvent.click(button('Reset'));
    expect(image().style.transform).toContain('rotate(0deg)');
    fireEvent.click(button('Previous photo'));
    expect(image().style.transform).toContain('rotate(90deg)');
  });

  it('shrinks a sideways photo to stay inside the stage, and restores it', () => {
    mount();
    const stage = image().parentElement as HTMLElement;
    Object.defineProperty(stage, 'clientWidth', { value: 1000 });
    Object.defineProperty(stage, 'clientHeight', { value: 600 });
    Object.defineProperty(image(), 'offsetWidth', { value: 800 });
    Object.defineProperty(image(), 'offsetHeight', { value: 600 });
    fireEvent.click(button('Rotate right'));
    expect(image().style.transform).toContain('scale(0.75)');
    fireEvent.click(button('Zoom in'));
    expect(image().style.transform).toContain('scale(1.125)');
    expect(percent()).toBe('150%');
    fireEvent.click(button('Rotate right'));
    expect(image().style.transform).toContain('scale(1.5)');
  });

  it('never enlarges a sideways photo just to fill the stage', () => {
    mount();
    const stage = image().parentElement as HTMLElement;
    Object.defineProperty(stage, 'clientWidth', { value: 1000 });
    Object.defineProperty(stage, 'clientHeight', { value: 900 });
    Object.defineProperty(image(), 'offsetWidth', { value: 300 });
    Object.defineProperty(image(), 'offsetHeight', { value: 400 });
    fireEvent.click(button('Rotate right'));
    expect(image().style.transform).toContain('scale(1)');
  });

  it('hides the arrows for a single photo', () => {
    render(<KycPhotoViewer photos={[photos[0]]} start="front" lang="EN" onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
  });

  it('works from the keyboard', () => {
    const onClose = mount();
    fireEvent.keyDown(window, { key: '+' });
    expect(percent()).toBe('150%');
    fireEvent.keyDown(window, { key: '-' });
    expect(percent()).toBe('100%');
    fireEvent.keyDown(window, { key: '=' });
    fireEvent.keyDown(window, { key: '0' });
    expect(percent()).toBe('100%');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(image().src).toBe('blob:selfie');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(image().src).toBe('blob:front');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('closes with its button and gives focus back', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<KycPhotoViewer photos={photos} start="front" lang="EN" onClose={onClose} />);
    expect(document.activeElement).toBe(button('Close'));
    fireEvent.click(button('Close'));
    expect(onClose).toHaveBeenCalled();
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('speaks Vietnamese', () => {
    render(<KycPhotoViewer photos={photos} start="front" lang="VN" onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Phóng to' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thu nhỏ' })).toBeTruthy();
  });
});
