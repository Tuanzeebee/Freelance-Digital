"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Check, 
  ExternalLink, 
  Copy, 
  Music, 
  Palette, 
  ChevronRight, 
  ChevronLeft,
  Lock
} from 'lucide-react';

interface NFTItem {
  id: string;
  title: string;
  type: string;
  owner: string;
  ownerName: string;
  verifiedDate: string;
  ipfsHash: string;
  tokenStandard: string;
  avatarBg: string;
  avatarText: string;
  gradient: string;
  tokenId: string;
  visualType: 'code' | 'design' | 'audio' | 'contract';
}

const NFT_ITEMS: NFTItem[] = [
  {
    id: '1',
    title: 'Aurora Consensus Protocol v2',
    type: 'Source Code (Solidity)',
    owner: '0x8fC99bDe502128c16d56d101fc0981a8c3d94a9d',
    ownerName: 'Sarah Jenkins',
    verifiedDate: '25-05-2026 14:32:10 UTC',
    ipfsHash: 'QmPY9H8XT91vXoW8VbY1p9U7c2Y98fJ2aD3v5G',
    tokenStandard: 'ERC-721 Proof of Deliverable',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'SJ',
    gradient: 'from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    tokenId: 'ID: AUR-9901',
    visualType: 'code'
  },
  {
    id: '2',
    title: 'FinTech Premium Design System',
    type: 'UI/UX Design Assets',
    owner: '0x3ab820A2F390c90238e83b401fc634a87c12b902',
    ownerName: 'Lê Thị Thanh Mai',
    verifiedDate: '02-06-2026 09:12:45 UTC',
    ipfsHash: 'QmZ4fN3Pf58k62Y3P8Xt12M9g8dC62QW3tG5d2',
    tokenStandard: 'ERC-721 Creative Asset',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'TM',
    gradient: 'from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    tokenId: 'ID: DSG-3204',
    visualType: 'design'
  },
  {
    id: '3',
    title: 'Solis Web3 Soundtrack (HQ Audio)',
    type: 'Encrypted Audio Track',
    owner: '0xcd50ef10da2026c483d28fa2fc1a2d5930fe30da',
    ownerName: 'Trần Hoàng Sơn',
    verifiedDate: '10-06-2026 21:05:18 UTC',
    ipfsHash: 'QmXy9E2ZaD2W8v6u8fC2Y1z9M8p7tG2S3uYt1q',
    tokenStandard: 'ERC-721 Media Right',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'HS',
    gradient: 'from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    tokenId: 'ID: SND-4702',
    visualType: 'audio'
  },
  {
    id: '4',
    title: 'Smart Escrow Core Contract v1.2',
    type: 'Solidity Dev Spec',
    owner: '0xe32820264bA5ffc320d588ac6820ffc10168b9ff',
    ownerName: 'Nguyễn Minh Anh',
    verifiedDate: '12-06-2026 02:40:55 UTC',
    ipfsHash: 'QmRU98sYw12XbH3m2Y7zZ8QW87fR9a1B3vWq5P',
    tokenStandard: 'ERC-721 Escrow Trust',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'MA',
    gradient: 'from-[#0f172a] via-[#1e293b] to-[#0f172a]',
    tokenId: 'ID: ESC-1102',
    visualType: 'contract'
  }
];

