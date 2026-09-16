"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Check, 
  Sparkles, 
  ShieldCheck, 
  Building2, 
  User, 
  ArrowRight,
  Percent
} from 'lucide-react';

interface PricingPageProps {
  lang: 'VN' | 'EN';
  setLang?: (lang: 'VN' | 'EN') => void;
  theme?: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  currentUser?: { email: string; fullName: string; walletAddress?: string; role?: string } | null;
  onBack?: () => void;
  onSelectPlan?: (planId: string) => void;
}

export default function PricingPage({
  lang,
  onSelectPlan,
}: PricingPageProps) {
  // Billing cycle
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  // Currency mode
  const [currency, setCurrency] = useState<'USDC' | 'VND'>('USDC');

  // Exchange rate: 1 USDC = 25,400 VND
  const VND_RATE = 25400;

  const formatCurrency = (usdVal: number) => {
    if (currency === 'USDC') {
      return `$${usdVal.toLocaleString()}`;
    }
    const vndVal = Math.round(usdVal * VND_RATE);
    return `${(vndVal / 1000000).toFixed(1)}M VNĐ`;
  };

  // Plans definition
  const plans = [
    {
      id: 'starter',
      name: lang === 'EN' ? 'Starter Creator' : 'Freelancer / Cá nhân',
      badge: lang === 'EN' ? 'Free Forever' : 'Miễn phí trọn đời',
      description: lang === 'EN' 
        ? 'Ideal for developers, designers, and freelancers starting their Web3 portfolio.'
        : 'Phù hợp cho lập trình viên, designer và freelancer khởi tạo hồ sơ danh tính Web3.',
      priceMonthly: 0,
      priceYearly: 0,
      escrowRate: '3.0%',
      escrowLabel: lang === 'EN' ? 'Escrow fee per transaction' : 'Phí ký quỹ mỗi giao dịch',
      icon: User,
      highlighted: false,
      ctaText: lang === 'EN' ? 'Get Started Free' : 'Bắt đầu Miễn phí',
      features: lang === 'EN' ? [
        '3% non-custodial Smart Contract Escrow',
        'AI Job Matching (up to 10 briefs/day)',
        'ERC-721 Proof of Work NFT minting',
        'Decentralized IPFS asset distribution',
        'Arbitrum L2 fast settlement (under 5s)',
        'Standard Discord & Telegram support'
      ] : [
        'Ký quỹ Smart Contract phi tập trung 3%',
        'Gợi ý dự án AI Smart Matching (10 tin/ngày)',
        'Đúc NFT bản quyền bàn giao ERC-721',
        'Lưu trữ file bàn giao IPFS phi tập trung',
        'Thanh toán Arbitrum L2 tức thì (dưới 5s)',
        'Hỗ trợ qua cộng đồng Telegram & Discord'
      ]
    },
    {
      id: 'pro',
      name: lang === 'EN' ? 'Pro Startup' : 'Doanh nghiệp / Startup',
      badge: lang === 'EN' ? 'Most Popular' : 'Khuyên dùng nhiều nhất',
      description: lang === 'EN'
        ? 'Designed for founders, teams, and high-frequency Web3 clients requiring low rates.'
        : 'Dành cho nhà sáng lập, công ty và nhóm làm việc thường xuyên cần tối ưu phí giao dịch.',
      priceMonthly: 29,
      priceYearly: 279, // ~20% off
      escrowRate: '1.5%',
      escrowLabel: lang === 'EN' ? 'Reduced escrow fee (Save 50%)' : 'Phí ký quỹ ưu đãi (Giảm 50%)',
      icon: Sparkles,
      highlighted: true,
      ctaText: lang === 'EN' ? 'Choose Pro Startup' : 'Chọn Gói Pro Startup',
      features: lang === 'EN' ? [
        'All Starter features included',
        'Reduced 1.5% Escrow fee rate',
        'Unlimited AI matchmaking briefs & recommendations',
        'Multi-milestone escrow schedules with automated releases',
        'Multi-signature (2-of-3) deposit vault governance',
        'Decentralized DAO Arbitration within 24 hours',
        'CertiK & OpenZeppelin automated contract audit certificates',
        'Priority technical assistance (SLA < 2 hours)'
      ] : [
        'Bao gồm toàn bộ quyền lợi gói Freelancer',
        'Phí ký quỹ giảm còn 1.5% (Tiết kiệm 50%)',
        'Ghép cặp AI không giới hạn số lượng brief',
        'Ký quỹ chia nhiều mốc thanh toán (Milestones)',
        'Kho bạc đa chữ ký Multi-Sig (2/3 bên phê duyệt)',
        'Hội đồng trọng tài DAO giải quyết tranh chấp trong 24h',
        'Chứng chỉ kiểm định Smart Contract từ OpenZeppelin',
        'Hỗ trợ kỹ thuật ưu tiên (Phản hồi dưới 2 giờ)'
      ]
    },
    {
      id: 'enterprise',
      name: lang === 'EN' ? 'Enterprise / DAO' : 'Tổ chức & Web3 DAO',
      badge: lang === 'EN' ? 'Full Control' : 'Tối đa quyền lợi',
      description: lang === 'EN'
        ? 'For venture studios, venture funds, and DAOs with high-volume digital transactions.'
        : 'Dành cho quỹ đầu tư, studio công nghệ và tổ chức DAO có khối lượng giao dịch lớn.',
      priceMonthly: 99,
      priceYearly: 950,
      escrowRate: '0.5%',
      escrowLabel: lang === 'EN' ? 'Ultra-low volume escrow rate' : 'Phí ký quỹ thấp nhất hệ sinh thái',
      icon: Building2,
      highlighted: false,
      ctaText: lang === 'EN' ? 'Contact Enterprise' : 'Liên hệ Tư vấn Doanh nghiệp',
      features: lang === 'EN' ? [
        'All Pro Startup features included',
        'Ultra-low 0.5% Escrow transaction fee',
        'Dedicated custom Smart Contract deployed on your domain',
        'Gnosis Safe treasury integration & multi-sig policies',
        'Automated enterprise Webhook & API endpoints',
        'On-chain tax, bookkeeping & accounting export formats',
        'Designated account manager & 24/7 round-the-clock support',
        'Custom legal arbitration framework'
      ] : [
        'Bao gồm toàn bộ quyền lợi gói Pro Startup',
        'Phí ký quỹ cực thấp chỉ 0.5% (Tối ưu khối lượng lớn)',
        'Triển khai Smart Contract Escrow riêng theo tên miền',
        'Tích hợp kho bạc Gnosis Safe và chính sách phân quyền',
        'Cổng API Webhook đồng bộ hệ thống kế toán nội bộ',
        'Xuất dữ liệu đối soát sổ sách kế toán on-chain quốc tế',
        'Chuyên viên hỗ trợ riêng 24/7 (SLA dưới 15 phút)',
        'Khung pháp lý hòa giải trọng tài theo yêu cầu'
      ]
    }
  ];

  return (
    <div className="w-full min-h-[100dvh] bg-bg-primary text-text-primary antialiased pt-1 pb-16 sm:pt-3 sm:pb-20 selection:bg-brand-cobalt selection:text-white">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">

        {/* Page Hero Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-cobalt/10 border border-brand-cobalt/25 text-brand-cobalt dark:text-blue-400 text-xs font-bold tracking-wide uppercase">
            <ShieldCheck className="w-4 h-4" />
            <span>{lang === 'EN' ? 'Non-Custodial Web3 Escrow' : 'Ký quỹ Smart Contract phi tập trung'}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-text-primary font-heading leading-tight">
            {lang === 'EN' ? (
              <>Transparent Web3 Pricing, <br className="hidden sm:inline" />Zero Hidden Platform Fees</>
            ) : (
              <>Bảng Giá Minh Bạch Cho Web3, <br className="hidden sm:inline" />Không Phí Ẩn, Không Trung Gian</>
            )}
          </h1>

          <p className="text-sm sm:text-base md:text-lg text-text-muted max-w-2xl mx-auto leading-relaxed">
            {lang === 'EN'
              ? 'Save up to 90% compared to traditional freelance platforms. Protected by verified Smart Contracts, Arbitrum L2 instant settlement, and decentralized proof of work.'
              : 'Tiết kiệm tới 90% chi phí so với sàn truyền thống. Được bảo vệ bởi Smart Contract đã kiểm toán, thanh toán tức thì qua Arbitrum L2 và chứng chỉ bản quyền on-chain.'}
          </p>

          {/* Controls: Billing Cycle + Currency Toggle */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
            
            {/* Monthly / Yearly Switch */}
            <div className="flex items-center p-1 bg-bg-card rounded-2xl border border-border-primary shadow-xs">
              <button
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  billingCycle === 'monthly'
                    ? 'bg-brand-cobalt text-white shadow-xs'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {lang === 'EN' ? 'Monthly Billing' : 'Thanh toán Tháng'}
              </button>
              <button
                onClick={() => setBillingCycle('yearly')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  billingCycle === 'yearly'
                    ? 'bg-brand-cobalt text-white shadow-xs'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <span>{lang === 'EN' ? 'Annual Billing' : 'Thanh toán Năm'}</span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  -20%
                </span>
              </button>
            </div>

            {/* Currency Switcher */}
            <div className="flex items-center p-1 bg-bg-card rounded-2xl border border-border-primary shadow-xs">
              <button
                onClick={() => setCurrency('USDC')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  currency === 'USDC'
                    ? 'bg-bg-secondary text-brand-cobalt border border-brand-cobalt/30 shadow-xs'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                USDC (Web3)
              </button>
              <button
                onClick={() => setCurrency('VND')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  currency === 'VND'
                    ? 'bg-bg-secondary text-brand-cobalt border border-brand-cobalt/30 shadow-xs'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                VNĐ (Quy đổi)
              </button>
            </div>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 mb-14 sm:mb-16">
          {plans.map((plan) => {
            const IconComponent = plan.icon;
            const price = billingCycle === 'monthly' ? plan.priceMonthly : plan.priceYearly;
            const priceFormatted = plan.priceMonthly === 0 
              ? (lang === 'EN' ? 'Free' : 'Miễn phí')
              : formatCurrency(price);
            const periodLabel = plan.priceMonthly === 0 
              ? '' 
              : (billingCycle === 'monthly' ? (lang === 'EN' ? '/month' : '/tháng') : (lang === 'EN' ? '/year' : '/năm'));

            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                className={`relative flex flex-col justify-between rounded-3xl p-6 sm:p-8 transition-all ${
                  plan.highlighted
                    ? 'bg-bg-card border-2 border-brand-cobalt shadow-xl shadow-brand-cobalt/10'
                    : 'bg-bg-card border border-border-primary shadow-sm hover:border-brand-cobalt/40'
                }`}
              >
                {/* Highlight Badge */}
                {plan.highlighted && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-brand-cobalt text-white text-[11px] font-extrabold uppercase tracking-wider shadow-md">
                    {plan.badge}
                  </div>
                )}

                <div>
                  {/* Card Header */}
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-brand-cobalt/10 flex items-center justify-center text-brand-cobalt">
                      <IconComponent className="w-6 h-6" />
                    </div>
                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-bg-secondary text-text-muted border border-border-primary">
                      {plan.badge}
                    </span>
                  </div>

                  <h3 className="text-xl font-bold text-text-primary tracking-tight mb-2">
                    {plan.name}
                  </h3>
                  
                  <p className="text-xs sm:text-sm text-text-muted leading-relaxed mb-6">
                    {plan.description}
                  </p>

                  {/* Price Block */}
                  <div className="mb-6 p-4 rounded-2xl bg-bg-secondary/60 border border-border-primary/60">
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl sm:text-4xl font-bold text-text-primary tracking-tight font-mono">
                        {priceFormatted}
                      </span>
                      {periodLabel && (
                        <span className="text-xs sm:text-sm font-semibold text-text-muted">
                          {periodLabel}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-brand-cobalt dark:text-blue-400 font-bold">
                      <Percent className="w-3.5 h-3.5" />
                      <span>{plan.escrowRate} {plan.escrowLabel}</span>
                    </div>
                  </div>

                  {/* Features List */}
                  <div className="space-y-3 mb-8">
                    <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
                      {lang === 'EN' ? 'Included Capabilities:' : 'Tính năng & Quyền lợi:'}
                    </div>
                    {plan.features.map((feat, idx) => (
                      <div key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-text-primary/90">
                        <div className="shrink-0 w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mt-0.5">
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        </div>
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Card CTA */}
                <div>
                  <button
                    onClick={() => {
                      if (onSelectPlan) onSelectPlan(plan.id);
                    }}
                    className={`w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl font-bold text-sm transition-all cursor-pointer active:scale-95 ${
                      plan.highlighted
                        ? 'bg-brand-cobalt hover:bg-[#0042D0] text-white shadow-lg shadow-brand-cobalt/25'
                        : 'bg-bg-secondary hover:bg-bg-secondary/80 text-text-primary border border-border-primary hover:border-brand-cobalt/40'
                    }`}
                  >
                    <span>{plan.ctaText}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Feature Matrix / Comparison Table */}
        <div className="rounded-3xl p-6 sm:p-10 bg-bg-card border border-border-primary shadow-sm mb-8 sm:mb-12 overflow-hidden">
          <div className="max-w-2xl mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight font-heading">
              {lang === 'EN' ? 'Detailed Feature Comparison' : 'So Sánh Chi Tiết Quyền Lợi Các Gói'}
            </h2>
            <p className="text-xs sm:text-sm text-text-muted mt-1">
              {lang === 'EN' ? 'Choose the right tier to match your team workflow and volume.' : 'Lựa chọn gói dịch vụ tối ưu với quy mô và quy trình làm việc của bạn.'}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border-primary text-text-muted font-bold text-xs uppercase tracking-wider">
                  <th className="py-4 px-4 sm:px-6">{lang === 'EN' ? 'Capabilities' : 'Tính năng & Thông số'}</th>
                  <th className="py-4 px-4 text-center">{lang === 'EN' ? 'Starter Creator' : 'Freelancer'}</th>
                  <th className="py-4 px-4 text-center text-brand-cobalt">{lang === 'EN' ? 'Pro Startup' : 'Pro Startup'}</th>
                  <th className="py-4 px-4 text-center">{lang === 'EN' ? 'Enterprise' : 'Enterprise'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-primary">
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Smart Contract Escrow Rate' : 'Tỷ lệ phí ký quỹ Smart Contract'}
                  </td>
                  <td className="py-4 px-4 text-center font-mono">3.0%</td>
                  <td className="py-4 px-4 text-center font-mono font-bold text-brand-cobalt">1.5%</td>
                  <td className="py-4 px-4 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">0.5%</td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Settlement Speed (Network)' : 'Tốc độ giải ngân (Mạng lưới)'}
                  </td>
                  <td className="py-4 px-4 text-center">{lang === 'EN' ? 'Instant (< 5s)' : 'Tức thì (< 5s)'}</td>
                  <td className="py-4 px-4 text-center font-bold text-brand-cobalt">{lang === 'EN' ? 'Instant (< 2s)' : 'Tức thì (< 2s)'}</td>
                  <td className="py-4 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{lang === 'EN' ? 'Sub-second' : 'Dưới 1 giây'}</td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Multi-milestone Escrows' : 'Ký quỹ nhiều giai đoạn (Milestones)'}
                  </td>
                  <td className="py-4 px-4 text-center text-text-muted">{lang === 'EN' ? 'Up to 2 milestones' : 'Tối đa 2 mốc'}</td>
                  <td className="py-4 px-4 text-center font-bold text-brand-cobalt">{lang === 'EN' ? 'Unlimited' : 'Không giới hạn'}</td>
                  <td className="py-4 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{lang === 'EN' ? 'Custom Schedules' : 'Lịch trình tùy biến'}</td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Proof of Work ERC-721 Minting' : 'Đúc NFT chứng chỉ bản quyền ERC-721'}
                  </td>
                  <td className="py-4 px-4 text-center">
                    <Check className="w-4 h-4 mx-auto text-emerald-500" />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <Check className="w-4 h-4 mx-auto text-emerald-500" />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <Check className="w-4 h-4 mx-auto text-emerald-500" />
                  </td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Multi-Sig Vault Protection (2-of-3)' : 'Bảo chứng quỹ đa chữ ký (Multi-Sig)'}
                  </td>
                  <td className="py-4 px-4 text-center text-text-muted">—</td>
                  <td className="py-4 px-4 text-center">
                    <Check className="w-4 h-4 mx-auto text-emerald-500" />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <Check className="w-4 h-4 mx-auto text-emerald-500" />
                  </td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Decentralized DAO Arbitration' : 'Hội đồng trọng tài DAO hòa giải'}
                  </td>
                  <td className="py-4 px-4 text-center text-text-muted">{lang === 'EN' ? 'Standard (48h)' : 'Tiêu chuẩn (48h)'}</td>
                  <td className="py-4 px-4 text-center font-bold text-brand-cobalt">{lang === 'EN' ? 'Expedited (< 24h)' : 'Ưu tiên (< 24h)'}</td>
                  <td className="py-4 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{lang === 'EN' ? 'Dedicated SLA (< 6h)' : 'Chuyên biệt (< 6h)'}</td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'API Webhooks & Bookkeeping Export' : 'API Webhook & Xuất sổ cái kế toán'}
                  </td>
                  <td className="py-4 px-4 text-center text-text-muted">—</td>
                  <td className="py-4 px-4 text-center text-text-muted">{lang === 'EN' ? 'CSV Export' : 'Xuất CSV'}</td>
                  <td className="py-4 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{lang === 'EN' ? 'Full API & Webhooks' : 'Đầy đủ API & Webhook'}</td>
                </tr>
                <tr>
                  <td className="py-4 px-4 sm:px-6 font-semibold text-text-primary">
                    {lang === 'EN' ? 'Technical Support Response SLA' : 'Cam kết thời gian phản hồi hỗ trợ (SLA)'}
                  </td>
                  <td className="py-4 px-4 text-center text-text-muted">{lang === 'EN' ? 'Community' : 'Cộng đồng'}</td>
                  <td className="py-4 px-4 text-center font-bold text-brand-cobalt">{lang === 'EN' ? '< 2 Hours' : 'Dưới 2 giờ'}</td>
                  <td className="py-4 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{lang === 'EN' ? '24/7 Phone & Telegram' : '24/7 Trực tiếp'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
}
