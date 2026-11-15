'use client';
// Profile headline as a searchable pick list (SearchSelect), each title tagged with its skill-catalog
// group, plus "Other…" for free text. A saved headline missing from the list opens in Other with its text.
import React, { useMemo, useState } from 'react';

import type { Choice } from '../../../lib/geo';
import { CATEGORY_LABELS } from '../../../lib/skillCategories';
import SearchSelect from '../shared/SearchSelect';

export const HEADLINE_OTHER = '__other__';
/** user-service maxHeadline. */
const MAX_HEADLINE = 160;

const GROUPS: { category: string; titles: string[] }[] = [
  { category: 'frontend', titles: ['Frontend Developer', 'React Developer', 'Fullstack Developer', 'Web Developer'] },
  { category: 'backend', titles: ['Backend Developer', 'Go Developer', 'Node.js Developer', 'DevOps Engineer'] },
  { category: 'blockchain', titles: ['Smart Contract Developer', 'Blockchain Developer', 'Web3 Developer'] },
  { category: 'design', titles: ['UI/UX Designer', 'Product Designer', 'Graphic Designer', '3D Artist'] },
  { category: 'mobile', titles: ['Mobile Developer', 'Flutter Developer', 'iOS Developer', 'Android Developer'] },
  { category: 'data-ai', titles: ['Data Analyst', 'Data Engineer', 'AI/ML Engineer'] },
  { category: 'content', titles: ['Content Writer', 'Copywriter', 'Video Editor', 'Translator'] },
];
const CLIENT_TITLES: [string, string][] = [
  ['Founder / CEO', 'Founder / CEO'],
  ['Product Manager', 'Product Manager'],
  ['Project Manager', 'Project Manager'],
  ['CTO / Tech Lead', 'CTO / Tech Lead'],
  ['Nhà tuyển dụng / HR', 'Recruiter / HR'],
];
const LISTED = new Set([...GROUPS.flatMap(g => g.titles), ...CLIENT_TITLES.flat()]);

export default function HeadlineSelect({ id, lang, value, onChange, className, onEnter }: {
  id: string;
  lang: 'VN' | 'EN';
  value: string;
  onChange: (value: string) => void;
  /** Classes of the Other text input. */
  className?: string;
  onEnter?: () => void;
}) {
  const vn = lang === 'VN';
  const options = useMemo<Choice[]>(() => [
    ...GROUPS.flatMap(g => g.titles.map(t => ({ value: t, label: t, hint: CATEGORY_LABELS[g.category]?.[vn ? 0 : 1] ?? g.category }))),
    ...CLIENT_TITLES.map(([vi, en]) => ({ value: vn ? vi : en, label: vn ? vi : en, hint: vn ? 'Khách hàng' : 'Client' })),
    { value: HEADLINE_OTHER, label: vn ? 'Khác...' : 'Other...' },
  ], [vn]);
  const custom = !!value.trim() && !LISTED.has(value);
  const [otherMode, setOtherMode] = useState(custom);
  const showOther = otherMode || custom;
  const cls = className ?? 'w-full px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-sm text-text-primary outline-none focus:border-brand-cobalt';

  return <div className="space-y-2">
    <SearchSelect id={id} value={showOther ? HEADLINE_OTHER : value} options={options}
      placeholder={vn ? 'Chọn hoặc tìm tiêu đề' : 'Choose or search a headline'} noResults={vn ? 'Không có. Chọn "Khác..." để tự nhập.' : 'No match. Pick "Other..." to type one.'}
      onChange={v => {
        if (v === HEADLINE_OTHER) { setOtherMode(true); onChange(''); }
        else { setOtherMode(false); onChange(v); }
      }} />
    {showOther && <input type="text" aria-label={vn ? 'Tiêu đề khác' : 'Other headline'} maxLength={MAX_HEADLINE} value={value}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }}
      placeholder={vn ? 'VD: Kiến trúc sư phần mềm' : 'e.g. Software architect'} className={cls} />}
  </div>;
}
