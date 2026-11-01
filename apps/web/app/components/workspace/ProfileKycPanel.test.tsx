import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfileKycPanel from './ProfileKycPanel';
import { api, ApiError } from '../../../lib/api';
import { checkPhoto, PhotoCheck } from '../../../lib/kycImage';

vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'acc' }) }));
vi.mock('../../../lib/kyc', async original => ({
  ...await original<typeof import('../../../lib/kyc')>(),
  prepareKycImage: vi.fn(async (f: File) => new Blob([f.name], { type: 'image/jpeg' })),
}));
vi.mock('../../../lib/kycImage', async original => ({ ...await original<typeof import('../../../lib/kycImage')>(), checkPhoto: vi.fn() }));
vi.mock('../shared/KycSelfieCamera', () => ({
  default: ({ code, onConfirm }: { code: string; onConfirm: (b: Blob) => Promise<void> }) => <button onClick={() => void onConfirm(new Blob(['selfie']))}>camera {code}</button>,
}));

const CARD = { number: '079203001234', name: 'Nguyễn Văn An', dob: '1999-02-01' };
const CHALLENGE = { challenge_id: 'ch-1', code: 'ABC234', expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), handoff_url: 'https://prova.test/kyc-selfie#t', qr_png_base64: 'iVBOR' };

let current: object | null;
let captured: boolean;
let submitted: FormData | undefined;
let submitError: ApiError | undefined;

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ProfileKycPanel lang="EN" />
  </QueryClientProvider>,
);
const photo = (label: string) => fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(['x'], `${label}.jpg`, { type: 'image/jpeg' })] } });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
const continueButton = () => screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
const checksDone = (n: number) => waitFor(() => expect(checkPhoto).toHaveBeenCalledTimes(n));
const pass = (result: Partial<PhotoCheck> = {}) => vi.mocked(checkPhoto).mockResolvedValue({ blurry: false, ...result });

const toDetails = async (doc: RegExp = /Citizen ID/) => {
  fireEvent.click(await screen.findByRole('radio', { name: doc }));
  next();
  fireEvent.change(screen.getByLabelText('Name on the document'), { target: { value: 'Nguyễn Văn An' } });
  fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '01/02/1999' } });
  fireEvent.change(screen.getByLabelText('Document number'), { target: { value: CARD.number } });
  fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '01/02/2039' } });
  next();
};
const toSelfie = async () => {
  pass({ card: CARD });
  await toDetails();
  photo('Front side');
  photo('Back side');
  await checksDone(2);
  await waitFor(() => expect(continueButton().disabled).toBe(false));
  next();
};

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(checkPhoto).mockReset();
  current = null;
  captured = false;
  submitted = undefined;
  submitError = undefined;
  vi.mocked(api).mockImplementation((async (path: string, opts?: { body?: unknown }) => {
    if (path === '/profiles/me/kyc/challenge') return CHALLENGE;
    if (path === '/profiles/me/kyc/challenge/ch-1') return { code: 'ABC234', captured, expires_at: CHALLENGE.expires_at };
    if (path.endsWith('/selfie')) return { captured: true };
    if (opts?.body instanceof FormData) {
      if (submitError) throw submitError;
      submitted = opts.body;
      return {};
    }
    if (!current) throw new ApiError(404, 'KYC_NOT_FOUND', 'x');
    return current;
  }) as never);
});
afterEach(cleanup);

