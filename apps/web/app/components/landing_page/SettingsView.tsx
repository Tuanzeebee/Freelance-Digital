"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, Tags, UserCheck } from 'lucide-react';
import TwoFactorAuthView from './TwoFactorAuthView';
import SkillTagsView from './SkillTagsView';
import KycVerificationView from './KycVerificationView';

interface SettingsViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

type SettingsTab = '2fa' | 'skills' | 'kyc';

export default function SettingsView({ lang = 'VN', theme = 'light' }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('2fa');

  const t = {
    VN: {
      tab2fa: "Xác thực 2 lớp",
      tabSkills: "Thiết lập skill tags",
      tabKyc: "Xác minh KYC"
    },
    EN: {
      tab2fa: "2FA Verification",
      tabSkills: "Configure Skill Tags",
      tabKyc: "KYC Verification"
    }
  }[lang];

  return (
    <div className="space-y-6">
      {/* ---------------- SETTINGS HORIZONTAL NAVIGATION ---------------- */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-1.5 rounded-2xl gap-1 max-w-xl shadow-[0_2px_8px_rgba(0,0,0,0.01)] text-left">
        {/* Tab 2FA */}
        <button
          onClick={() => setActiveTab('2fa')}
          className={`flex-1 py-3 px-2 rounded-xl text-xs font-black tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === '2fa'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <ShieldCheck className="w-4.5 h-4.5" />
          <span>{t.tab2fa}</span>
        </button>

        {/* Tab Skills */}
        <button
          onClick={() => setActiveTab('skills')}
          className={`flex-1 py-3 px-2 rounded-xl text-xs font-black tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === 'skills'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <Tags className="w-4.5 h-4.5" />
          <span>{t.tabSkills}</span>
        </button>

        {/* Tab KYC */}
        <button
          onClick={() => setActiveTab('kyc')}
          className={`flex-1 py-3 px-2 rounded-xl text-xs font-black tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === 'kyc'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <UserCheck className="w-4.5 h-4.5" />
          <span>{t.tabKyc}</span>
        </button>
      </div>

      {/* ---------------- RENDER TAB CONTAINER WITH ANIMATION ---------------- */}
      <div className="pt-2">
        {activeTab === '2fa' && (
          <TwoFactorAuthView lang={lang} theme={theme} />
        )}
        {activeTab === 'skills' && (
          <SkillTagsView lang={lang} theme={theme} />
        )}
        {activeTab === 'kyc' && (
          <KycVerificationView lang={lang} theme={theme} />
        )}
      </div>
    </div>
  );
}
