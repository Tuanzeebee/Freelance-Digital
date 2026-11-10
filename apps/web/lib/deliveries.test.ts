import { describe, expect, it } from 'vitest';

import { fileProblem, fileStatus, linkHost, validateDelivery, validateDownloadReason, validateRevisionReason } from './deliveries';

// The rules mirror services/job-service/internal/usecase/delivery.go and delivery_files.go.

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

describe('fileProblem', () => {
  it('refuses .zip in any case with its own message (D22), other formats, and big images (D26)', () => {
    expect(fileProblem(file('src.zip'), 'VN')).toMatch(/\.zip/);
    expect(fileProblem(file('SRC.ZIP'), 'VN')).toMatch(/\.zip/);
    expect(fileProblem(file('a.exe'), 'VN')).toMatch(/gửi link/);
    expect(fileProblem(file('a.psd'), 'EN')).toMatch(/send a link/);
    expect(fileProblem(file('shot.png', (5 << 20) + 1), 'VN')).toMatch(/5 MB/);
    expect(fileProblem(file('empty.pdf', 0), 'VN')).toMatch(/50 MB/);
  });

  it('accepts the delivery formats, a big PDF too', () => {
    for (const n of ['a.pdf', 'a.PNG', 'a.jpg', 'a.jpeg', 'a.webp', 'a.docx']) expect(fileProblem(file(n), 'VN')).toBeNull();
    expect(fileProblem(file('spec.pdf', 20 << 20), 'VN')).toBeNull();
  });
});

describe('validateDelivery', () => {
  it('needs a note and a file or a link; links are https with a host and no password', () => {
    expect(validateDelivery('xong', ['https://figma.com/file/x'], [], 'VN')).toEqual({});
    expect(validateDelivery('xong', [], ['f1'], 'VN')).toEqual({});
    expect(Object.keys(validateDelivery('xong', [], [], 'VN'))).toEqual(['file_ids']);
    expect(Object.keys(validateDelivery(' ', [], ['f1'], 'VN'))).toEqual(['note']);
    expect(Object.keys(validateDelivery('x', ['http://a.com'], [], 'VN'))).toEqual(['links[0]']);
    expect(Object.keys(validateDelivery('x', ['https://a.com', 'https://u:p@a.com'], [], 'VN'))).toEqual(['links[1]']);
    expect(Object.keys(validateDelivery('x', Array(6).fill('https://a.com'), [], 'VN'))).toEqual(['links']);
    expect(Object.keys(validateDelivery('a‮b', ['https://a.com'], [], 'VN'))).toEqual(['note']);
  });
});

describe('fileStatus', () => {
  it('a clean image is ready only once approved; a rejected scan or image is rejected', () => {
    expect(fileStatus({ scan_status: 'pending', moderation: null })).toBe('scanning');
    expect(fileStatus({ scan_status: 'clean', moderation: 'pending' })).toBe('moderating');
    expect(fileStatus({ scan_status: 'clean', moderation: 'approved' })).toBe('ready');
    expect(fileStatus({ scan_status: 'clean', moderation: null })).toBe('ready');
    expect(fileStatus({ scan_status: 'rejected', moderation: null })).toBe('rejected');
    expect(fileStatus({ scan_status: 'rejected', moderation: 'rejected' })).toBe('rejected');
  });
});

describe('reasons', () => {
  it('a revision needs a reason; a moderator download needs a code, and "other" a text (D6b)', () => {
    expect(Object.keys(validateRevisionReason('  ', 'VN'))).toEqual(['reason']);
    expect(validateRevisionReason('Sửa màu', 'VN')).toEqual({});
    expect(validateDownloadReason('dispute_review', '', 'VN')).toEqual({});
    expect(Object.keys(validateDownloadReason('', '', 'VN'))).toEqual(['reason_code']);
    expect(Object.keys(validateDownloadReason('other', '', 'VN'))).toEqual(['reason_text']);
    expect(Object.keys(validateDownloadReason('other', 'a'.repeat(201), 'VN'))).toEqual(['reason_text']);
  });

  it('linkHost names the host of a link and nothing for junk', () => {
    expect(linkHost('https://www.figma.com/file/x')).toBe('www.figma.com');
    expect(linkHost('not a url')).toBe('');
  });
});