describe('identity verification', () => {
  it('tells the user to enter the details exactly as on the document, privately', async () => {
    mount();
    await screen.findByRole('radio', { name: /Citizen ID/ });
    next();
    expect(screen.getByText(/exactly as on the document/).textContent).toMatch(/never public/);
    expect(continueButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Name on the document'), { target: { value: 'Nguyễn Văn An' } });
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '01/01/2999' } });
    expect(continueButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '01/02/1999' } });
    expect(continueButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Document number'), { target: { value: CARD.number } });
    expect(continueButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '01/02/2039' } });
    expect(continueButton().disabled).toBe(false);
  });

  describe('the document number and expiry', () => {
    const details = async () => {
      mount();
      await screen.findByRole('radio', { name: /Citizen ID/ });
      next();
      fireEvent.change(screen.getByLabelText('Name on the document'), { target: { value: 'Nguyễn Văn An' } });
      fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '01/02/2003' } });
      fireEvent.change(screen.getByLabelText('Document number'), { target: { value: CARD.number } });
    };

    it('stops a number of the wrong length', async () => {
      await details();
      fireEvent.change(screen.getByLabelText('Document number'), { target: { value: '0792' } });
      fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '01/02/2028' } });
      expect(screen.getByRole('alert').textContent).toMatch(/exactly 12 digits/);
      expect(continueButton().disabled).toBe(true);
    });

    it('stops an expired document, by the date the user typed', async () => {
      await details();
      fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '01/02/2021' } });
      expect(screen.getByRole('alert').textContent).toMatch(/has expired/);
      expect(continueButton().disabled).toBe(true);
    });

    it('only reminds about a number or date that breaks the birth rules', async () => {
      await details();
      fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '01/02/1999' } });
      fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '05/06/2039' } });
      expect(screen.getByText(/does not fit the birth year/)).toBeTruthy();
      expect(screen.getByText(/normally your birthday/)).toBeTruthy();
      expect(continueButton().disabled).toBe(false);
    });

    it('needs no date on a document that never expires, and tells the server so', async () => {
      pass({ card: { ...CARD, dob: '2003-02-01' } });
      await details();
      fireEvent.click(screen.getByRole('checkbox', { name: 'This document never expires' }));
      expect(screen.queryByLabelText('Expiry date')).toBeNull();
      expect(continueButton().disabled).toBe(false);
      next();
      photo('Front side');
      photo('Back side');
      await checksDone(2);
      await waitFor(() => expect(continueButton().disabled).toBe(false));
      next();
      fireEvent.click(screen.getByRole('checkbox'));
      fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
      fireEvent.click(await screen.findByRole('button', { name: /webcam/ }));
      fireEvent.click(screen.getByRole('button', { name: 'camera ABC234' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Submit for verification' }));
      await waitFor(() => expect(submitted).toBeDefined());
      expect(submitted?.get('declared_number')).toBe(CARD.number);
      expect(submitted?.get('declared_no_expiry')).toBe('true');
      expect(submitted?.get('declared_expiry')).toBeNull();
    });
  });

  it('reports a bad photo at once and blocks the step', async () => {
    pass({ card: CARD });
    vi.mocked(checkPhoto).mockResolvedValueOnce({ blurry: false, problem: 'too_dark' });
    mount();
    await toDetails();
    photo('Front side');
    expect((await screen.findByRole('alert')).textContent).toMatch(/too dark/);
    photo('Back side');
    await checksDone(2);
    expect(continueButton().disabled).toBe(true);
  });

  it('does not blame the photo when the QR was not read, and lets the user continue at once', async () => {
    pass();
    mount();
    await toDetails();
    photo('Front side');
    photo('Back side');
    await checksDone(2);
    const notice = (await screen.findByRole('alert')).textContent;
    expect(notice).toMatch(/could not be read automatically/);
    expect(notice).toMatch(/just continue/);
    expect(notice).not.toMatch(/blurry|sharp/i);
    await waitFor(() => expect(continueButton().disabled).toBe(false));
    next();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    fireEvent.click(await screen.findByRole('button', { name: /webcam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'camera ABC234' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for verification' }));
    await waitFor(() => expect(submitted).toBeDefined());
    expect(submitted?.get('no_qr')).toBeNull();
  });

  it('tells the reviewer when the user says the card has no QR', async () => {
    pass();
    mount();
    await toDetails();
    photo('Front side');
    photo('Back side');
    await checksDone(2);
    fireEvent.click(await screen.findByRole('checkbox', { name: /has no QR/ }));
    expect(continueButton().disabled).toBe(false);
    next();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    fireEvent.click(await screen.findByRole('button', { name: /webcam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'camera ABC234' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for verification' }));
    await waitFor(() => expect(submitted).toBeDefined());
    expect(submitted?.get('no_qr')).toBe('true');
  });

  it('does not ask for a retake when the QR was read but is not an ID card', async () => {
    pass({ foreignQr: true });
    mount();
    await toDetails();
    photo('Front side');
    photo('Back side');
    await checksDone(2);
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not look like the one on an ID card/);
    await waitFor(() => expect(continueButton().disabled).toBe(false));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('warns when the card differs from what the user entered', async () => {
    pass({ card: { ...CARD, name: 'Trần Thị Bình' } });
    mount();
    await toDetails();
    photo('Front side');
    photo('Back side');
    await checksDone(2);
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not match the card/);
  });

  it('warns when the number on the card differs from what the user entered', async () => {
    pass({ card: { ...CARD, number: '079203009999' } });
    mount();
    await toDetails();
    photo('Front side');
    photo('Back side');
    await checksDone(2);
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not match the card/);
  });

  it('does not look for a QR on a passport, which has one photo', async () => {
    pass();
    mount();
    await toDetails(/Passport/);
    expect(screen.queryByLabelText('Back side')).toBeNull();
    photo('Front side');
    await checksDone(1);
    expect(vi.mocked(checkPhoto).mock.calls[0][1]).toBe(false);
    await waitFor(() => expect(continueButton().disabled).toBe(false));
  });

  it('takes consent before anything is uploaded', async () => {
    mount();
    await toSelfie();
    const start = screen.getByRole('button', { name: 'Start the selfie' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(start);
    expect(await screen.findByAltText(/QR code that opens the selfie step/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/profiles/me/kyc/challenge', { body: { consent_version: expect.any(String) } });
  });

  it('on a computer waits for the phone, then submits the documents with the challenge', async () => {
    mount();
    await toSelfie();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    await screen.findByAltText(/QR code that opens the selfie step/);
    expect(screen.queryByRole('button', { name: 'Submit for verification' })).toBeNull();
    captured = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for verification' }, { timeout: 4000 }));
    await waitFor(() => expect(submitted).toBeDefined());
    expect(submitted?.get('doc_type')).toBe('cccd');
    expect(submitted?.get('challenge_id')).toBe('ch-1');
    expect(submitted?.get('declared_name')).toBe('Nguyễn Văn An');
    expect(submitted?.get('declared_dob')).toBe('1999-02-01');
    expect(submitted?.get('selfie')).toBeNull();
    expect(submitted?.get('no_qr')).toBeNull();
    expect(submitted?.get('front')).toBeInstanceOf(Blob);
    expect(submitted?.get('back')).toBeInstanceOf(Blob);
  });

  it('offers the webcam as an alternative on a computer', async () => {
    mount();
    await toSelfie();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    fireEvent.click(await screen.findByRole('button', { name: /webcam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'camera ABC234' }));
    expect(await screen.findByRole('button', { name: 'Submit for verification' })).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/profiles/me/kyc/challenge/ch-1/selfie', { body: expect.any(FormData) });
  });

  it('starts the selfie over when its code expired', async () => {
    submitError = new ApiError(400, 'KYC_CHALLENGE_INVALID', 'x');
    mount();
    await toSelfie();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    fireEvent.click(await screen.findByRole('button', { name: /webcam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'camera ABC234' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for verification' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/selfie code has expired/);
    expect(screen.getByRole('button', { name: 'Start the selfie' })).toBeTruthy();
  });

  it('shows the result of a review', async () => {
    current = { status: 'pending', submitted_at: '2026-10-30T00:00:00Z' };
    const first = mount();
    expect(await screen.findByText('Under review')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    first.unmount();

    current = { status: 'ai_flagged', submitted_at: '2026-10-30T00:00:00Z' };
    const second = mount();
    expect(await screen.findByText('Under review')).toBeTruthy();
    second.unmount();

    current = { status: 'approved', submitted_at: '2026-10-30T00:00:00Z', verified_name: 'Nguyen Van A', doc_expires_on: '2099-01-31' };
    const third = mount();
    expect(await screen.findByText('Identity verified')).toBeTruthy();
    expect(screen.getByText('Nguyen Van A')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    third.unmount();

    current = { status: 'rejected', submitted_at: '2026-10-30T00:00:00Z', reject_code: 'blurry', reject_reason: 'Chụp lại mặt sau' };
    mount();
    expect(await screen.findByText('A photo is blurry or unreadable.')).toBeTruthy();
    expect(screen.getByText('Chụp lại mặt sau')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Passport/ })).toBeTruthy();
  });

  it('pauses the form after repeated rejections and says until when', async () => {
    current = { status: 'rejected', submitted_at: '2026-10-30T00:00:00Z', reject_code: 'blurry', cooldown_until: '2026-11-06T00:00:00Z' };
    mount();
    expect(await screen.findByText(/you can submit again from/)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('explains a document already in use and lets the user send another', async () => {
    current = { status: 'rejected', submitted_at: '2026-10-30T00:00:00Z', reject_code: 'doc_in_use' };
    mount();
    expect(await screen.findByText(/already verified another account/)).toBeTruthy();
    expect(await screen.findByRole('radio', { name: /Citizen ID/ })).toBeTruthy();
  });

  it('does not blame the user for a submission nobody reviewed', async () => {
    current = { status: 'rejected', submitted_at: '2026-10-30T00:00:00Z', reject_code: 'expired' };
    mount();
    expect(await screen.findByText(/This is not your fault/)).toBeTruthy();
  });

  it('lets an account with an expired document verify again', async () => {
    current = { status: 'approved', submitted_at: '2020-01-01T00:00:00Z', doc_expires_on: '2021-01-01' };
    mount();
    expect(await screen.findByText(/has expired/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Passport/ })).toBeTruthy();
  });

  it('explains a refused start', async () => {
    vi.mocked(api).mockImplementation((async (path: string) => {
      if (path === '/profiles/me/kyc/challenge') throw new ApiError(429, 'KYC_CHALLENGE_LIMIT', 'x');
      throw new ApiError(404, 'KYC_NOT_FOUND', 'x');
    }) as never);
    mount();
    await toSelfie();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Start the selfie' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many attempts today/);
  });
});
