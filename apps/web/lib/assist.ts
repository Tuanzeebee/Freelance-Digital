// Seller assist for the upload form: description draft, tag suggestions and a
// price recommendation.
//
// MOCK — every function here is a local heuristic behind the same async
// signature the real ai-service endpoints will have. To go live, replace each
// body with an `api('/ai/...')` call and set ASSIST_IS_MOCK = false; the UI
// does not change.
import type { AssetType, License } from './assets';

export const ASSIST_IS_MOCK = true;

export interface AssistInput {
  lang: 'VN' | 'EN';
  title: string;
  asset_type: AssetType;
  category: string; // slug
  categoryName?: string;
  tags: string[];
  description?: string;
  license?: License;
  fileSize?: number; // bytes, when a bundle is chosen
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- tags ---------- */

export const TAG_GROUPS: { id: string; vn: string; en: string; tags: string[] }[] = [
  { id: 'frontend', vn: 'Frontend', en: 'Frontend', tags: ['react', 'nextjs', 'vue', 'nuxt', 'angular', 'svelte', 'tailwindcss', 'typescript', 'shadcn-ui', 'vite'] },
  { id: 'backend', vn: 'Backend', en: 'Backend', tags: ['nodejs', 'nestjs', 'express', 'golang', 'fiber', 'python', 'fastapi', 'django', 'laravel', 'postgresql', 'mongodb', 'redis', 'rest-api', 'graphql'] },
  { id: 'mobile', vn: 'Di động', en: 'Mobile', tags: ['flutter', 'dart', 'react-native', 'expo', 'kotlin', 'swift', 'firebase'] },
  { id: 'web3', vn: 'Web3', en: 'Web3', tags: ['solidity', 'hardhat', 'foundry', 'wagmi', 'viem', 'nft', 'erc-20', 'avalanche', 'defi'] },
  { id: 'ai', vn: 'AI / Dữ liệu', en: 'AI / Data', tags: ['ai', 'openai', 'gemini', 'langchain', 'rag', 'chatbot', 'machine-learning'] },
  { id: 'product', vn: 'Sản phẩm', en: 'Product', tags: ['dashboard', 'admin', 'landing-page', 'ecommerce', 'saas', 'crm', 'auth', 'payment', 'dark-mode', 'responsive'] },
  { id: 'automation', vn: 'Tự động hoá', en: 'Automation', tags: ['n8n', 'zapier', 'make', 'automation', 'google-sheets', 'telegram-bot', 'webhook'] },
];

const KEYWORDS: [RegExp, string[]][] = [
  [/next\.?js|nextjs/i, ['nextjs', 'react']],
  [/react(?!\s*native)/i, ['react']],
  [/react\s*native/i, ['react-native']],
  [/vue|nuxt/i, ['vue']],
  [/tailwind/i, ['tailwindcss']],
  [/typescript|\bts\b/i, ['typescript']],
  [/flutter/i, ['flutter', 'dart']],
  [/\bgo\b|golang|fiber/i, ['golang']],
  [/node|express|nest/i, ['nodejs']],
  [/python|fastapi|django/i, ['python']],
  [/laravel|php/i, ['laravel']],
  [/postgres/i, ['postgresql']],
  [/mongo/i, ['mongodb']],
  [/dashboard|quản trị|admin/i, ['dashboard', 'admin']],
  [/landing/i, ['landing-page', 'responsive']],
  [/shop|e-?commerce|bán hàng|cửa hàng/i, ['ecommerce', 'payment']],
  [/saas/i, ['saas']],
  [/crm|khách hàng/i, ['crm']],
  [/đăng nhập|login|auth/i, ['auth']],
  [/thanh toán|payment|vnpay|stripe/i, ['payment']],
  [/solidity|smart\s*contract|hợp đồng thông minh/i, ['solidity', 'hardhat']],
  [/nft/i, ['nft']],
  [/token|erc-?20/i, ['erc-20']],
  [/web3|blockchain|avalanche/i, ['web3', 'avalanche']],
  [/\bai\b|trí tuệ nhân tạo|gpt|openai|llm/i, ['ai', 'openai']],
  [/chatbot|chat bot/i, ['chatbot']],
  [/n8n/i, ['n8n', 'automation']],
  [/zapier|make\.com/i, ['automation']],
  [/workflow|tự động/i, ['automation']],
  [/telegram/i, ['telegram-bot']],
  [/dark\s*mode|chế độ tối/i, ['dark-mode']],
];

const TYPE_DEFAULTS: Record<AssetType, string[]> = {
  source_code: ['typescript', 'rest-api'],
  template_web: ['responsive', 'tailwindcss'],
  mobile_app: ['flutter', 'firebase'],
  workflow: ['automation', 'webhook'],
};

/** Suggested tags from title/description keywords, then asset-type defaults. */
export async function suggestTags(input: AssistInput): Promise<string[]> {
  await sleep(250);
  const text = `${input.title} ${input.description ?? ''}`;
  const out = new Set<string>();
  for (const [re, tags] of KEYWORDS) if (re.test(text)) tags.forEach((t) => out.add(t));
  TYPE_DEFAULTS[input.asset_type].forEach((t) => out.add(t));
  return [...out].filter((t) => !input.tags.includes(t)).slice(0, 8);
}

/* ---------- description ---------- */

const TYPE_NOUN = {
  VN: { source_code: 'bộ mã nguồn', template_web: 'template web', mobile_app: 'ứng dụng di động', workflow: 'workflow tự động hoá' },
  EN: { source_code: 'source code package', template_web: 'web template', mobile_app: 'mobile app', workflow: 'automation workflow' },
} as const;

/** A structured first draft the seller is expected to edit. */
export async function draftDescription(input: AssistInput): Promise<string> {
  await sleep(700);
  const vn = input.lang === 'VN';
  const noun = TYPE_NOUN[input.lang][input.asset_type];
  const title = input.title.trim();
  const tags = input.tags.length ? input.tags : TYPE_DEFAULTS[input.asset_type];
  const stack = tags.slice(0, 6).join(', ');
  const cat = input.categoryName ? (vn ? ` thuộc nhóm ${input.categoryName}` : ` in the ${input.categoryName} category`) : '';

  if (vn) {
    return [
      `${title} là ${noun}${cat}, được đóng gói sẵn để bạn chạy thử và tuỳ biến ngay.`,
      '',
      'Điểm nổi bật',
      `• Cấu trúc thư mục rõ ràng, đặt tên nhất quán, dễ mở rộng.`,
      `• Công nghệ chính: ${stack}.`,
      input.asset_type === 'template_web' ? '• Giao diện responsive trên mobile, tablet và desktop.' : '• Tách lớp xử lý rõ ràng, dễ viết test và bảo trì.',
      '• Có README hướng dẫn cài đặt và cấu hình biến môi trường.',
      '',
      'Bạn nhận được',
      '• Toàn bộ mã nguồn trong gói .zip.',
      '• Tài liệu cài đặt và chạy dự án.',
      '• Quyền sử dụng theo giấy phép đã chọn.',
      '',
      'Yêu cầu',
      '• Điền phiên bản runtime/SDK cần có và các bước cài đặt tại đây.',
    ].join('\n');
  }
  return [
    `${title} is a ready-to-run ${noun}${cat}, packaged so you can try it and customise it right away.`,
    '',
    'Highlights',
    '• Clear folder structure and consistent naming, easy to extend.',
    `• Core stack: ${stack}.`,
    input.asset_type === 'template_web' ? '• Responsive layout for mobile, tablet and desktop.' : '• Clean separation of layers, easy to test and maintain.',
    '• README with setup and environment configuration.',
    '',
    'What you get',
    '• The complete source in a .zip bundle.',
    '• Setup and run documentation.',
    '• Usage rights under the selected license.',
    '',
    'Requirements',
    '• List the runtime/SDK versions and setup steps here.',
  ].join('\n');
}

/* ---------- price ---------- */

export interface PriceTier {
  id: 'economy' | 'recommended' | 'premium';
  vnd: number;
}

export interface PriceFactor {
  vn: string;
  en: string;
  /** Multiplier applied, e.g. 1.2 = +20 %. */
  effect: number;
}

export interface PriceRecommendation {
  tiers: PriceTier[];
  factors: PriceFactor[];
  /** 0–100: how much of the listing the estimate could use. */
  confidence: number;
}

const BASE_VND: Record<AssetType, number> = { source_code: 1_200_000, template_web: 650_000, mobile_app: 1_800_000, workflow: 450_000 };
const CATEGORY_MULT: Record<string, number> = {
  'web-app': 1.1, 'dashboard-admin': 1.2, 'landing-page': 0.7, ecommerce: 1.35, 'mobile-app': 1.1,
  'api-backend': 1.2, 'smart-contract': 1.5, 'automation-workflow': 0.9, 'ui-kit': 0.8, other: 1,
};
const LICENSE_MULT: Record<License, number> = { personal: 0.8, commercial: 1, extended: 1.6 };
const round10k = (n: number) => Math.max(10_000, Math.round(n / 10_000) * 10_000);

/** Three price points (VND) with the factors that produced them. */
export async function recommendPrice(input: AssistInput): Promise<PriceRecommendation> {
  await sleep(900);
  const factors: PriceFactor[] = [];
  const cat = CATEGORY_MULT[input.category] ?? 1;
  if (cat !== 1) factors.push({ vn: `Danh mục ${input.categoryName ?? input.category}`, en: `Category ${input.categoryName ?? input.category}`, effect: cat });
  const tagMult = 1 + Math.min(input.tags.length, 10) * 0.03;
  if (input.tags.length) factors.push({ vn: `Phạm vi công nghệ (${input.tags.length} tag)`, en: `Tech scope (${input.tags.length} tags)`, effect: tagMult });
  let sizeMult = 1;
  if (input.fileSize) {
    const mb = input.fileSize / (1 << 20);
    sizeMult = 1 + Math.min(0.3, Math.log10(1 + mb) * 0.15);
    factors.push({ vn: 'Quy mô gói mã nguồn', en: 'Bundle size', effect: sizeMult });
  }
  const docMult = (input.description?.length ?? 0) > 600 ? 1.05 : 1;
  if (docMult > 1) factors.push({ vn: 'Mô tả chi tiết', en: 'Detailed description', effect: docMult });
  const lic = LICENSE_MULT[input.license ?? 'commercial'];
  if (lic !== 1) factors.push({ vn: 'Loại giấy phép', en: 'License type', effect: lic });

  const rec = BASE_VND[input.asset_type] * cat * tagMult * sizeMult * docMult * lic;
  const signals = [input.title.trim().length >= 5, !!input.category, input.tags.length > 0, !!input.fileSize, (input.description?.length ?? 0) > 200];
  const confidence = Math.round(42 + signals.filter(Boolean).length * 9.4);
  return {
    tiers: [
      { id: 'economy', vnd: round10k(rec * 0.7) },
      { id: 'recommended', vnd: round10k(rec) },
      { id: 'premium', vnd: round10k(rec * 1.45) },
    ],
    factors,
    confidence,
  };
}
