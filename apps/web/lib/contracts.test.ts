import { describe, expect, it } from 'vitest';

import {
  sameContractInput,
  samePartyInput,
  termLabel,
  termsChanges,
  validateContract,
  validateParty,
  type ContractInput,
  type ContractTerms,
  type PartyInput,
  type PartyRole,
} from './contracts';
import { formatVND } from './format';

// 21/10/2026 23:30 in Vietnam: "today" there is the 21st.
const NOW = new Date('2026-10-21T16:30:00Z');
const ZWSP = String.fromCodePoint(0x200b);
const RLO = String.fromCodePoint(0x202e);
const BOM = String.fromCodePoint(0xfeff);

const good = (): ContractInput => ({
  rights_kind: 'assignment',
  license_term_months: 0,
  territory: 'Việt Nam',
  field: '',
  portfolio: 'allowed',
  portfolio_days: 0,
  milestones: [
    { title: 'Thiết kế', amount_vnd: 3_000_000, due_date: '2026-10-30', review_days: 5, max_revisions: 2 },
    { title: 'Hoàn thiện', amount_vnd: 2_000_000, due_date: '2026-11-15', review_days: 5, max_revisions: 2 },
  ],
});

describe('validateContract', () => {
  it('accepts good terms', () => {
    expect(validateContract(good(), NOW, 'VN')).toEqual({});
  });

  const cases: [string, (c: ContractInput) => void, string][] = [
    ['no milestone', (c) => (c.milestones = []), 'milestones'],
    ['six milestones', (c) => (c.milestones = Array(6).fill(c.milestones[1])), 'milestones'],
    ['title 121', (c) => (c.milestones[0].title = 'a'.repeat(121)), 'milestones.0.title'],
    ['empty title', (c) => (c.milestones[0].title = ' '), 'milestones.0.title'],
    ['zero-width space', (c) => (c.milestones[0].title = `Thiết${ZWSP}kế`), 'milestones.0.title'],
    ['amount too low', (c) => (c.milestones[1].amount_vnd = 99_999), 'milestones.1.amount_vnd'],
    ['amount too high', (c) => (c.milestones[1].amount_vnd = 2_000_000_001), 'milestones.1.amount_vnd'],
    ['due yesterday in Vietnam', (c) => (c.milestones[0].due_date = '2026-10-20'), 'milestones.0.due_date'],
    ['due not a date', (c) => (c.milestones[0].due_date = '30/10/2026'), 'milestones.0.due_date'],
    ['due going back', (c) => (c.milestones[1].due_date = '2026-10-29'), 'milestones.1.due_date'],
    ['review 2', (c) => (c.milestones[0].review_days = 2), 'milestones.0.review_days'],
    ['review 15', (c) => (c.milestones[0].review_days = 15), 'milestones.0.review_days'],
    ['4 revisions', (c) => (c.milestones[0].max_revisions = 4), 'milestones.0.max_revisions'],
    ['license without term', (c) => (c.rights_kind = 'exclusive_license'), 'license_term_months'],
    ['license 121 months', (c) => ((c.rights_kind = 'non_exclusive_license'), (c.license_term_months = 121)), 'license_term_months'],
    ['no territory', (c) => (c.territory = ''), 'territory'],
    ['RLO in field', (c) => (c.field = `web ${RLO}mobile`), 'field'],
    ['field 201', (c) => (c.field = 'a'.repeat(201)), 'field'],
    ['after_days without days', (c) => (c.portfolio = 'after_days'), 'portfolio_days'],
    ['after_days 366', (c) => ((c.portfolio = 'after_days'), (c.portfolio_days = 366)), 'portfolio_days'],
  ];
  it.each(cases)('%s', (_name, edit, field) => {
    const c = good();
    edit(c);
    expect(Object.keys(validateContract(c, NOW, 'EN'))).toContain(field);
  });

  it('counts today in Vietnam, not in the browser zone', () => {
    const c = good();
    c.milestones[0].due_date = '2026-10-22';
    expect(validateContract(c, new Date('2026-10-21T17:30:00Z'), 'VN')).toEqual({}); // 00:30 on the 22nd in Vietnam
  });
});

