"use client";

import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Fingerprint, 
  Lock, 
  KeyRound, 
  Smartphone, 
  Check, 
  Clock, 
  AlertTriangle, 
  X, 
  Scan, 
  Eye, 
  EyeOff, 
  Copy, 
  Laptop
} from 'lucide-react';

export interface SecuritySettingsProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onSecurityUpdate?: (settings: SecurityState) => void;
  className?: string;
}

export interface SecurityState {
  biometricEnabled: boolean;
  pinProtectionEnabled: boolean;
  autoLockMinutes: number;
  antiPhishingCode: string;
  whitelistOnly: boolean;
}

export default function SecuritySettings({
  lang = 'VN',
  theme: _theme = 'light',
  onSecurityUpdate,
  className = ''
}: SecuritySettingsProps) {
  const isVN = lang === 'VN';

  // State
  const [settings, setSettings] = useState<SecurityState>(() => {
    try {
      const saved = localStorage.getItem('prova_wallet_security_v1');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return {
      biometricEnabled: true,
      pinProtectionEnabled: true,
      autoLockMinutes: 15,
      antiPhishingCode: 'PROVA-SEC-8821',
      whitelistOnly: false
    };
  });

  // UI Modal States
  const [isBiometricPromptOpen, setIsBiometricPromptOpen] = useState(false);
  const [biometricScanState, setBiometricScanState] = useState<'scanning' | 'success' | 'failed'>('scanning');
  const [isBackupPhraseModalOpen, setIsBackupPhraseModalOpen] = useState(false);
  const [isPhraseVisible, setIsPhraseVisible] = useState(false);
  const [copiedPhrase, setCopiedPhrase] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Recovery seed demo
  const sampleSeedPhrase = [
    'galaxy', 'orbit', 'quantum', 'cipher',
    'beacon', 'vertex', 'emerald', 'matrix',
    'harbor', 'voyage', 'summit', 'dynamo'
  ];

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('prova_wallet_security_v1', JSON.stringify(settings));
      onSecurityUpdate?.(settings);
    } catch {
      // ignore
    }
  }, [settings, onSecurityUpdate]);

  const showToast = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 3000);
  };

  // Toggle Biometric
  const handleToggleBiometric = () => {
    if (!settings.biometricEnabled) {
      setBiometricScanState('scanning');
      setIsBiometricPromptOpen(true);
      
      setTimeout(() => {
        setBiometricScanState('success');
        setTimeout(() => {
          setIsBiometricPromptOpen(false);
          setSettings(prev => ({ ...prev, biometricEnabled: true }));
          showToast(isVN ? 'Đã kích hoạt xác thực Sinh trắc học (FaceID/Vân tay)!' : 'Biometric authentication (FaceID/Fingerprint) enabled!');
        }, 1000);
      }, 1600);
    } else {
      setSettings(prev => ({ ...prev, biometricEnabled: false }));
      showToast(isVN ? 'Đã tắt xác thực Sinh trắc học' : 'Biometric authentication disabled');
    }
  };

  // Test Biometric Scan
  const handleTestBiometric = () => {
    setBiometricScanState('scanning');
    setIsBiometricPromptOpen(true);
    setTimeout(() => {
      setBiometricScanState('success');
      setTimeout(() => {
        setIsBiometricPromptOpen(false);
        showToast(isVN ? 'Xác thực sinh trắc học thành công 100%!' : 'Biometric scan verified successfully!');
      }, 1200);
    }, 1500);
  };

  const handleCopyPhrase = () => {
    navigator.clipboard.writeText(sampleSeedPhrase.join(' '));
    setCopiedPhrase(true);
    setTimeout(() => setCopiedPhrase(false), 2000);
  };

  return (
    <div className={`rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-6 text-left ${className}`}>
      
      {/* ── TOAST NOTIFICATION ────────────────────────────────────────────── */}
      {saveToast && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-2xl text-xs font-extrabold flex items-center gap-2 animate-in fade-in duration-200">
          <Check className="w-4 h-4" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* ── HEADER ──────────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white font-heading">
                {isVN ? 'Cài Đặt Bảo Mật Ví' : 'Wallet Security & Access Control'}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <ShieldCheck className="w-3 h-3" />
                <span>{isVN ? 'Cấp độ bảo vệ: Cao' : 'Protection Level: High'}</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isVN 
                ? 'Quản lý xác thực sinh trắc học FaceID / Vân tay, mã PIN và bảo vệ khóa riêng tư' 
                : 'Manage biometric FaceID/Fingerprint auth, transfer PIN, and private key safety'}
            </p>
          </div>
        </div>

        {/* Device Status Badge */}
        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 self-start sm:self-auto">
          <Smartphone className="w-3.5 h-3.5 text-brand-cobalt dark:text-blue-400" />
          <span>WebAuthn / Passkey Ready</span>
        </div>
      </div>

      {/* ── MAIN SECURITY CONTROLS LIST ─────────────────────────────────────── */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
        
        {/* 1. BIOMETRIC AUTHENTICATION (FACEID / TOUCHID / FINGERPRINT) */}
        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border mt-0.5 ${
              settings.biometricEnabled 
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' 
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
            }`}>
              <Fingerprint className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {isVN ? 'Xác thực Sinh trắc học (FaceID / Vân tay / Passkey)' : 'Biometric Authentication (FaceID / Fingerprint / Passkeys)'}
                </h4>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400 border border-brand-cobalt/20">
                  WebAuthn API
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                {isVN 
                  ? 'Yêu cầu quét FaceID, cảm biến vân tay TouchID hoặc khóa bảo mật phần cứng khi mở ví và xác nhận các giao dịch nạp / rút tiền quan trọng.' 
                  : 'Require FaceID, TouchID fingerprint scan, or hardware security keys before unlocking wallet and confirming high-value transactions.'}
              </p>

              {settings.biometricEnabled && (
                <div className="flex items-center gap-3 pt-1">
                  <button
                    onClick={handleTestBiometric}
                    className="text-xs font-extrabold text-brand-cobalt dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Scan className="w-3.5 h-3.5" />
                    <span>{isVN ? 'Quét thử nghiệm (Test Biometric)' : 'Test Biometric Scan'}</span>
                  </button>
                  <span className="text-slate-400 text-xs">•</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    <span>{isVN ? 'Đã liên kết thiết bị hiện tại' : 'Device Enrolled'}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Toggle Switch */}
          <div className="self-end sm:self-center shrink-0">
            <button
              onClick={handleToggleBiometric}
              className={`w-14 h-8 flex items-center rounded-full p-1 transition-colors duration-300 cursor-pointer ${
                settings.biometricEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              aria-label="Toggle Biometric Authentication"
            >
              <div
                className={`bg-white w-6 h-6 rounded-full shadow-md transform transition-transform duration-300 flex items-center justify-center ${
                  settings.biometricEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              >
                {settings.biometricEnabled ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 font-extrabold" />
                ) : (
                  <X className="w-3.5 h-3.5 text-slate-400" />
                )}
              </div>
            </button>
          </div>
        </div>

        {/* 2. PIN CODE PROTECTION */}
        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border mt-0.5 ${
              settings.pinProtectionEnabled 
                ? 'bg-blue-500/10 text-brand-cobalt dark:text-blue-400 border-blue-500/20' 
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
            }`}>
              <Lock className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isVN ? 'Mã PIN Bảo Vệ Giao Dịch (6 số)' : 'Transaction Security PIN (6-digit)'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                {isVN 
                  ? 'Bắt buộc nhập mã PIN 6 chữ số khi thực hiện lệnh rút tiền trên $500 USD hoặc chuyển khoản sang ví mới.' 
                  : 'Require 6-digit PIN when executing withdrawals over $500 USD or sending funds to unverified addresses.'}
              </p>
            </div>
          </div>

          <div className="self-end sm:self-center shrink-0">
            <button
              onClick={() => {
                const next = !settings.pinProtectionEnabled;
                setSettings(prev => ({ ...prev, pinProtectionEnabled: next }));
                showToast(next ? (isVN ? 'Đã bật mã PIN giao dịch' : 'PIN protection enabled') : (isVN ? 'Đã tắt mã PIN giao dịch' : 'PIN protection disabled'));
              }}
              className={`w-14 h-8 flex items-center rounded-full p-1 transition-colors duration-300 cursor-pointer ${
                settings.pinProtectionEnabled ? 'bg-brand-cobalt' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`bg-white w-6 h-6 rounded-full shadow-md transform transition-transform duration-300 flex items-center justify-center ${
                  settings.pinProtectionEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              >
                {settings.pinProtectionEnabled ? (
                  <Check className="w-3.5 h-3.5 text-brand-cobalt font-extrabold" />
                ) : (
                  <X className="w-3.5 h-3.5 text-slate-400" />
                )}
              </div>
            </button>
          </div>
        </div>

        {/* 3. AUTO-LOCK TIMER */}
        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              <Clock className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isVN ? 'Tự Động Khóa Ví Khi Không Hoạt Động' : 'Auto-Lock Inactivity Timer'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                {isVN 
                  ? 'Ví sẽ tự động khóa và yêu cầu xác thực FaceID / PIN khi bạn rời tab hoặc không thao tác.' 
                  : 'Automatically lock wallet and require biometric/PIN re-authentication after idle period.'}
              </p>
            </div>
          </div>

          <div className="self-end sm:self-center shrink-0">
            <select
              value={settings.autoLockMinutes}
              onChange={(e) => {
                const val = Number(e.target.value);
                setSettings(prev => ({ ...prev, autoLockMinutes: val }));
                showToast(isVN ? `Đã đặt thời gian tự khóa: ${val} phút` : `Auto-lock set to ${val} minutes`);
              }}
              className="px-3 py-2 bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-brand-cobalt"
            >
              <option value={5} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">5 {isVN ? 'phút' : 'minutes'}</option>
              <option value={15} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">15 {isVN ? 'phút' : 'minutes'}</option>
              <option value={30} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">30 {isVN ? 'phút' : 'minutes'}</option>
              <option value={60} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">1 {isVN ? 'giờ' : 'hour'}</option>
            </select>
          </div>
        </div>

        {/* 4. RECOVERY SEED PHRASE BACKUP */}
        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0 mt-0.5">
              <KeyRound className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isVN ? 'Sao Lưu Cụm Từ Khôi Phục (Recovery Seed Phrase)' : 'Secret Recovery Phrase Backup'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                {isVN 
                  ? 'Cụm 12 từ khóa mật giúp bạn phục hồi toàn bộ tài sản khi đổi thiết bị. Không bao giờ chia sẻ cho bất kỳ ai!' 
                  : '12-word master secret key to recover all wallet assets on any device. Never disclose to anyone.'}
              </p>
            </div>
          </div>

          <div className="self-end sm:self-center shrink-0">
            <button
              onClick={() => setIsBackupPhraseModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{isVN ? 'Xem Cụm Từ Khóa' : 'View Seed Phrase'}</span>
            </button>
          </div>
        </div>

      </div>

      {/* ── ACTIVE SECURITY SESSIONS BANNER ─────────────────────────────────── */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400">
            <Laptop className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <p className="font-extrabold text-slate-900 dark:text-white">
              {isVN ? 'Phiên Đăng Nhập An Toàn Hiện Tại' : 'Current Active Secure Session'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              Chrome on MacOS • IP: 118.69.***.*** (Ho Chi Minh City, VN) • TLS 1.3
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>{isVN ? 'Được mã hóa E2E' : 'E2E Encrypted'}</span>
        </span>
      </div>

      {/* =========================================================================
          MODAL: BIOMETRIC SCANNER SIMULATOR (FACEID / TOUCHID)
      ========================================================================== */}
      {isBiometricPromptOpen && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-[2.5rem] p-8 max-w-sm w-full text-center space-y-6 shadow-2xl animate-in zoom-in-95 duration-200">
            
            <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
              <div className={`absolute inset-0 rounded-full border-2 ${
                biometricScanState === 'success' 
                  ? 'border-emerald-500 bg-emerald-500/10' 
                  : 'border-brand-cobalt/40 border-t-brand-cobalt animate-spin'
              }`} />

              <div className={`w-18 h-18 rounded-3xl flex items-center justify-center transition-all ${
                biometricScanState === 'success'
                  ? 'bg-emerald-500 text-white scale-110 shadow-lg shadow-emerald-500/30'
                  : 'bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400'
              }`}>
                {biometricScanState === 'success' ? (
                  <Check className="w-9 h-9" />
                ) : (
                  <Fingerprint className="w-9 h-9 animate-pulse" />
                )}
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                {biometricScanState === 'success'
                  ? (isVN ? 'Xác Thực Thành Công!' : 'Verified Successfully!')
                  : (isVN ? 'Đang Quét FaceID / Vân Tay...' : 'Scanning FaceID / Fingerprint...')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {biometricScanState === 'success'
                  ? (isVN ? 'Quyền truy cập ví đã được kích hoạt an toàn' : 'Secure biometric passkey confirmed')
                  : (isVN ? 'Vui lòng nhìn vào camera hoặc chạm ngón tay vào cảm biến' : 'Please look at camera or touch sensor')}
              </p>
            </div>

            <button
              onClick={() => setIsBiometricPromptOpen(false)}
              className="px-5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
            >
              {isVN ? 'Hủy bỏ' : 'Cancel'}
            </button>

          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: RECOVERY PHRASE VIEW
      ========================================================================== */}
      {isBackupPhraseModalOpen && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-[2rem] p-6 max-w-md w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Cụm Từ Khôi Phục Ví' : 'Secret Recovery Phrase'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    BIP-39 Standard • 12 Mnemonic Words
                  </p>
                </div>
              </div>

              <button 
                onClick={() => {
                  setIsBackupPhraseModalOpen(false);
                  setIsPhraseVisible(false);
                }}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isVN 
                  ? 'Tuyệt đối không chụp ảnh màn hình hoặc gửi 12 từ này cho bất kỳ ai, kể cả nhân viên hỗ trợ Prova.' 
                  : 'Never share these 12 words with anyone. Anyone with this phrase can steal your funds.'}
              </span>
            </div>

            <div className="relative p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className={`grid grid-cols-3 gap-2.5 ${!isPhraseVisible ? 'blur-sm select-none' : ''}`}>
                {sampleSeedPhrase.map((word, idx) => (
                  <div key={idx} className="p-2 bg-white dark:bg-[#182030] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 font-bold">{idx + 1}.</span>
                    <span className="text-xs font-mono font-extrabold text-slate-900 dark:text-white">{word}</span>
                  </div>
                ))}
              </div>

              {!isPhraseVisible && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/60 dark:bg-slate-900/60 backdrop-blur-xs rounded-2xl">
                  <button
                    onClick={() => setIsPhraseVisible(true)}
                    className="px-4 py-2 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isVN ? 'Nhấn để xem Cụm từ mật' : 'Click to Reveal Phrase'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                onClick={() => setIsPhraseVisible(!isPhraseVisible)}
                className="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {isPhraseVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{isPhraseVisible ? (isVN ? 'Ẩn từ khóa' : 'Hide') : (isVN ? 'Hiện từ khóa' : 'Show')}</span>
              </button>

              <button
                onClick={handleCopyPhrase}
                className="px-4 py-2 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {copiedPhrase ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedPhrase ? (isVN ? 'Đã sao chép 12 từ' : 'Copied!') : (isVN ? 'Sao chép 12 từ' : 'Copy All')}</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
