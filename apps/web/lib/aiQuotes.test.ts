import { describe, expect, it } from 'vitest';
import { actionText, balanceAfter, clientLabel } from './aiQuotes';

describe('aiQuotes', () => {
  it('balanceAfter subtracts and can go negative', () => {
    expect(balanceAfter(15, 50)).toBe(35);
    expect(balanceAfter(50, 20)).toBe(-30);
  });
  it('clientLabel shows a CIMD host, a generic name otherwise', () => {
    expect(clientLabel('https://claude.ai/oauth/mcp-client.json', 'EN')).toBe('claude.ai');
    expect(clientLabel('dcr_abc', 'VN')).toBe('Ứng dụng AI');
  });
  it('actionText falls back to the code', () => {
    expect(actionText('job_import', 'VN')).toBe('Tạo job từ tài liệu');
    expect(actionText('other', 'EN')).toBe('other');
  });
});