export default function NFT3DShowcase({ lang }: { lang: 'VN' | 'EN' }) {
  const [activeIdx, setActiveIdx] = useState(1);
  const [copiedField, setCopiedField] = useState<{ id: string; field: 'owner' | 'ipfs' } | null>(null);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // Auto-advance cards every 4 seconds unless hovered
  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % NFT_ITEMS.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [isPaused]);

  const handleFieldCopy = (text: string, id: string, field: 'owner' | 'ipfs') => {
    navigator.clipboard.writeText(text);
    setCopiedField({ id, field });
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleNext = () => {
    setActiveIdx((prev) => (prev + 1) % NFT_ITEMS.length);
  };

  const handlePrev = () => {
    setActiveIdx((prev) => (prev - 1 + NFT_ITEMS.length) % NFT_ITEMS.length);
  };

  const shortenHex = (hex: string) => `${hex.slice(0, 6)}...${hex.slice(-4)}`;

  return (
    <div 
      className="w-full flex flex-col items-center select-none py-4"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* 3D Carousel Stage */}
      <div 
        className="relative w-full h-[460px] flex items-center justify-center overflow-visible"
        style={{ perspective: '1100px' }}
      >
        {NFT_ITEMS.map((item, index) => {
          const total = NFT_ITEMS.length;
          let offset = index - activeIdx;
          if (offset < -Math.floor(total / 2)) offset += total;
          if (offset > Math.floor(total / 2)) offset -= total;

          const isCenter = offset === 0;
          const rotateYAngle = offset * -32;
          const xTranslation = offset * 260; 
          const zDepth = -Math.abs(offset) * 120;
          const scaleValue = isCenter ? 1 : 0.82;
          const zIdx = 10 - Math.abs(offset);
          const opacityValue = Math.abs(offset) > 1.5 ? 0 : 1;

          return (
            <motion.div
              key={item.id}
              style={{
                zIndex: zIdx,
                transformStyle: 'preserve-3d',
              }}
              animate={{
                x: xTranslation,
                z: zDepth,
                rotateY: rotateYAngle,
                scale: scaleValue,
                opacity: opacityValue,
              }}
              transition={{
                type: 'spring',
                stiffness: 120,
                damping: 20,
              }}
              className={`absolute w-[300px] h-[390px] rounded-3xl overflow-hidden ${
                isCenter 
                  ? 'border border-white/10 shadow-[0_16px_48px_rgba(0,0,0,0.55),_0_0_32px_rgba(0,82,255,0.07)]' 
                  : 'shadow-md border border-white/5 cursor-pointer filter brightness-50 hover:brightness-75 transition-all duration-300'
              }`}
              onClick={() => {
                if (!isCenter) setActiveIdx(index);
              }}
              onMouseEnter={() => isCenter && setHoveredCardId(item.id)}
              onMouseLeave={() => setHoveredCardId(null)}
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${item.gradient} -z-20`} />
              
              {/* Card Main Container */}
              <div className="w-full h-full p-6 flex flex-col justify-between relative text-white">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-full bg-gradient-to-br ${item.avatarBg} flex items-center justify-center font-bold text-xs`}>
                      {item.avatarText}
                    </div>
                    <div className="flex flex-col text-left">
                      <span className="text-xs font-black leading-none">{item.ownerName}</span>
                      <span className="text-[9px] text-white/50 leading-none mt-1">{shortenHex(item.owner)}</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono tracking-wider font-extrabold text-[#00D4B2] bg-[#00D4B2]/10 px-2 py-0.5 rounded border border-[#00D4B2]/15">
                    {item.tokenId}
                  </span>
                </div>

                <div className="flex-1 w-full flex items-center justify-center my-4 overflow-hidden rounded-xl border border-white/5 bg-slate-950/40 backdrop-blur-[2px] p-4 min-h-[140px]">
                  {item.visualType === 'code' && (
                    <div className="w-full h-full flex flex-col justify-between text-left">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono tracking-wider text-[#00D4B2] font-black uppercase">STATUS: SECURE</span>
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      
                      <div className="flex flex-col items-center justify-center py-2 bg-white/[0.03] rounded-xl border border-white/5 my-1">
                        <ShieldCheck className="w-8 h-8 text-[#00D4B2]" />
                        <span className="text-[10px] uppercase font-bold tracking-wider text-white mt-1">
                          {lang === 'VN' ? 'MÃ NGUỒN AN TOÀN' : 'SECURED CODE'}
                        </span>
                        <span className="text-[8px] font-mono text-white/50 mt-0.5">
                          L2 Security Audited
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1 text-[8px] text-white/70 font-mono mt-1 pt-1.5 border-t border-white/5">
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>Vuln. Free</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>Audit Verified</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.visualType === 'design' && (
                    <div className="w-full h-full flex flex-col justify-between text-left">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono tracking-wider text-blue-400 font-black uppercase">STATUS: COMPLETED</span>
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      
                      <div className="flex flex-col items-center justify-center py-2 bg-white/[0.03] rounded-xl border border-white/5 my-1">
                        <Palette className="w-8 h-8 text-blue-400" />
                        <span className="text-[10px] uppercase font-bold tracking-wider text-white mt-1">
                          {lang === 'VN' ? 'BẢN THIẾT KẾ UI/UX' : 'UI/UX DELIVERABLE'}
                        </span>
                        <span className="text-[8px] font-mono text-white/50 mt-0.5">
                          Figma Verified Vectors
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1 text-[8px] text-white/70 font-mono mt-1 pt-1.5 border-t border-white/5">
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>52 Screens</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>Layout Clean</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.visualType === 'audio' && (
                    <div className="w-full h-full flex flex-col justify-between text-left">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono tracking-wider text-purple-400 font-black uppercase">STATUS: LICENSED</span>
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      
                      <div className="flex flex-col items-center justify-center py-2 bg-white/[0.03] rounded-xl border border-white/5 my-1">
                        <Music className="w-8 h-8 text-purple-400" />
                        <span className="text-[10px] uppercase font-bold tracking-wider text-white mt-1">
                          {lang === 'VN' ? 'BẢN QUYỀN TRUYỀN THÔNG' : 'ENCRYPTED AUDIO'}
                        </span>
                        <span className="text-[8px] font-mono text-white/50 mt-0.5">
                          Uncompressed Studio WAV
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1 text-[8px] text-white/70 font-mono mt-1 pt-1.5 border-t border-white/5">
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>HQ Stereo</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>Copyrighted</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.visualType === 'contract' && (
                    <div className="w-full h-full flex flex-col justify-between text-left">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono tracking-wider text-amber-500 font-black uppercase">STATUS: ESCROWED</span>
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      
                      <div className="flex flex-col items-center justify-center py-2 bg-white/[0.03] rounded-xl border border-white/5 my-1">
                        <Lock className="w-8 h-8 text-amber-400" />
                        <span className="text-[10px] uppercase font-bold tracking-wider text-white mt-1">
                          {lang === 'VN' ? 'KÝ QUỸ THÀNH CÔNG' : 'SECURED SETTLEMENT'}
                        </span>
                        <span className="text-[8px] font-mono text-emerald-400 font-black mt-0.5">
                          Value: $15,000 USDC
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1 text-[8px] text-white/70 font-mono mt-1 pt-1.5 border-t border-white/5">
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>P2P Disbursed</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                          <span>Multi-Sig Enabled</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col text-left gap-1 border-t border-white/10 pt-3">
                  <span className="text-[10px] uppercase tracking-wider text-white/50 font-mono font-medium leading-none">
                    {item.type}
                  </span>
                  <span className="text-sm font-black tracking-tight leading-snug line-clamp-1 mt-1">
                    {item.title}
                  </span>
                </div>
              </div>

              {/* Cryptographic Slide-up details panel (Triggered on hover or center node) */}
              <AnimatePresence>
                {hoveredCardId === item.id && isCenter && (
                  <motion.div
                    key="crypto-spec"
                    initial={{ opacity: 0, y: '100%' }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: '100%' }}
                    transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }}
                    className="absolute inset-0 bg-slate-950/95 backdrop-blur-md p-5 flex flex-col justify-between border border-white/20 rounded-3xl"
                  >
                    <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <span className="text-[10px] font-extrabold tracking-widest text-[#00D4B2] uppercase font-mono">
                          {lang === 'VN' ? 'Xác Minh On-Chain' : 'On-Chain Verified'}
                        </span>
                      </div>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    </div>

                    <div className="flex flex-col gap-3 py-2 flex-1 justify-center">
                      <div className="flex flex-col">
                        <span className="text-[8px] text-white/40 font-mono tracking-wider uppercase font-bold">
                          {lang === 'VN' ? 'Tên Tài Sản Bàn Giao' : 'Deliverable Name'}
                        </span>
                        <span className="text-xs font-black text-white line-clamp-1 mt-0.5">{item.title}</span>
                      </div>

                      <div className="flex items-center justify-between bg-white/[0.03] p-2 rounded-xl border border-white/10">
                        <div className="flex flex-col max-w-[80%]">
                          <span className="text-[8px] text-white/45 font-mono uppercase tracking-wider">
                            {lang === 'VN' ? 'Địa Chỉ Ví Nhận' : 'Owner Wallet Address'}
                          </span>
                          <span className="text-xs font-mono font-bold text-white mt-0.5 truncate">{item.owner}</span>
                        </div>
                        <button
                          onClick={() => handleFieldCopy(item.owner, item.id, 'owner')}
                          className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white/70 hover:text-white transition-all active:scale-95 shrink-0"
                          title="Copy Owner Address"
                        >
                          {copiedField?.id === item.id && copiedField?.field === 'owner' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-col">
                        <span className="text-[8px] text-white/40 font-mono tracking-wider uppercase font-bold">
                          {lang === 'VN' ? 'Ngày Xác Thực' : 'Verified Date'}
                        </span>
                        <span className="text-2xs font-mono text-white/80 font-bold mt-0.5 bg-white/5 border border-white/5 py-1 px-2.5 rounded-lg w-fit">
                          {item.verifiedDate}
                        </span>
                      </div>

                      <div className="flex items-center justify-between bg-white/[0.03] p-2 rounded-xl border border-white/10">
                        <div className="flex flex-col max-w-[80%]">
                          <span className="text-[8px] text-white/45 font-mono uppercase tracking-wider">
                            {lang === 'VN' ? 'Mã Đính Kèm File IPFS' : 'IPFS Fingerprint Hash'}
                          </span>
                          <span className="text-2xs font-mono font-bold text-blue-400 truncate mt-0.5">{item.ipfsHash}</span>
                        </div>
                        <button
                          onClick={() => handleFieldCopy(item.ipfsHash, item.id, 'ipfs')}
                          className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white/70 hover:text-white transition-all active:scale-95 shrink-0"
                          title="Copy IPFS Hash"
                        >
                          {copiedField?.id === item.id && copiedField?.field === 'ipfs' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/15 pt-2.5 text-[9px] font-mono text-white/50">
                      <span>{lang === 'VN' ? 'Chuẩn' : 'Standard'}: {item.tokenStandard.split(' ')[0]}</span>
                      <a 
                        href={`https://ipfs.io/ipfs/${item.ipfsHash}`} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="text-[#0052FF] font-bold hover:underline inline-flex items-center gap-0.5 bg-[#0052FF]/10 text-[9px] font-mono py-0.5 px-2 rounded-md border border-[#0052FF]/20"
                      >
                        {lang === 'VN' ? 'Xem File Gốc' : 'Verify IPFS File'} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>

      {/* Manual Controller Navigation arrows */}
      <div className="flex items-center gap-3.5 mt-2">
        <button
          onClick={handlePrev}
          className="w-10 h-10 rounded-full bg-bg-card border border-border-primary hover:border-brand-cobalt/35 text-text-primary shadow-sm hover:shadow-md hover:shadow-brand-cobalt/5 flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
          aria-label="Previous NFT"
        >
          <ChevronLeft className="w-5 h-5 text-text-muted hover:text-text-primary" />
        </button>
        <div className="flex gap-2 select-none">
          {NFT_ITEMS.map((_, i) => (
            <button
              key={i}
              onClick={() => {
                setActiveIdx(i);
              }}
              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                activeIdx === i ? 'w-6 bg-brand-cobalt' : 'w-2 bg-text-muted/30 hover:bg-text-muted/60'
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
        <button
          onClick={handleNext}
          className="w-10 h-10 rounded-full bg-bg-card border border-border-primary hover:border-brand-cobalt/35 text-text-primary shadow-sm hover:shadow-md hover:shadow-brand-cobalt/5 flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
          aria-label="Next NFT"
        >
          <ChevronRight className="w-5 h-5 text-text-muted hover:text-text-primary" />
        </button>
      </div>

      <div className="text-[11px] text-text-muted text-center max-w-md mt-5 leading-normal bg-bg-secondary p-3 rounded-2xl border border-border-primary/50 border-dashed relative overflow-hidden w-full">
        {isPaused && (
          <span className="absolute top-2.5 right-3 text-[8px] font-mono font-bold text-amber-500 tracking-normal flex items-center gap-1 uppercase bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
            <span className="w-1 h-1 rounded-full bg-amber-500 anymate-pulse" /> {lang === 'VN' ? 'ĐÃ TẠM DỪNG' : 'PAUSED'}
          </span>
        )}
        <span className="font-extrabold text-text-primary">💡 {lang === 'VN' ? 'Hướng dẫn' : 'Instruction'}:</span>{' '}
        {lang === 'VN' 
          ? 'Hệ thống tự động chuyển thẻ sau 4s. Rê chuột (hover) vào vùng này để TẠM DỪNG và xem bộ mã khóa cryptographic (IPFS CID, Owner) tại thẻ trung tâm.' 
          : 'Cards auto-advance every 4s. Hover over this section to PAUSE the timer and copy cryptographic fingerprints (IPFS CID, Owner) on the center card.'}
      </div>
    </div>
  );
}
