"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Lock, 
  FileText, 
  CheckCircle, 
  TrendingUp, 
  RotateCcw, 
  Flame, 
  Sparkles, 
  ShieldCheck, 
  Coins, 
  AlertCircle,
  X,
  Check,
  Code,
  Music,
  Palette,
  Box,
  type LucideIcon
} from 'lucide-react';

interface StakeOverviewViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToWallet?: () => void;
  onNavigateToEscrow?: () => void;
}

interface StakedAsset {
  id: string;
  name: string;
  sub: string;
  category: 'Design' | 'Music' | 'Code' | '3D';
  stakeAmount: number;
  stakeUnit: string;
  apy: number;
  status: 'locked' | 'unlocked_ready' | 'slashed';
  statusTextVN: string;
  statusTextEN: string;
  earnedReward: number;
  lockUntil: string;
  icon: LucideIcon;
  color: string;
}

interface StakeHistoryItem {
  id: string;
  type: 'stake' | 'unstake' | 'slash' | 'reward';
  typeName: string;
  amount: string;
  timestamp: string;
  icon: LucideIcon;
  iconBg: string;
  textColor: string;
}

export default function StakeOverviewView({
  lang = 'VN',
  theme: _theme = 'light',
  onNavigateToWallet
}: StakeOverviewViewProps) {
  const isVN = lang === 'VN';

  // Initial Staked Assets from Image
  const [stakedAssets, setStakedAssets] = useState<StakedAsset[]>([
    {
      id: 'asset-1',
      name: 'UI Design Premium',
      sub: 'Dự án',
      category: 'Design',
      stakeAmount: 0.80,
      stakeUnit: 'ETH',
      apy: 12.5,
      status: 'locked',
      statusTextVN: 'Đang lock',
      statusTextEN: 'Locked',
      earnedReward: 0.045,
      lockUntil: '15/06/2025',
      icon: Palette,
      color: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
    },
    {
      id: 'asset-2',
      name: 'Music Beat Pack',
      sub: 'Dự án',
      category: 'Music',
      stakeAmount: 0.50,
      stakeUnit: 'ETH',
      apy: 10.2,
      status: 'locked',
      statusTextVN: 'Đang lock',
      statusTextEN: 'Locked',
      earnedReward: 0.021,
      lockUntil: '22/06/2025',
      icon: Music,
      color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800'
    },
    {
      id: 'asset-3',
      name: 'Code Template Pro',
      sub: 'Dự án',
      category: 'Code',
      stakeAmount: 1.20,
      stakeUnit: 'ETH',
      apy: 8.7,
      status: 'locked',
      statusTextVN: 'Đang lock',
      statusTextEN: 'Locked',
      earnedReward: 0.089,
      lockUntil: '05/06/2025',
      icon: Code,
      color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800'
    },
    {
      id: 'asset-4',
      name: '3D Character Model',
      sub: 'Dự án',
      category: '3D',
      stakeAmount: 0.75,
      stakeUnit: 'ETH',
      apy: 9.1,
      status: 'locked',
      statusTextVN: 'Đang lock',
      statusTextEN: 'Locked',
      earnedReward: 0.038,
      lockUntil: '18/06/2025',
      icon: Box,
      color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
    },
    {
      id: 'asset-5',
      name: 'Brand Identity Vector Suite',
      sub: 'Dự án',
      category: 'Design',
      stakeAmount: 0.50,
      stakeUnit: 'ETH',
      apy: 14.0,
      status: 'unlocked_ready',
      statusTextVN: 'Đã hoàn tất (Sẵn sàng rút)',
      statusTextEN: 'Completed (Ready to claim)',
      earnedReward: 0.072,
      lockUntil: '01/05/2025 (Đã mở khóa)',
      icon: Palette,
      color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
    }
  ]);

  // Initial Stake History from Image
  const [stakeHistory, setStakeHistory] = useState<StakeHistoryItem[]>([
    {
      id: 'hist-1',
      type: 'stake',
      typeName: 'Stake',
      amount: '+ 1.20 ETH',
      timestamp: '20/05/2025 14:32',
      icon: Lock,
      iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      textColor: 'text-emerald-600 dark:text-emerald-400'
    },
    {
      id: 'hist-2',
      type: 'unstake',
      typeName: 'Unstake',
      amount: '- 0.75 ETH',
      timestamp: '18/05/2025 10:15',
      icon: RotateCcw,
      iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      textColor: 'text-blue-600 dark:text-blue-400'
    },
    {
      id: 'hist-3',
      type: 'slash',
      typeName: 'Slash',
      amount: '- 0.25 ETH',
      timestamp: '16/05/2025 09:40',
      icon: Flame,
      iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
      textColor: 'text-rose-600 dark:text-rose-400'
    },
    {
      id: 'hist-4',
      type: 'reward',
      typeName: 'Reward',
      amount: '+ 0.15 ETH',
      timestamp: '14/05/2025 12:22',
      icon: Sparkles,
      iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      textColor: 'text-purple-600 dark:text-purple-400'
    }
  ]);

  // Modal State for Unstake
  const [selectedAssetForUnstake, setSelectedAssetForUnstake] = useState<StakedAsset | null>(null);
  const [unstakeAmount, setUnstakeAmount] = useState<string>('');
  const [isUnstakingInProgress, setIsUnstakingInProgress] = useState<boolean>(false);
  const [unstakeSuccessMessage, setUnstakeSuccessMessage] = useState<string | null>(null);

  // Compute Total Stats
  const totalLockedEth = stakedAssets.reduce((sum, item) => sum + item.stakeAmount, 0);
  const activeAssetsCount = stakedAssets.filter(item => item.status === 'locked').length;
  const completedAssetsCount = 12; // Static total completed count matching image

  // Execute Unstake
  const handleConfirmUnstake = () => {
    if (!selectedAssetForUnstake) return;
    
    setIsUnstakingInProgress(true);

    setTimeout(() => {
      const amountNum = parseFloat(unstakeAmount) || selectedAssetForUnstake.stakeAmount;
      
      // Update asset list
      setStakedAssets(prev => prev.map(a => {
        if (a.id === selectedAssetForUnstake.id) {
          const newAmount = Math.max(0, a.stakeAmount - amountNum);
          return {
            ...a,
            stakeAmount: Number(newAmount.toFixed(2)),
            status: newAmount === 0 ? 'unlocked_ready' : a.status
          };
        }
        return a;
      }));

      // Add to Stake History
      const newHistoryItem: StakeHistoryItem = {
        id: `hist-${Date.now()}`,
        type: 'unstake',
        typeName: 'Unstake',
        amount: `- ${amountNum.toFixed(2)} ETH`,
        timestamp: new Date().toLocaleString('en-GB', { hour12: false }),
        icon: RotateCcw,
        iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
        textColor: 'text-blue-600 dark:text-blue-400'
      };

      setStakeHistory(prev => [newHistoryItem, ...prev]);
      setIsUnstakingInProgress(false);
      setUnstakeSuccessMessage(
        isVN 
          ? `Rút thành công ${amountNum.toFixed(2)} ETH về ví an toàn!` 
          : `Successfully unstaked ${amountNum.toFixed(2)} ETH to your wallet!`
      );

      setTimeout(() => {
        setUnstakeSuccessMessage(null);
        setSelectedAssetForUnstake(null);
      }, 1500);
    }, 1200);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* ----------------- HEADER ----------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            Stake Overview
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
            {isVN 
              ? 'Quản lý số dư stake và nhận thưởng từ nền tảng' 
              : 'Manage staked balances and claim yield rewards from the platform'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 font-mono">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            APY Pool: 8.7% - 14.0%
          </span>
        </div>
      </div>

      {/* ----------------- 3 METRIC CARDS (EXACT MATCH TO IMAGE) ----------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        
        {/* Card 1: Tổng stake đang lock */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Tổng stake đang lock' : 'Total locked stake'}
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white font-mono mt-2 tracking-tight">
              {totalLockedEth.toFixed(2)} ETH
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              ≈ ${(totalLockedEth * 3424.13).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
        </div>

        {/* Card 2: Đang hoạt động */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Đang hoạt động' : 'Active staking'}
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white font-mono mt-2 tracking-tight">
              {activeAssetsCount} assets
            </h3>
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              {isVN ? 'Sinh lời ổn định' : 'Yielding active'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        {/* Card 3: Đã hoàn tất */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {isVN ? 'Đã hoàn tất' : 'Completed stakes'}
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white font-mono mt-2 tracking-tight">
              {completedAssetsCount} assets
            </h3>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
              {isVN ? 'Hoàn trả 100% không vi phạm' : '100% returned zero-slashed'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>

      </div>

      {/* ----------------- MAIN SPLIT: CHI TIẾT THEO TỪNG ASSET (2/3) & LỊCH SỬ STAKE (1/3) ----------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2/3: Chi tiết theo từng asset */}
        <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                  {isVN ? 'Chi tiết theo từng asset' : 'Per-Asset Breakdown'}
                </h2>
                <p className="text-xs font-semibold text-slate-400 mt-0.5">
                  {isVN ? 'Danh sách tài sản đang ký quỹ bảo đảm và lãi suất APY' : 'Secured staked assets and accumulated APY reward'}
                </p>
              </div>
            </div>

            {/* Asset Table matching image */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3">{isVN ? 'Asset' : 'Asset'}</th>
                    <th className="py-3 px-3">{isVN ? 'Loại' : 'Type'}</th>
                    <th className="py-3 px-3">{isVN ? 'Stake amount' : 'Stake amount'}</th>
                    <th className="py-3 px-3">{isVN ? 'APY (ước tính)' : 'APY (est.)'}</th>
                    <th className="py-3 px-3">{isVN ? 'Trạng thái' : 'Status'}</th>
                    <th className="py-3 px-3 text-right">{isVN ? 'Action' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-semibold">
                  {stakedAssets.map((asset) => {
                    const IconComp = asset.icon;
                    return (
                      <tr 
                        key={asset.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        {/* Asset name + category icon */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${asset.color}`}>
                              <IconComp className="w-4 h-4" />
                            </div>
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {asset.name}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {asset.sub}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Loại */}
                        <td className="py-3.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {asset.category}
                        </td>

                        {/* Stake amount */}
                        <td className="py-3.5 px-3 whitespace-nowrap font-mono font-bold text-slate-900 dark:text-white">
                          {asset.stakeAmount.toFixed(2)} {asset.stakeUnit}
                        </td>

                        {/* APY */}
                        <td className="py-3.5 px-3 whitespace-nowrap font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {asset.apy}%
                        </td>

                        {/* Trạng thái */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {asset.status === 'locked' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              {isVN ? asset.statusTextVN : asset.statusTextEN}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                              <Check className="w-3 h-3 text-blue-500" />
                              {isVN ? asset.statusTextVN : asset.statusTextEN}
                            </span>
                          )}
                        </td>

                        {/* Action: Rút stake */}
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => {
                              setSelectedAssetForUnstake(asset);
                              setUnstakeAmount(asset.stakeAmount.toString());
                            }}
                            className="px-3 py-1.5 rounded-xl border border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-500 dark:hover:text-white text-xs font-extrabold transition-all cursor-pointer shadow-xs active:scale-95"
                          >
                            {isVN ? 'Rút stake' : 'Unstake'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              {isVN ? 'Tất cả tài sản được bảo chứng bởi Smart Contract Escrow' : 'All staked balances secured via Decentralized Smart Contract'}
            </span>
            <span className="font-mono">Gas: 0.0012 AVAX / TX</span>
          </div>
        </div>

        {/* Right 1/3: Lịch sử stake */}
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white mb-1">
              {isVN ? 'Lịch sử stake' : 'Staking History'}
            </h2>
            <p className="text-xs font-semibold text-slate-400 mb-5">
              {isVN ? 'Nhật ký nạp, rút, thưởng và phạt on-chain' : 'On-chain log of stakes, unstakes, rewards & slashes'}
            </p>

            {/* List matching image */}
            <div className="space-y-4">
              {stakeHistory.map((item) => {
                const IconComponent = item.icon;
                return (
                  <div 
                    key={item.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/70 hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.iconBg}`}>
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900 dark:text-white text-xs">
                          {item.typeName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {item.timestamp}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className={`font-mono font-bold text-xs ${item.textColor}`}>
                        {item.amount}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              onClick={onNavigateToWallet}
              className="w-full py-2.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Coins className="w-3.5 h-3.5 text-amber-500" />
              <span>{isVN ? 'Quản lý Ví Staking' : 'Manage Staking Wallet'}</span>
            </button>
          </div>
        </div>

      </div>

      {/* ----------------- UNSTAKE INTERACTIVE MODAL ----------------- */}
      <AnimatePresence>
        {selectedAssetForUnstake && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative"
            >
              <button
                onClick={() => setSelectedAssetForUnstake(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <RotateCcw className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Rút Stake về Ví Web3' : 'Unstake to Web3 Wallet'}
                  </h3>
                  <p className="text-xs font-semibold text-slate-400">{selectedAssetForUnstake.name}</p>
                </div>
              </div>

              {unstakeSuccessMessage ? (
                <div className="p-6 text-center space-y-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl">
                  <div className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto">
                    <Check className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    {unstakeSuccessMessage}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">{isVN ? 'Đang ký quỹ' : 'Current Staked'}:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {selectedAssetForUnstake.stakeAmount} {selectedAssetForUnstake.stakeUnit}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{isVN ? 'Lãi APY tích lũy' : 'Earned Yield'}:</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        +{selectedAssetForUnstake.earnedReward} ETH
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{isVN ? 'Hạn mở khóa' : 'Unlock Period'}:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {selectedAssetForUnstake.lockUntil}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      {isVN ? 'Số lượng rút (ETH)' : 'Unstake Amount (ETH)'}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        max={selectedAssetForUnstake.stakeAmount}
                        value={unstakeAmount}
                        onChange={(e) => setUnstakeAmount(e.target.value)}
                        className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                        placeholder="0.00"
                      />
                      <button
                        type="button"
                        onClick={() => setUnstakeAmount(selectedAssetForUnstake.stakeAmount.toString())}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[10px] font-extrabold uppercase rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 cursor-pointer"
                      >
                        MAX
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {isVN 
                        ? 'Rút stake trước hạn có thể chịu phí gas mạng 0.001 ETH.' 
                        : 'Early unstaking may incur standard L2 network gas fee of 0.001 ETH.'}
                    </span>
                  </div>

                  <div className="pt-2 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedAssetForUnstake(null)}
                      className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      {isVN ? 'Hủy' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={isUnstakingInProgress || !unstakeAmount || parseFloat(unstakeAmount) <= 0}
                      onClick={handleConfirmUnstake}
                      className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold rounded-xl shadow-md shadow-blue-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isUnstakingInProgress ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                          <span>{isVN ? 'Đang xử lý...' : 'Processing...'}</span>
                        </>
                      ) : (
                        <span>{isVN ? 'Xác nhận rút stake' : 'Confirm Unstake'}</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
