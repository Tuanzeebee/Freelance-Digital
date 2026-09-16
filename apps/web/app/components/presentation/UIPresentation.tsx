"use client";

import React from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, Cpu, Check, ExternalLink } from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';

export function SmartContractEscrowUI() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.2 }}
      className="bg-white/95 border border-[#0A2540]/10 p-5 rounded-2xl shadow-[0_8px_30px_rgba(10,37,64,0.05)] w-full max-w-[320px] relative overflow-hidden backdrop-blur-sm"
    >
      <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-[#0052FF] to-[#00D4B2]" />
      
      {/* Component Title */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-[#0052FF] animate-pulse" />
          <span className="text-[11px] font-bold tracking-wider text-[#0A2540]/60 uppercase font-mono">Smart Escrow Vault</span>
        </div>
        <span className="text-[10px] font-medium text-[#0052FF] bg-[#0052FF]/6 px-2 py-0.5 rounded font-mono">ID: #PROVA-982</span>
      </div>

      {/* Contract Details */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#0A2540]/55">Tài sản chuyển nhượng</span>
          <span className="text-xs font-bold text-[#0A2540]">Creative Assets Package</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#0A2540]/55">Bên ký quỹ (Escrow Agent)</span>
          <span className="text-xs font-bold text-[#0A2540] font-mono">prova.contract.sol</span>
        </div>
        <div className="h-[1px] bg-[#0A2540]/5 w-full my-1" />
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#0A2540]/55">Trạng thái</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
            <Check className="w-3 h-3 stroke-[3]" /> Đã khoá quỹ (Locked)
          </span>
        </div>
        <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-lg border border-slate-100 mt-1">
          <span className="text-xs font-medium text-[#0A2540]/70">Hợp đồng uỷ thác</span>
          <span className="text-sm font-bold text-[#0052FF] font-mono">4,500 USDC</span>
        </div>
      </div>
    </motion.div>
  );
}

export function NFTCertificateUI() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.4 }}
      className="bg-white/95 border border-[#0A2540]/10 p-5 rounded-2xl shadow-[0_12px_40px_rgba(10,37,64,0.06)] w-full max-w-[310px] relative overflow-hidden backdrop-blur-sm font-sans"
    >
      <div className="absolute top-3 right-3">
        <div className="flex items-center gap-1 text-[9px] font-extrabold tracking-widest text-[#0052FF] bg-[#0052FF]/10 px-2 py-0.5 rounded uppercase font-mono">
          ERC-721 Secure
        </div>
      </div>

      {/* Visual representation of an abstract license card */}
      <div className="w-full h-28 rounded-xl bg-gradient-to-br from-[#0A2540] to-[#1E3E62] p-4 relative overflow-hidden mb-4 flex flex-col justify-between">
        <div className="absolute top-[-20%] right-[-10%] w-24 h-24 rounded-full bg-white/5 border border-white/10" />
        <div className="absolute bottom-[-10%] left-[-10%] w-20 h-20 rounded-full bg-gradient-to-tr from-[#0052FF]/20 to-transparent blur-lg" />
        
        {/* Hologram stamp */}
        <div className="flex items-center justify-between">
          <LogoSVG className="w-6 h-6 filter brightness-0 invert opacity-90" />
          <span className="text-[10px] text-white/50 font-mono">STAMP #1049</span>
        </div>

        <div className="flex flex-col">
          <div className="text-[10px] font-bold text-white/50 tracking-wider font-mono">PROOF OF OWNERSHIP</div>
          <div className="text-sm font-bold text-white tracking-tight mt-0.5">Bản quyền số vĩnh viễn</div>
        </div>
      </div>

      {/* Verification audit path */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#0A2540]/65">Mã tài sản số</span>
          <span className="font-mono text-[#0A2540] font-semibold text-[11px]">0x7bB89...942c</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#0A2540]/65">Chữ ký số (IPFS)</span>
          <span className="font-mono text-[#0052FF] font-semibold text-[11px] flex items-center gap-1 hover:underline cursor-pointer">
            ipfs://QmT12... <ExternalLink className="w-2.5 h-2.5" />
          </span>
        </div>
        <div className="h-[1px] bg-[#0A2540]/5 w-full my-0.5" />
        <div className="flex items-center gap-1.5 text-[11px] text-[#0A2540]/70">
          <div className="w-2 h-2 rounded-full bg-[#E84142]" />
          <span>Xác thực trên chuỗi Avalanche C-Chain</span>
        </div>
      </div>
    </motion.div>
  );
}

export function AIMatchingUI() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.6 }}
      className="bg-white/95 border border-[#0A2540]/10 p-4.5 rounded-2xl shadow-[0_10px_35px_rgba(10,37,64,0.06)] w-full max-w-[320px] relative overflow-hidden backdrop-blur-sm"
    >
      <div className="flex items-center justify-between mb-3.5">
        <span className="text-[10px] font-bold tracking-wider text-[#0A2540]/60 uppercase font-mono flex items-center gap-1">
          <Cpu className="w-3 h-3 text-[#0052FF]" /> AI Match Engine V2
        </span>
        <span className="text-[11px] font-extrabold text-[#0052FF] bg-[#0052FF]/8 px-2 py-0.5 rounded-full">
          98.6% Match Score
        </span>
      </div>

      {/* Target specs */}
      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#0052FF]/10 flex items-center justify-center text-[#0052FF] font-black text-xs font-mono">
            FD
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-bold text-[#0A2540]">Senior UX Engineer</span>
            <span className="text-[10px] text-[#0A2540]/50">Yêu cầu: Smart Contract UI integration</span>
          </div>
        </div>

        <div className="h-[1px] bg-[#0A2540]/5 w-full" />

        {/* Live matching evaluation metrics */}
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col bg-white p-1.5 rounded border border-slate-100 items-center justify-center">
            <span className="text-[9px] text-[#0A2540]/45">Kỹ năng</span>
            <span className="text-[11px] font-bold text-[#0052FF]">99%</span>
          </div>
          <div className="flex flex-col bg-white p-1.5 rounded border border-slate-100 items-center justify-center">
            <span className="text-[9px] text-[#0A2540]/45">Tiến độ</span>
            <span className="text-[11px] font-bold text-[#0052FF]">100%</span>
          </div>
          <div className="flex flex-col bg-white p-1.5 rounded border border-slate-100 items-center justify-center">
            <span className="text-[9px] text-[#0A2540]/45">Giao dịch</span>
            <span className="text-[11px] font-bold text-[#0052FF]">Verified</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function BlockchainVerifiedNodeUI() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5, delay: 0.7 }}
      className="bg-[#0A2540] text-white p-4 rounded-xl shadow-xl w-60 border border-white/10 relative overflow-hidden"
    >
      <div className="absolute top-0 right-0 w-12 h-12 bg-white/5 rounded-full blur-md" />
      <div className="flex items-center gap-2 mb-2">
        <ShieldCheck className="w-4.5 h-4.5 text-[#0052FF] fill-white" />
        <span className="text-[10px] font-mono tracking-widest text-[#0052FF] font-extrabold uppercase">Audit Node Status</span>
      </div>
      <div className="text-[11px] text-white/80 font-mono tracking-tight flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span>Block Hash:</span>
          <span className="text-[#0052FF] font-bold">#6820ffc</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Consensus:</span>
          <span className="text-emerald-400 font-bold">Verified ok</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Latency:</span>
          <span className="text-white/60">0.02ms</span>
        </div>
      </div>
    </motion.div>
  );
}
