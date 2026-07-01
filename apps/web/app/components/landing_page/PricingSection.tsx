import React from 'react';
import { Shield, Check } from 'lucide-react';

interface PricingSectionProps {
  lang: 'VN' | 'EN';
}

export default function PricingSection({ lang }: PricingSectionProps) {
  const isVN = lang === 'VN';

  const plans = [
    {
      name: isVN ? "Khởi nghiệp" : "Starter",
      price: "0.5%",
      period: isVN ? "trên mỗi giao dịch ký quỹ" : "per escrow tx",
      desc: isVN ? "Dành cho các freelancer và khách hàng cá nhân thử nghiệm." : "For individual freelancers and testing clients.",
      features: [
        isVN ? "Tích hợp Ví thông minh Arbitrum & Base" : "Smart Wallet Integration (Arbitrum & Base)",
        isVN ? "Ký quỹ bảo chứng tự động tối đa 2k USDC" : "Automated Escrow lock up to $2,000",
        isVN ? "Trọng tài hỗ trợ cơ bản" : "Standard Community Dispute Arbitration",
      ]
    },
    {
      name: isVN ? "Chuyên nghiệp" : "Professional",
      price: "1.0%",
      period: isVN ? "trên mỗi giao dịch ký quỹ" : "per escrow tx",
      desc: isVN ? "Giải pháp tối ưu cho doanh nghiệp Web3 vừa và nhỏ." : "Optimal package for Web3 companies and high-volume teams.",
      features: [
        isVN ? "Không giới hạn ngân sách ký quỹ" : "No Limit on Escrow volume",
        isVN ? "Khớp nối AI Ưu tiên cao" : "Priority AI matching recommendations",
        isVN ? "Hợp đồng thông minh đa ký (Multi-sig SafeEscrow)" : "Multi-sig SafeEscrow Vaults",
        isVN ? "Trọng tài phân quyết khẩn cấp trong 24 giờ" : "24h Priority Dispute Resolution",
        isVN ? "Tự động xuất hợp đồng PDF & Bản quyền NFT" : "Automated Contract PDF & Copyright NFT minting",
      ],
      popular: true
    }
  ];

  return (
    <section id="pricing" className="py-20 bg-slate-50 dark:bg-[#0B1528] transition-colors border-b border-slate-250/20">
      <div className="max-w-7xl mx-auto px-4">
        <div className="max-w-2xl mx-auto mb-16 text-center">
          <span className="text-xs font-black text-[#0052FF] dark:text-blue-400 uppercase tracking-widest block mb-3">
            {isVN ? "BẢNG GIÁ DỊCH VỤ" : "TRANSACTION FEES"}
          </span>
          <h2 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {isVN ? "Chi Phí Minh Bạch, Chỉ Thu Khi Giao Dịch Thành Công" : "Simple, Transparent, Success-Based Pricing"}
          </h2>
          <p className="mt-4 text-sm font-bold text-slate-500 dark:text-slate-400">
            {isVN 
              ? "Không mất phí duy trì tài khoản tháng. Chúng tôi chỉ tính một tỷ lệ nhỏ từ hợp đồng bảo chứng khi giải phóng quỹ thành công."
              : "No monthly subscription or hidden fees. We only charge a small percentage of the escrow pool upon successful project completion."}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          {plans.map((plan, index) => (
            <div 
              key={index}
              className={`p-8 rounded-3xl text-left flex flex-col justify-between relative bg-white dark:bg-[#1E293B] border ${
                plan.popular 
                  ? 'border-[#0052FF] shadow-xl shadow-blue-500/5' 
                  : 'border-slate-200 dark:border-slate-800 shadow-sm'
              }`}
            >
              {plan.popular && (
                <span className="absolute top-4 right-4 bg-[#0052FF] text-white text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full">
                  POPULAR
                </span>
              )}

              <div>
                <h3 className="text-lg font-black text-slate-800 dark:text-slate-100">{plan.name}</h3>
                <p className="text-xs font-bold text-slate-400 mt-2">{plan.desc}</p>
                
                <div className="my-6">
                  <span className="text-4xl font-black text-slate-900 dark:text-white font-mono">{plan.price}</span>
                  <span className="text-xs font-bold text-slate-400 block mt-1">{plan.period}</span>
                </div>

                <ul className="space-y-3.5 border-t border-slate-100 dark:border-slate-800 pt-6">
                  {plan.features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                      <Check className="w-4 h-4 text-[#0052FF] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8 pt-4">
                <button 
                  onClick={() => {
                    const btn = document.querySelector('[data-view-btn="escrow"]');
                    if (btn) (btn as HTMLButtonElement).click();
                  }}
                  className={`w-full py-3 rounded-xl text-xs font-black tracking-wider uppercase transition-all duration-300 transform hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 ${
                    plan.popular
                      ? 'bg-[#0052FF] hover:bg-blue-600 text-white shadow-md shadow-blue-500/10'
                      : 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 border border-slate-150 dark:border-slate-700'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  <span>{isVN ? "Tạo bảo chứng ngay" : "Initiate Escrow Now"}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