describe('validateParty', () => {
  const ok = { legal_name: 'Nguyễn Văn A', address: '1 Lê Lợi, TP.HCM' };
  it('accepts a good identity', () => {
    expect(validateParty(ok, 'freelancer', 'VN')).toEqual({});
  });
  it.each([
    ['empty name', { ...ok, legal_name: ' ' }, 'client', 'legal_name'],
    ['name 201', { ...ok, legal_name: 'a'.repeat(201) }, 'client', 'legal_name'],
    ['address 301', { ...ok, address: 'a'.repeat(301) }, 'client', 'address'],
    ['BOM in address', { ...ok, address: `${BOM}1 Lê Lợi` }, 'client', 'address'],
    ['client background', { ...ok, background: [{ name: 'x', license_or_owner: 'y' }] }, 'client', 'background'],
    ['31 items', { ...ok, background: Array(31).fill({ name: 'x', license_or_owner: 'y' }) }, 'freelancer', 'background'],
    ['item without name', { ...ok, background: [{ name: '', license_or_owner: 'MIT' }] }, 'freelancer', 'background'],
  ] as [string, PartyInput, PartyRole, string][])('%s', (_n, input, role, field) => {
    expect(Object.keys(validateParty(input, role, 'EN'))).toContain(field);
  });
});

const terms = (): ContractTerms => ({
  ...good(),
  parties: [
    { role: 'client', legal_name: 'Công ty A', address: '1 Lê Lợi', background: [] },
    { role: 'freelancer', legal_name: '', address: '', background: [] },
  ],
  nda: { version: 1, hash: 'ab'.repeat(32) },
});

describe('termsChanges', () => {
  it('is empty for the same terms', () => {
    expect(termsChanges(terms(), terms(), 'VN')).toEqual([]);
  });

  it('lists each changed term with its old and new value', () => {
    const cur = terms();
    cur.rights_kind = 'exclusive_license';
    cur.license_term_months = 24;
    cur.milestones[1].amount_vnd = 2_500_000;
    cur.milestones.push({ title: 'Bảo hành', amount_vnd: 500_000, due_date: '2026-12-01', review_days: 3, max_revisions: 0 });
    cur.parties![1].address = '2 Trần Phú';
    cur.nda = { version: 2, hash: 'cd'.repeat(32) };
    const got = termsChanges(terms(), cur, 'VN');
    const fields = got.map((c) => c.field);
    expect(fields).toEqual(['rights_kind', 'license_term_months', 'milestones.1.amount_vnd', 'milestones.2', 'parties.freelancer.address', 'nda']);
    const amount = got.find((c) => c.field === 'milestones.1.amount_vnd')!;
    expect([amount.before, amount.after]).toEqual([formatVND(2_000_000), formatVND(2_500_000)]);
    expect(got.find((c) => c.field === 'milestones.2')!.before).toBe('—');
    expect(got.find((c) => c.field === 'nda')!.after).toContain('2');
  });

  it('labels terms in both languages', () => {
    expect(termLabel('milestones.1.amount_vnd', 'VN')).toBe('Milestone 2: giá trị');
    expect(termLabel('milestones.1.amount_vnd', 'EN')).toBe('Milestone 2: amount');
    expect(termLabel('parties.freelancer.address', 'VN')).toBe('Freelancer: địa chỉ');
    expect(termLabel('rights_kind', 'EN')).toBe('Rights');
  });
});

describe('samePartyInput / sameContractInput (spec Đợt 3 A4)', () => {
  it('a party is the same when name, address and background match; no background equals an empty one', () => {
    const p: PartyInput = { legal_name: 'Nguyễn B', address: '1 Lê Lợi', background: [{ name: 'Bootstrap', license_or_owner: 'MIT' }] };
    expect(samePartyInput(p, { ...p, background: [{ name: 'Bootstrap', license_or_owner: 'MIT' }] })).toBe(true);
    expect(samePartyInput({ legal_name: 'A', address: 'B' }, { legal_name: 'A', address: 'B', background: [] })).toBe(true);
    expect(samePartyInput(p, { ...p, address: '2 Lê Lợi' })).toBe(false);
    expect(samePartyInput(p, { ...p, background: [] })).toBe(false);
    expect(samePartyInput(p, { ...p, background: [{ name: 'Bootstrap', license_or_owner: 'MIT-0' }] })).toBe(false);
  });

  it('terms are the same field by field, milestones in order', () => {
    expect(sameContractInput(good(), good())).toBe(true);
    expect(sameContractInput(good(), { ...good(), territory: 'Toàn cầu' })).toBe(false);
    const swapped = good();
    swapped.milestones.reverse();
    expect(sameContractInput(good(), swapped)).toBe(false);
    const fewer = good();
    fewer.milestones.pop();
    expect(sameContractInput(good(), fewer)).toBe(false);
    const cheaper = good();
    cheaper.milestones[0] = { ...cheaper.milestones[0], amount_vnd: 2_900_000 };
    expect(sameContractInput(good(), cheaper)).toBe(false);
  });
});
