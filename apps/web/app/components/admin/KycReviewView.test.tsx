import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import KycReviewView from './KycReviewView';
import { api, ApiError, fetchRaw } from '../../../lib/api';
import { readDocument } from '../../../lib/kycOcr';
import type { DocumentReading } from '../../../lib/kycText';

const s = vi.hoisted(() => ({ account: 'reviewer' }));
vi.mock('../../../lib/kycOcr', () => ({ readDocument: vi.fn() }));
vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn(), fetchRaw: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: s.account }) }));

const reading = (fields: Partial<DocumentReading>): DocumentReading => ({ noExpiry: false, expiryDoubtful: false, printDiffers: false, ...fields });
const item = {
  submission_id: 'sub-1', doc_type: 'cccd', status: 'pending', submitted_at: '2026-10-30T00:00:00Z', account_id: 'owner', username: 'alice', display_name: 'Alice',
  sides: ['back', 'front', 'selfie'], challenge_code: 'ABC234', flags: [], needs_doc_number: false, name_consistent: true, dob_consistent: true,
  review: { declared_name: 'Nguyen Van A', declared_dob: '1999-02-01', read_name: 'NGUYỄN VĂN A', read_dob: '1999-02-01', read_last4: '1234' },
};
let pending: object[];
let review: () => unknown;
const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <KycReviewView lang="EN" />
  </QueryClientProvider>,
);
const openFirst = async () => fireEvent.click(await screen.findByRole('button', { name: /Alice/ }));
const tickChecks = () => screen.getAllByRole('checkbox').forEach(box => fireEvent.click(box));

beforeEach(() => {
  s.account = 'reviewer';
  pending = [item];
  review = () => ({});
  URL.createObjectURL = vi.fn(() => 'blob:doc');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(fetchRaw).mockReset();
  vi.mocked(fetchRaw).mockResolvedValue({ blob: async () => new Blob(['x']) } as Response);
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => (path.includes('/review') ? review() : { pending })) as never);
  vi.mocked(readDocument).mockReset();
  vi.mocked(readDocument).mockResolvedValue(reading({ printDiffers: false }));
});
afterEach(cleanup);

