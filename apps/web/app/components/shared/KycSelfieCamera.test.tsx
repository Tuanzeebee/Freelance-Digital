import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import KycSelfieCamera from './KycSelfieCamera';

const stopTrack = vi.fn();
const getUserMedia = vi.fn();

const camera = (name?: string) => {
  getUserMedia.mockReset();
  if (name) getUserMedia.mockRejectedValue(Object.assign(new Error(name), { name }));
  else getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
};

beforeEach(() => {
  stopTrack.mockClear();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 640 });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 480 });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = function toBlob(cb: BlobCallback) { cb(new Blob(['photo'], { type: 'image/jpeg' })); };
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mount = (onConfirm = vi.fn(async () => undefined)) => {
  render(<KycSelfieCamera lang="EN" code="ABC234" onConfirm={onConfirm} />);
  return onConfirm;
};

const readReminder = async () => {
  const button = await screen.findByRole('button', { name: /I understand/ });
  for (let second = 0; second < 5; second++) act(() => { vi.advanceTimersByTime(1000); });
  fireEvent.click(button);
};

describe('KYC selfie camera', () => {
  it('has no file picker, so an old photo cannot be used', () => {
    mount();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText('ABC234')).toBeTruthy();
  });

  it('takes a photo, lets the user check it, and releases the camera', async () => {
    camera();
    const onConfirm = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
    await readReminder();
    fireEvent.click(await screen.findByRole('button', { name: 'Take photo' }));
    expect(await screen.findByAltText('The photo you took')).toBeTruthy();
    expect(stopTrack).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use this photo' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.any(Blob)));
  });

  it('keeps the photo and shows why when sending fails', async () => {
    camera();
    mount(vi.fn(async () => { throw new Error('Link expired'); }));
    fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
    await readReminder();
    fireEvent.click(await screen.findByRole('button', { name: 'Take photo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Link expired');
    expect(screen.getByAltText('The photo you took')).toBeTruthy();
  });

  describe('the reminder before the photo', () => {
    it('blocks the shutter until it is confirmed', async () => {
      camera();
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog.textContent).toMatch(/real ID/);
      expect(dialog.textContent).toMatch(/ABC234/);
      const shutter = screen.getByRole('button', { name: 'Take photo', hidden: true }) as HTMLButtonElement;
      expect(shutter.disabled).toBe(true);
      await readReminder();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(shutter.disabled).toBe(false);
    });

    it('cannot be confirmed for 5 seconds', async () => {
      camera();
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
      const button = await screen.findByRole('button', { name: 'I understand (5s)' }) as HTMLButtonElement;
      for (let second = 0; second < 4; second++) act(() => { vi.advanceTimersByTime(1000); });
      expect(button.disabled).toBe(true);
      expect(button.textContent).toBe('I understand (1s)');
      fireEvent.click(button);
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(button.disabled).toBe(false);
      expect(button.textContent).toBe('I understand');
    });

    it('cannot be dismissed with Escape or outside the dialog', async () => {
      camera();
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.keyDown(dialog, { key: 'Escape' });
      fireEvent.click(dialog.parentElement as HTMLElement);
      expect(screen.getByRole('alertdialog')).toBeTruthy();
    });

    it('comes back on a retake', async () => {
      camera();
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
      await readReminder();
      fireEvent.click(await screen.findByRole('button', { name: 'Take photo' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Retake' }));
      expect(await screen.findByRole('alertdialog')).toBeTruthy();
      expect((screen.getByRole('button', { name: 'Take photo', hidden: true }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('does not appear when the camera cannot open', async () => {
      camera('NotAllowedError');
      mount();
      fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
      await screen.findByRole('alert');
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });

  it('explains a blocked camera, and a missing one', async () => {
    camera('NotAllowedError');
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/blocking the camera/);
    cleanup();
    camera('NotFoundError');
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No camera was found/);
  });

  it('explains a browser without camera access, as on plain HTTP', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Open camera' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/cannot open the camera/);
  });
});