describe('KYC review queue', () => {
  it('shows an empty queue, also when the server sends null', async () => {
    pending = null as unknown as object[];
    mount();
    expect(await screen.findByText('No submissions are waiting for review.')).toBeTruthy();
  });

  it('loads each document image with the access token', async () => {
    mount();
    await openFirst();
    expect(await screen.findByAltText('Selfie')).toBeTruthy();
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(fetchRaw).toHaveBeenCalledWith('/admin/kyc/sub-1/image?side=front');
  });

  it('approves with the name from the document and returns to the queue', async () => {
    mount();
    await openFirst();
    const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement;
    expect((screen.getByLabelText('Name on the document') as HTMLInputElement).value).toBe('NGUYỄN VĂN A');
    expect(approve.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Name on the document'), { target: { value: ' Nguyen Van A ' } });
    fireEvent.change(screen.getByLabelText(/Expiry date/), { target: { value: '31/01/2099' } });
    tickChecks();
    pending = [];
    fireEvent.click(approve);
    expect(await screen.findByText('Submission approved.')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/admin/kyc/sub-1/review', { body: { approved: true, checks_confirmed: true, full_name: 'Nguyen Van A', doc_expires_on: '2099-01-31' } });
  });

  it('sends the old number from the QR so it cannot verify another account', async () => {
    vi.mocked(readDocument).mockResolvedValue(reading({ oldNumber: '123456789' }));
    mount();
    await openFirst();
    expect(await screen.findByText(/lists an old CMND number ••••6789/)).toBeTruthy();
    expect(screen.queryByText(/123456789/)).toBeNull();
    tickChecks();
    pending = [];
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await screen.findByText('Submission approved.');
    expect(api).toHaveBeenCalledWith('/admin/kyc/sub-1/review', { body: expect.objectContaining({ old_doc_number: '123456789' }) });
  });

  it('names the verified accounts behind a warning', async () => {
    pending = [{ ...item, flags: ['doc_number_reused', 'same_person'], related: [
      { account_id: 'acc-1', username: 'bob', display_name: 'Bob', flag: 'doc_number_reused' },
      { account_id: 'acc-2', flag: 'same_person' },
    ] }];
    mount();
    expect(await screen.findByText(/Same name and birth date as a verified account/)).toBeTruthy();
    await openFirst();
    expect(await screen.findByText('Related verified accounts')).toBeTruthy();
    expect(screen.getByText(/holds this document number/).textContent).toContain('Bob (@bob)');
    expect(screen.getByText(/possibly a namesake/).textContent).toContain('acc-2');
  });

  it('offers the right reason when a document is already held', async () => {
    mount();
    await openFirst();
    tickChecks();
    review = () => { throw new ApiError(409, 'KYC_DOC_IN_USE', 'in use'); };
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByLabelText('Reason') as HTMLSelectElement).value).toBe('doc_in_use');
  });

  it('needs a note to reject for another reason', async () => {
    mount();
    await openFirst();
    const reject = screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'other' } });
    expect(reject.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Enter the reason *'), { target: { value: 'Sai giấy tờ' } });
    pending = [];
    fireEvent.click(reject);
    await screen.findByText('Submission rejected.');
    expect(api).toHaveBeenCalledWith('/admin/kyc/sub-1/review', { body: { approved: false, reject_code: 'other', reason: 'Sai giấy tờ' } });
  });

  it('asks for a typed reason only when none of the listed ones fits', async () => {
    mount();
    await openFirst();
    expect(screen.queryByLabelText('Enter the reason *')).toBeNull();
    expect(screen.queryByLabelText('Note for the user (optional)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'blurry' } });
    expect(screen.getByLabelText('Note for the user (optional)')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'other' } });
    const typed = screen.getByLabelText('Enter the reason *') as HTMLTextAreaElement;
    expect(typed.required).toBe(true);
    expect(document.activeElement).toBe(typed);
    expect((screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(typed, { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens a photo full screen without reading it from the server again', async () => {
    mount();
    await openFirst();
    fireEvent.click(await screen.findByRole('button', { name: 'Zoom in on Front' }));
    expect(screen.getByRole('dialog', { name: 'Front' })).toBeTruthy();
    expect(vi.mocked(fetchRaw).mock.calls.filter(([path]) => String(path).includes('side=front'))).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByRole('dialog', { name: 'Selfie' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the submission time as dd/MM/yyyy', async () => {
    mount();
    expect(await screen.findByText(/30\/10\/2026 \d\d:\d\d/)).toBeTruthy();
  });

  it('does not let a reviewer decide their own submission', async () => {
    s.account = 'owner';
    mount();
    await openFirst();
    expect(screen.getByText(/your own submission/)).toBeTruthy();
    tickChecks();
    expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('explains when someone else reviewed it first', async () => {
    review = () => Promise.reject(new ApiError(409, 'KYC_ALREADY_REVIEWED', 'x'));
    mount();
    await openFirst();
    tickChecks();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Someone else/));
  });

  it('compares the data but makes clear it does not prove who sent it', async () => {
    mount();
    await openFirst();
    expect(screen.getByRole('table', { name: 'Data comparison' })).toBeTruthy();
    expect(screen.getAllByText('Consistent')).toHaveLength(2);
    expect(screen.getByText('••••1234')).toBeTruthy();
    expect(screen.getByText(/not that the sender is its holder/)).toBeTruthy();
  });

  it('needs every check before approving, however well the data agrees', async () => {
    mount();
    await openFirst();
    const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement;
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    expect(screen.getByText(/exactly ABC234/)).toBeTruthy();
    boxes.slice(0, 2).forEach(box => fireEvent.click(box));
    expect(approve.disabled).toBe(true);
    fireEvent.click(boxes[2]);
    expect(approve.disabled).toBe(false);
  });

  it('does not ask about a selfie code on a submission from before the codes existed', async () => {
    pending = [{ ...item, challenge_code: undefined }];
    mount();
    await openFirst();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    boxes.forEach(box => fireEvent.click(box));
    expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('asks for the number when nothing could read it, and shows why the submission is flagged', async () => {
    pending = [{ ...item, flags: ['qr_unreadable'], needs_doc_number: true, name_consistent: undefined, dob_consistent: undefined, review: { declared_name: 'Nguyen Van A', declared_dob: '1999-02-01' } }];
    mount();
    expect(await screen.findByText('The server could not read the QR, open the submission to read it again')).toBeTruthy();
    await openFirst();
    await waitFor(() => expect(screen.getAllByText('Not readable')).toHaveLength(4));
    expect(screen.getByText('The QR on the card could not be read')).toBeTruthy();
    tickChecks();
    const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Document number'), { target: { value: '079203001234' } });
    pending = [];
    fireEvent.click(approve);
    await screen.findByText('Submission approved.');
    expect(api).toHaveBeenCalledWith('/admin/kyc/sub-1/review', { body: { approved: true, checks_confirmed: true, full_name: 'Nguyen Van A', doc_number: '079203001234' } });
  });

  describe('reading the document in the browser', () => {
    const unread = { ...item, flags: ['qr_unreadable'], needs_doc_number: true, name_consistent: undefined, dob_consistent: undefined, review: { declared_name: 'Nguyen Van A', declared_dob: '1999-02-01' } };
    const expiry = () => screen.getByLabelText(/Expiry date/) as HTMLInputElement;
    const number = () => screen.getByLabelText('Document number') as HTMLInputElement;

    it('reads the card once, from the photos already loaded', async () => {
      mount();
      await openFirst();
      await waitFor(() => expect(readDocument).toHaveBeenCalledTimes(1));
      expect(vi.mocked(readDocument).mock.calls[0][0]).toBeInstanceOf(Blob);
      expect(vi.mocked(readDocument).mock.calls[0][1]).toBeInstanceOf(Blob);
      expect(vi.mocked(fetchRaw).mock.calls.filter(([path]) => String(path).includes('side=front'))).toHaveLength(1);
    });

    it('reads a passport from its one side', async () => {
      pending = [{ ...item, doc_type: 'passport', sides: ['front', 'selfie'] }];
      mount();
      await openFirst();
      await waitFor(() => expect(readDocument).toHaveBeenCalled());
      expect(vi.mocked(readDocument).mock.calls[0][1]).toBeUndefined();
    });

    it('shows each field with its source and compares it with the declaration', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({
        name: { value: 'NGUYỄN VĂN A', source: 'text' }, dob: { value: '1999-02-01', source: 'mrz' },
        number: { value: '079099001234', source: 'mrz' }, expiry: { value: '2099-01-31', source: 'mrz' },
      }));
      mount();
      await openFirst();
      expect(await screen.findByText('••••1234')).toBeTruthy();
      expect(screen.getAllByText('Consistent')).toHaveLength(2);
      expect(screen.getByText('Valid')).toBeTruthy();
      expect(screen.getByText('From the printed text')).toBeTruthy();
      expect(screen.getAllByText('From the MRZ')).toHaveLength(3);
    });

    it('fills in the number and expiry, and sends them only on approval', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'text' }, expiry: { value: '2099-01-31', source: 'text' }, printDiffers: false }));
      mount();
      await openFirst();
      await waitFor(() => expect(number().value).toBe('079099001234'));
      expect(expiry().value).toBe('31/01/2099');
      expect(screen.getAllByText('Filled in from the photo, check it against the document.')).toHaveLength(2);
      expect(vi.mocked(api).mock.calls.some(([path]) => String(path).includes('/review'))).toBe(false);
      tickChecks();
      pending = [];
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      await screen.findByText('Submission approved.');
      expect(api).toHaveBeenCalledWith('/admin/kyc/sub-1/review', { body: { approved: true, checks_confirmed: true, full_name: 'Nguyen Van A', doc_expires_on: '2099-01-31', doc_number: '079099001234' } });
    });

    it('never approves on its own, however well everything agrees', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'qr' }, expiry: { value: '2099-01-31', source: 'mrz' }, printDiffers: false }));
      mount();
      await openFirst();
      await waitFor(() => expect(expiry().value).toBe('31/01/2099'));
      expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(true);
      expect(vi.mocked(api).mock.calls.some(([path]) => String(path).includes('/review'))).toBe(false);
    });

    it('keeps what the reviewer typed while the card was being read', async () => {
      pending = [unread];
      let finish: (reading: DocumentReading) => void = () => {};
      vi.mocked(readDocument).mockReturnValue(new Promise(resolve => { finish = resolve; }));
      mount();
      await openFirst();
      fireEvent.change(expiry(), { target: { value: '05/05/2050' } });
      await waitFor(() => expect(readDocument).toHaveBeenCalled());
      finish(reading({ expiry: { value: '2099-01-31', source: 'text' } }));
      expect(await screen.findByText('Valid')).toBeTruthy();
      expect(expiry().value).toBe('05/05/2050');
    });

    it('lets the reviewer empty a filled-in field', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2099-01-31', source: 'text' }, printDiffers: false }));
      mount();
      await openFirst();
      await waitFor(() => expect(expiry().value).toBe('31/01/2099'));
      fireEvent.change(expiry(), { target: { value: '' } });
      expect(expiry().value).toBe('');
    });

    it('does not fill the name from printed text, which loses accents', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ name: { value: 'NGUYEN VAN A', source: 'text' }, printDiffers: false }));
      mount();
      await openFirst();
      expect(await screen.findByText('NGUYEN VAN A')).toBeTruthy();
      expect((screen.getByLabelText('Name on the document') as HTMLInputElement).value).toBe('Nguyen Van A');
    });

    it('fills the name from a QR the server missed', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ name: { value: 'NGUYỄN VĂN A', source: 'qr' }, printDiffers: false }));
      mount();
      await openFirst();
      await waitFor(() => expect((screen.getByLabelText('Name on the document') as HTMLInputElement).value).toBe('NGUYỄN VĂN A'));
    });

    it('asks for a look at a near match instead of calling the names different', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ name: { value: 'NGUYỄÈN VĂN A', source: 'text' }, printDiffers: false }));
      mount();
      await openFirst();
      expect(await screen.findByText('Nearly the same, take a look')).toBeTruthy();
      expect(screen.queryByText('Different')).toBeNull();
    });

    it('calls a near match different when it comes from the QR', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ name: { value: 'NGUYEN VAN B', source: 'qr' }, printDiffers: false }));
      mount();
      await openFirst();
      expect(await screen.findByText('Different')).toBeTruthy();
    });

    describe('what the user declared', () => {
      const declared = { ...unread, review: { ...unread.review, declared_number: '079099001234', declared_expiry: '2099-01-31' } };

      it('compares the number and expiry, and masks the number', async () => {
        pending = [declared];
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'qr' }, expiry: { value: '2099-01-31', source: 'mrz' } }));
        mount();
        await openFirst();
        expect(await screen.findByText('Consistent, valid')).toBeTruthy();
        expect(screen.getAllByText('••••1234')).toHaveLength(2);
        expect(screen.getAllByText('31/01/2099')).toHaveLength(2);
        expect(screen.getByRole('table').textContent).not.toContain('079099001234');
        expect(screen.getByRole('row', { name: /Document number/ }).textContent).toContain('Consistent');
      });

      it('calls a number from the QR different, but only asks for a look at one from the print', async () => {
        pending = [declared];
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099005678', source: 'qr' } }));
        const first = mount();
        await openFirst();
        expect(await screen.findByText('Different')).toBeTruthy();
        first.unmount();
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099005678', source: 'text' } }));
        mount();
        await openFirst();
        expect(await screen.findByText('Differs from the declared value, take a look')).toBeTruthy();
      });

      it('compares the last digits when only the server read the card', async () => {
        pending = [{ ...declared, review: { ...declared.review, read_last4: '1234' } }];
        vi.mocked(readDocument).mockResolvedValue(reading({}));
        mount();
        await openFirst();
        expect(await screen.findByRole('row', { name: /Document number/ })).toBeTruthy();
        await waitFor(() => expect(screen.getByRole('row', { name: /Document number/ }).textContent).toContain('Consistent'));
      });

      it('shows when the expiry differs, or the user said there is none', async () => {
        pending = [declared];
        vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2098-01-31', source: 'mrz' } }));
        const first = mount();
        await openFirst();
        expect(await screen.findByText('Different')).toBeTruthy();
        first.unmount();
        pending = [{ ...declared, review: { ...declared.review, declared_expiry: undefined, declared_no_expiry: true } }];
        vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2098-01-31', source: 'mrz' } }));
        mount();
        await openFirst();
        expect(await screen.findByText('Different')).toBeTruthy();
        expect(screen.getByText('Never expires')).toBeTruthy();
      });

      it('never fills the form from what the user typed', async () => {
        pending = [declared];
        vi.mocked(readDocument).mockResolvedValue(reading({}));
        mount();
        await openFirst();
        await waitFor(() => expect(readDocument).toHaveBeenCalled());
        await screen.findAllByText('Not readable');
        expect(number().value).toBe('');
        expect(expiry().value).toBe('');
      });

      it('leaves the number unjudged on a submission from before the field existed', async () => {
        pending = [unread];
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'qr' } }));
        mount();
        await openFirst();
        await waitFor(() => expect(screen.getByRole('row', { name: /Document number/ }).textContent).toContain('Unknown'));
      });
    });

    describe('the flag for a QR the server missed', () => {
      it('says so while the browser is still reading', async () => {
        pending = [unread];
        vi.mocked(readDocument).mockReturnValue(new Promise(() => {}));
        mount();
        await openFirst();
        expect(await screen.findByText('The server could not read the QR, reading it again in this browser')).toBeTruthy();
      });

      it('says the browser read it, and when the number gets checked', async () => {
        pending = [unread];
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'qr' } }));
        mount();
        await openFirst();
        expect(await screen.findByText(/but this browser did\. The number is checked for duplicates on approval/)).toBeTruthy();
        expect(screen.queryByText('The QR on the card could not be read')).toBeNull();
      });

      it('keeps the warning when only the print was read', async () => {
        pending = [unread];
        vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079099001234', source: 'mrz' } }));
        mount();
        await openFirst();
        expect(await screen.findByText('The QR on the card could not be read')).toBeTruthy();
      });
    });

    it('flags an expired document and a number that does not fit the birth year', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ number: { value: '079075001234', source: 'text' }, expiry: { value: '2001-01-01', source: 'text' }, printDiffers: false }));
      mount();
      await openFirst();
      expect(await screen.findByText('Expired')).toBeTruthy();
      expect(screen.getByText(/does not fit the declared birth year/)).toBeTruthy();
    });

    it('warns when the print differs from the QR', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ printDiffers: true }));
      mount();
      await openFirst();
      expect(await screen.findByText(/differs from the QR/)).toBeTruthy();
    });

    it('still lets the reviewer decide when reading fails', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockRejectedValue(new Error('engine failed'));
      mount();
      await openFirst();
      expect(await screen.findByText(/could not be read automatically/)).toBeTruthy();
      tickChecks();
      fireEvent.change(number(), { target: { value: '079203001234' } });
      expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('does not read when the front photo fails to load', async () => {
      vi.mocked(fetchRaw).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
      mount();
      await openFirst();
      expect(await screen.findByText(/could not be read automatically/)).toBeTruthy();
      expect(readDocument).not.toHaveBeenCalled();
    });

    it('shows every date as dd/MM/yyyy', async () => {
      pending = [unread];
      vi.mocked(readDocument).mockResolvedValue(reading({ dob: { value: '1999-02-01', source: 'mrz' }, expiry: { value: '2039-02-01', source: 'mrz' } }));
      mount();
      await openFirst();
      expect(await screen.findByText('01/02/2039')).toBeTruthy();
      expect(screen.getAllByText('01/02/1999')).toHaveLength(2);
      expect(screen.queryByText('1999-02-01')).toBeNull();
    });

    it('says when a card never expires, and leaves the date empty', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ noExpiry: true }));
      mount();
      await openFirst();
      expect(await screen.findAllByText('Never expires')).toHaveLength(2);
      expect(expiry().value).toBe('');
    });

    it('asks for a look at an expiry that fits no birthday, and does not fill it in', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2036-02-01', source: 'text' }, expiryDoubtful: true }));
      mount();
      await openFirst();
      expect(await screen.findByText('Does not fit the birth date, take a look')).toBeTruthy();
      expect(screen.getByText('01/02/2036')).toBeTruthy();
      expect(expiry().value).toBe('');
    });

    it('shows the birthday in place of a misread expiry, says what the print read, and fills it in', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2036-02-01', source: 'rule' }, printedExpiry: '2036-05-01' }));
      mount();
      await openFirst();
      expect(await screen.findByText('Valid. The print reads 01/05/2036, check the photo')).toBeTruthy();
      expect(screen.getByText('From the birth date')).toBeTruthy();
      expect(screen.getByText('01/02/2036')).toBeTruthy();
      expect(expiry().value).toBe('01/02/2036');
      expect(screen.getByText('Filled in from the birth date, check it against the document.')).toBeTruthy();
    });

    it('still says a corrected date has passed', async () => {
      vi.mocked(readDocument).mockResolvedValue(reading({ expiry: { value: '2021-02-01', source: 'rule' }, printedExpiry: '2021-05-01' }));
      mount();
      await openFirst();
      expect(await screen.findByText('Expired. The print reads 01/05/2021, check the photo')).toBeTruthy();
    });

    it('blocks approval while the expiry is half typed', async () => {
      mount();
      await openFirst();
      tickChecks();
      const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement;
      expect(approve.disabled).toBe(false);
      fireEvent.change(expiry(), { target: { value: '31/01' } });
      expect(approve.disabled).toBe(true);
      expect(screen.getByText('Enter a full date as dd/MM/yyyy.')).toBeTruthy();
      fireEvent.change(expiry(), { target: { value: '31/01/2099' } });
      expect(approve.disabled).toBe(false);
    });

    it('stops reading when the reviewer leaves the submission', async () => {
      vi.mocked(readDocument).mockReturnValue(new Promise(() => {}));
      mount();
      await openFirst();
      await waitFor(() => expect(readDocument).toHaveBeenCalled());
      const signal = vi.mocked(readDocument).mock.calls[0][2];
      expect(signal.aborted).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'Back to queue' }));
      expect(signal.aborted).toBe(true);
    });
  });

  it('names each reason a QR gave no data', async () => {
    pending = [{ ...item, flags: ['qr_unknown_format', 'qr_none_declared'] }];
    mount();
    await openFirst();
    expect(screen.getByText('There is a QR, but not in a known ID card format')).toBeTruthy();
    expect(screen.getByText('The user says this card has no QR, check the photos')).toBeTruthy();
  });

  it('explains why a document already in use cannot be approved', async () => {
    review = () => Promise.reject(new ApiError(409, 'KYC_DOC_IN_USE', 'x'));
    mount();
    await openFirst();
    tickChecks();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/belongs to another account/));
  });
});
