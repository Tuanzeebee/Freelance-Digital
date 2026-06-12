"use client";

import { useState, useEffect } from 'react';
import { motion, AnimatePresence, useScroll, useSpring } from 'motion/react';
import {
  CheckCircle2,
  ShieldCheck,
  Cpu,
  Award,
  ArrowRight,
  Globe,
  Activity,
  FileText,
  Layers,
  ChevronRight,
  TrendingUp,
  Users,
  ChevronLeft,
  Star,
  Quote,
  Target,
  FileCheck,
  Check,
  Lock,
  ExternalLink,
  Zap,
  BarChart3,
  Menu,
  X,
  Sun,
  Moon,
  Copy,
  Code,
  Music,
  Palette,
  Eye,
  FileCheck2
} from 'lucide-react';

// Custom Enterprise Logo SVG for FDASmart
const LogoSVG = ({ className = "w-8 h-8" }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    viewBox="0 0 256 256"
    fill="none"
  >
    <defs>
      <linearGradient id="logoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0052FF" />
        <stop offset="100%" stopColor="#0035A0" />
      </linearGradient>
    </defs>
    {/* Geometric, professional interlocking prism representing secure blockchain assets */}
    <path
      d="M128 20 L232 80 L232 176 L128 236 L24 176 L24 80 Z"
      stroke="url(#logoGrad)"
      strokeWidth="16"
      strokeLinejoin="round"
      fill="url(#logoGrad)"
      fillOpacity="0.08"
    />
    <path
      d="M128 80 L196 112 L196 160 L128 128 L128 80 Z"
      fill="url(#logoGrad)"
    />
    <path
      d="M60 112 L128 144 L128 192 L60 160 L60 112 Z"
      fill="url(#logoGrad)"
      opacity="0.9"
    />
    <path
      d="M128 144 L196 176 L128 208 L60 176 Z"
      fill="url(#logoGrad)"
      opacity="0.8"
    />
  </svg>
);

// High-fidelity vector logos for infrastructure partners with precise brand alignments
const AvalancheIcon = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 1503 1504"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="Avalanche"
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M1502.5 752C1502.5 1166.77 1166.27 1503 751.5 1503C336.734 1503 0.5 1166.77 0.5 752C0.5 337.234 336.734 1 751.5 1C1166.27 1 1502.5 337.234 1502.5 752ZM538.688 1050.86H392.94C362.314 1050.86 347.186 1050.86 337.962 1044.96C327.999 1038.5 321.911 1027.8 321.173 1015.99C320.619 1005.11 328.184 991.822 343.312 965.255L703.182 330.935C718.495 303.999 726.243 290.531 736.021 285.55C746.537 280.2 759.083 280.2 769.599 285.55C779.377 290.531 787.126 303.999 802.438 330.935L876.42 460.079L876.797 460.738C893.336 489.635 901.723 504.289 905.385 519.669C909.443 536.458 909.443 554.169 905.385 570.958C901.695 586.455 893.393 601.215 876.604 630.549L687.573 964.702L687.084 965.558C670.436 994.693 661.999 1009.46 650.306 1020.6C637.576 1032.78 622.263 1041.63 605.474 1046.62C590.161 1050.86 573.004 1050.86 538.688 1050.86ZM906.75 1050.86H1115.59C1146.4 1050.86 1161.9 1050.86 1171.13 1044.78C1181.09 1038.32 1187.36 1027.43 1187.92 1015.63C1188.45 1005.1 1181.05 992.33 1166.55 967.307C1166.05 966.455 1165.55 965.588 1165.04 964.706L1060.43 785.75L1059.24 783.735C1044.54 758.877 1037.12 746.324 1027.59 741.472C1017.08 736.121 1004.71 736.121 994.199 741.472C984.605 746.453 976.857 759.552 961.544 785.934L857.306 964.891L856.949 965.507C841.69 991.847 834.064 1005.01 834.614 1015.81C835.352 1027.62 841.44 1038.5 851.402 1044.96C860.443 1050.86 875.94 1050.86 906.75 1050.86Z"
    />
  </svg>
)

const ChainlinkIcon = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="Chainlink"
  >
    <path d="M12 0L9.798 1.266l-6 3.468L1.596 6v12l2.202 1.266 6.055 3.468L12.055 24l2.202-1.266 5.945-3.468L22.404 18V6l-2.202-1.266-6-3.468zM6 15.468V8.532l6-3.468 6 3.468v6.936l-6 3.468z" />
  </svg>
)
const IPFSIcon = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="IPFS"
  >
    <path d="M12 0L1.608 6v12L12 24l10.392-6V6zm-1.073 1.445h.001a1.8 1.8 0 002.138 0l7.534 4.35a1.794 1.794 0 000 .403l-7.535 4.35a1.8 1.8 0 00-2.137 0l-7.536-4.35a1.795 1.795 0 000-.402zM21.324 7.4c.109.08.226.147.349.201v8.7a1.8 1.8 0 00-1.069 1.852l-7.535 4.35a1.8 1.8 0 00-.349-.2l-.009-8.653a1.8 1.8 0 001.07-1.851zm-18.648.048l7.535 4.35a1.8 1.8 0 001.069 1.852v8.7c-.124.054-.24.122-.349.202l-7.535-4.35a1.8 1.8 0 00-1.069-1.852v-8.7c.124-.054.24-.122.35-.202z" />
  </svg>
)

const OpenZeppelinIcon = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="OpenZeppelin"
  >
    <path d="M22.783 24H9.317l2.196-3.69a5.23 5.23 0 0 1 4.494-2.558h6.775ZM1.217 0h21.566l-3.718 6.247H1.217ZM9.76 9.763a5.73 5.73 0 0 1 4.92-2.795h4.01L8.498 24h-7.26Z" />
  </svg>
)

// ── NFT 3D Showcase Component ────────────────────────────────────────────────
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

function NFT3DShowcase({ lang }: { lang: 'VN' | 'EN' }) {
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
              <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:16px_16px] pointer-events-none opacity-40" />
              <div className="absolute -top-12 -right-12 w-28 h-28 bg-[#0052FF]/15 blur-2xl rounded-full" />

              <div className="w-full h-full p-5 flex flex-col justify-between relative text-white">
                <div className="flex items-center justify-between">
                  {/* Category Pill */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1 bg-white/5 border border-white/10 rounded-full text-[10px] font-bold text-[#00D4B2]">
                    {item.visualType === 'code' && <Code className="w-3 h-3" />}
                    {item.visualType === 'design' && <Palette className="w-3 h-3" />}
                    {item.visualType === 'audio' && <Music className="w-3 h-3" />}
                    {item.visualType === 'contract' && <FileCheck2 className="w-3 h-3" />}
                    <span>{item.type}</span>
                  </div>
                  <span className="text-[10px] uppercase font-mono font-bold tracking-widest text-white/40">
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

                <div className="flex flex-col gap-1 pr-1 border-t border-white/10 pt-3">
                  <h3 className="text-xs font-black tracking-tight text-white line-clamp-1">
                    {item.title}
                  </h3>
                  
                  <div className="flex items-center justify-between mt-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded-full bg-gradient-to-br ${item.avatarBg} flex items-center justify-center text-white font-bold text-[8px] font-mono uppercase`}>
                        {item.avatarText}
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-extrabold text-white/90 line-clamp-1">{item.ownerName}</span>
                        <span className="text-[8px] font-mono text-white/50">{shortenHex(item.owner)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 text-[9px] font-bold text-white/50 bg-white/5 px-1.5 py-0.5 rounded border border-white/10">
                      <ShieldCheck className="w-3 h-3 text-blue-400" />
                      <span>ERC-721</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Glossy Cryptographic Hover Overlay Cabinet */}
              <AnimatePresence>
                {hoveredCardId === item.id && (
                  <motion.div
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
                        referrerPolicy="no-referrer" 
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

      <div className="flex items-center justify-between w-full max-w-sm mt-3 border-t border-border-primary/50 pt-5">
        <button
          onClick={handlePrev}
          className="w-10 h-10 rounded-full bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
          aria-label="Prev NFT"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 select-none">
          {NFT_ITEMS.map((_, i) => (
            <button
              key={i}
              onClick={() => setActiveIdx(i)}
              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                activeIdx === i ? 'w-8 bg-[#0052FF]' : 'w-2 bg-text-muted/40 hover:bg-text-muted/60'
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>

        <button
          onClick={handleNext}
          className="w-10 h-10 rounded-full bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
          aria-label="Next NFT"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="text-[11px] text-text-muted text-center max-w-md mt-5 leading-normal bg-bg-secondary p-3 rounded-2xl border border-border-primary/50 border-dashed relative overflow-hidden w-full">
        {isPaused && (
          <span className="absolute top-2.5 right-3 text-[8px] font-mono font-bold text-amber-500 tracking-normal flex items-center gap-1 uppercase bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
            <span className="w-1 h-1 rounded-full bg-amber-500 animate-pulse" /> {lang === 'VN' ? 'ĐÃ TẠM DỪNG' : 'PAUSED'}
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

// ── Testimonials Carousel Component ─────────────────────────────────────────
interface Testimonial {
  name: string;
  role: { VN: string; EN: string };
  company: string;
  avatarBg: string;
  avatarText: string;
  metric: string;
  metricLabel: { VN: string; EN: string };
  rating: number;
  type: 'freelancer' | 'business';
  feedback: { VN: string; EN: string };
}

const TESTIMONIALS: Testimonial[] = [
  {
    name: 'Nguyễn Minh Anh',
    role: { VN: 'CTO & Đồng sáng lập', EN: 'CTO & Co-founder' },
    company: 'Veloce FinTech',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'MA',
    metric: '3.5s Settlement',
    metricLabel: { VN: 'Tốc độ thanh toán tức thì', EN: 'Instant settlement latency' },
    rating: 5,
    type: 'business',
    feedback: {
      VN: 'Tôi đã thử nghiệm dùng Smart Escrow của FDASmart để thuê đội ngũ phát triển Web3 của mình. Mọi quy trình ký quỹ và giải ngân đều tự động hóa. Khi code hoàn thành, node kiểm duyệt xác minh là tiền về ví freelancer ngay lập tức!',
      EN: 'We executed critical Web3 deliverables through FDASmart\'s smart escrow. All settlement terms were programmatically enforced. The moment code was verified, the escrow instantly disbursed USDC to our developers.'
    }
  },
  {
    name: 'Trần Hoàng Sơn',
    role: { VN: 'Chuyên gia Kiểm duyệt hợp đồng', EN: 'Senior Smart Contract Auditor' },
    company: 'Independent Auditor',
    avatarBg: 'from-emerald-500 to-teal-600',
    avatarText: 'HS',
    metric: '$12k+ Earned',
    metricLabel: { VN: 'Thu nhập qua FDASmart', EN: 'Total income via platform' },
    rating: 5,
    type: 'freelancer',
    feedback: {
      VN: 'Điều tuyệt vời nhất của FDASmart là tôi không bao giờ phải lo lắng về việc nợ lương. Hợp đồng thông minh lưu giữ quỹ và hệ thống AI kết nối đúng đối tác doanh nghiệp thực phẩm với yêu cầu rõ ràng.',
      EN: 'Decentralized trust means no chasing paychecks. The Solidity contract holds the escrow, and the AI matching matched me with high-caliber tech leaders dynamically. Truly game-changing for web3 developers.'
    }
  },
  {
    name: 'Sarah Jenkins',
    role: { VN: 'Trưởng bộ phận Sản phẩm', EN: 'VP of Product' },
    company: 'HyperChain Labs',
    avatarBg: 'from-purple-500 to-pink-600',
    avatarText: 'SJ',
    metric: '98% Match Rate',
    metricLabel: { VN: 'Tỷ lệ so khớp AI phù hợp', EN: 'Success matchmaking rate' },
    rating: 5,
    type: 'business',
    feedback: {
      VN: 'Hệ thống so khớp ngữ nghĩa dựa trên FAISS + Sentence-BERT thực sự kinh ngạc. Chúng tôi tìm thấy một kỹ sư bảo mật hoàn chỉnh trong vòng chưa đầy 12 giờ. Chữ ký số IPFS bảo vệ tuyệt đối bản quyền thiết kế.',
      EN: 'Their Sentence-BERT semantic matchmaker is astonishing. We sourced a compliance specialist in under 12 hours. The automated IPFS proof-of-work fingerprinting guarantees pure design copyright.'
    }
  },
  {
    name: 'Lê Thị Thanh Mai',
    role: { VN: 'Trưởng nhóm Thiết kế UI & 3D', EN: 'Lead UI/UX & 3D Artist' },
    company: 'Infinite Studio VN',
    avatarBg: 'from-amber-500 to-orange-600',
    avatarText: 'TM',
    metric: '100% IPFS Secured',
    metricLabel: { VN: 'Hạ tầng lưu trữ phi tập trung', EN: 'Decentralized secure storage' },
    rating: 5,
    type: 'freelancer',
    feedback: {
      VN: 'Lần đầu tiên tác phẩm thiết kế 3D của tôi được đính kèm fingerprint mã hóa trực tiếp vào NFT trên Avalanche C-Chain. Khách hàng xem trước, duyệt qua, và nhận tiền trong chớp mắt hoàn toàn an toàn.',
      EN: 'My UI assets are fingerprint-encoded to an ERC-721 token on absolute blockchain registers. Direct on-chain peer-to-peer verification has streamlined my client billing completely.'
    }
  }
];

function TestimonialCarousel({ lang }: { lang: 'VN' | 'EN' }) {
  const [activeTab, setActiveTab] = useState<'all' | 'freelancer' | 'business'>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [direction, setDirection] = useState<'left' | 'right'>('right');

  const filtered = TESTIMONIALS.filter(item => {
    if (activeTab === 'all') return true;
    return item.type === activeTab;
  });

  // Keep index in bound
  useEffect(() => {
    setActiveIdx(0);
    setProgress(0);
  }, [activeTab]);

  // Autoplay and automatic progress bar ticker
  useEffect(() => {
    if (isPaused) return;

    const timer = setInterval(() => {
      setProgress(p => {
        if (p >= 100) {
          handleNext();
          return 0;
        }
        return p + 1;
      });
    }, 60); // 60ms * 100 = 6s total slide duration

    return () => clearInterval(timer);
  }, [isPaused, filtered.length, activeIdx]);

  const handleNext = () => {
    setDirection('right');
    setProgress(0);
    setActiveIdx(prev => (prev + 1) % filtered.length);
  };

  const handlePrev = () => {
    setDirection('left');
    setProgress(0);
    setActiveIdx(prev => (prev - 1 + filtered.length) % filtered.length);
  };

  const currentItem = filtered[activeIdx];

  if (!currentItem) return null;

  return (
    <div
      className="w-full relative overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Tab Filter buttons */}
      <div className="flex flex-wrap justify-center gap-2 mb-10">
        {[
          { key: 'all', VN: 'Tất cả ý kiến', EN: 'All Reviews' },
          { key: 'business', VN: 'Khách hàng Doanh nghiệp', EN: 'Business Clients' },
          { key: 'freelancer', VN: 'Freelancers Công nghệ', EN: 'Tech Freelancers' }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 text-xs font-bold rounded-full border transition-all duration-300 relative overflow-hidden cursor-pointer ${activeTab === tab.key
              ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-[0_4px_12px_rgba(0,82,255,0.2)]'
              : 'bg-bg-card border-border-primary text-text-muted hover:text-text-primary hover:border-text-primary/30'
              }`}
          >
            {lang === 'VN' ? tab.VN : tab.EN}
          </button>
        ))}
      </div>

      {/* Main Single Card Frame */}
      <div className="w-full max-w-4xl mx-auto px-4">
        <div className="relative bg-bg-card border border-border-primary rounded-3xl p-6 sm:p-10 shadow-[0_12px_40px_rgba(0,0,0,0.06)] overflow-hidden transition-colors duration-300">

          {/* Accent dynamic light gradient bar */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2]" />

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentItem.name + activeTab}
              initial={{ opacity: 0, x: direction === 'right' ? 40 : -40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction === 'right' ? -40 : 40 }}
              transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              {/* Left column: Key platform metrics & verified badge */}
              <div className="lg:col-span-4 flex flex-col items-center lg:items-start text-center lg:text-left gap-4 lg:border-r lg:border-border-primary lg:pr-8">
                {/* Micro Verified Badge */}
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold tracking-wider uppercase font-mono border border-emerald-500/20 select-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                  On-Chain Verified
                </div>

                {/* Massive highlighted Metric */}
                <div className="mt-2">
                  <div className="text-3xl sm:text-4xl font-black text-text-primary tracking-tight font-mono bg-gradient-to-r from-[#0052FF] to-blue-500 bg-clip-text text-transparent">
                    {currentItem.metric}
                  </div>
                  <div className="text-[11px] font-semibold text-text-muted mt-1 uppercase tracking-wider leading-snug">
                    {lang === 'VN' ? currentItem.metricLabel.VN : currentItem.metricLabel.EN}
                  </div>
                </div>

                {/* On-Chain dummy hash payload to look incredibly professional / technical */}
                <div className="hidden sm:block text-[9px] font-mono text-text-muted/65 bg-bg-secondary p-2 rounded-lg border border-border-primary/50 w-full text-center">
                  <span className="text-brand-cobalt">PROVED ID:</span> {currentItem.name.slice(0, 3).toUpperCase()}-{currentItem.type.slice(0, 3).toUpperCase()}-2026
                </div>
              </div>

              {/* Right column: Content & Metadata */}
              <div className="lg:col-span-8 flex flex-col gap-5 relative">
                {/* Big citation quote mark background */}
                <Quote className="absolute -top-6 -left-4 w-12 h-12 text-blue-500/10 stroke-[2.5] select-none pointer-events-none" />

                {/* Five gold stars */}
                <div className="flex gap-1">
                  {[...Array(currentItem.rating)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 text-amber-500 fill-amber-500" />
                  ))}
                </div>

                {/* Feedback Body */}
                <p
                  className="text-sm sm:text-base text-text-primary font-medium leading-relaxed italic relative z-10"
                  style={{ minHeight: '80px' }}
                >
                  " {lang === 'VN' ? currentItem.feedback.VN : currentItem.feedback.EN} "
                </p>

                {/* User details footer */}
                <div className="flex items-center gap-3.5 mt-2">
                  {/* Avatar design with rich circular colors */}
                  <div className={`w-10 h-10 rounded-full bg-gradient-to-br ${currentItem.avatarBg} flex items-center justify-center text-white font-black text-xs font-mono shadow-md shadow-blue-500/10 shrink-0`}>
                    {currentItem.avatarText}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs sm:text-sm font-black text-text-primary">
                      {currentItem.name}
                    </span>
                    <span className="text-[11px] text-text-muted font-medium mt-0.5">
                      {lang === 'VN' ? currentItem.role.VN : currentItem.role.EN} • <span className="font-bold text-text-primary/70">{currentItem.company}</span>
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Carousel footer control tray */}
          <div className="flex items-center justify-between mt-8 pt-6 border-t border-border-primary/80">
            {/* Page dots indicators */}
            <div className="flex gap-1.5 select-none">
              {filtered.map((_, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setDirection(i > activeIdx ? 'right' : 'left');
                    setActiveIdx(i);
                    setProgress(0);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${activeIdx === i ? 'w-6 bg-brand-cobalt' : 'w-1.5 bg-text-muted/40 hover:bg-text-muted/70'
                    }`}
                  aria-label={`Go to slide ${i + 1}`}
                />
              ))}
            </div>

            {/* Micro Pause status indicator */}
            {isPaused && (
              <span className="text-[9px] font-mono text-amber-500/80 font-bold tracking-widest uppercase flex items-center gap-1">
                <span className="w-1 h-1 rounded-full bg-amber-500 animate-ping" /> PAUSED ON HOVER
              </span>
            )}

            {/* Prev/Next arrows controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrev}
                className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
                aria-label="Previous Slide"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={handleNext}
                className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
                aria-label="Next Slide"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Dynamic autoplay horizontal bottom timeline progress bar wrapper */}
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-border-primary/40">
            <div
              className="h-full bg-brand-cobalt/85 transition-all duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>

        </div>
      </div>
    </div>
  );
}


// ── Marquee ticker ─────────────────────────────────────────────────────────
function StatTicker() {
  const items = [
    { label: 'Giao dịch thành công', value: '10,241' },
    { label: 'Tổng giá trị khoá', value: '$12.4M' },
    { label: 'Freelancers đã xác minh', value: '8,500+' },
    { label: 'Độ hài lòng', value: '98.6%' },
    { label: 'Block cuối', value: '#6,820,441' },
    { label: 'Thời gian finality', value: '~1.2s' },
  ];
  const doubled = [...items, ...items];
  return (
    <div className="relative overflow-hidden border-y border-border-primary bg-bg-secondary py-3 select-none">
      <motion.div
        className="flex gap-12 whitespace-nowrap"
        animate={{ x: ['0%', '-50%'] }}
        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
      >
        {doubled.map((item, i) => (
          <span key={i} className="flex items-center gap-3 text-xs shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
            <span className="text-text-muted font-medium">{item.label}</span>
            <span className="font-bold text-text-primary font-mono">{item.value}</span>
          </span>
        ))}
      </motion.div>
    </div>
  );
}

const HOW_STEPS = [
  { num: '01', icon: <FileText className="w-5 h-5" />, title: 'Đăng tài sản số', desc: 'Upload source code, design, hoặc nhạc. Hệ thống tự sinh fingerprint và lưu hash lên IPFS.' },
  { num: '02', icon: <Cpu className="w-5 h-5" />, title: 'AI Matching tự động', desc: 'FAISS + Sentence-BERT ghép cặp buyer và seller dựa trên vector tương đồng ngữ nghĩa.' },
  { num: '03', icon: <Lock className="w-5 h-5" />, title: 'Smart Contract Escrow', desc: 'Thanh toán được khoá trong smart contract. Giải ngân tự động khi cả hai bên xác nhận.' },
  { num: '04', icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Mint', desc: 'Chứng chỉ ERC-721 được mint trên Avalanche C-Chain, ghi nhận quyền sở hữu vĩnh viễn.' },
];

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.65, ease: [0.215, 0.61, 0.355, 1] as any }
  }
};

// Global elegant scroll entrance animation variants for major homepage sections
const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.05,
    },
  },
};

const staggerItem = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.65,
      ease: [0.215, 0.61, 0.355, 1.0] as any, // Cinematic cubic-bezier easing
    },
  },
};

export default function Page() {
  const [lang, setLang] = useState<'VN' | 'EN'>('VN');
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('theme', theme);
    }
  }, [theme]);

  const navLinks = [
    { label: 'Sản phẩm', href: '#service' },
    { label: 'Giải pháp', href: '#solutions' },
    { label: 'Bảng giá', href: '#pricing' },
    { label: 'Tài liệu', href: '#docs' }
  ];

  return (
    <div
      id="fdasmart-root"
      className="relative w-full min-h-screen bg-bg-primary text-text-primary overflow-x-hidden flex flex-col transition-colors duration-350"
      style={{ fontFamily: 'var(--font-body)' }}
    >
      {/* Animated Top Progress Bar */}
      <motion.div
        id="scroll-progress-bar"
        className="fixed top-0 left-0 right-0 h-[3px] bg-brand-cobalt origin-left z-[100] pointer-events-none"
        style={{ scaleX }}
      />

      {/* Top clean global banner representing standard Korean Premium layout (Toss/Stripe style) */}
      <div className="w-full bg-[#0A2540] text-white/90 text-center py-2 px-4 text-xs font-medium tracking-wide flex items-center justify-center gap-1.5 relative z-40 select-none">
        <span className="inline-block px-1.5 py-0.5 bg-[#0052FF] text-white text-[9px] font-bold rounded mr-1">UPDATE</span>
        <span>FDASmart đã tích hợp nền tảng thanh toán tức thời Arbitrum L2 và Smart Escrow.</span>
        <a href="#solutions" className="underline hover:text-white inline-flex items-center gap-0.5 ml-1 font-semibold">Thử ngay <ChevronRight className="w-3.5 h-3.5" /></a>
      </div>

      {/* Main Header / Navbar */}
      <header className="relative z-35 w-full max-w-[1280px] mx-auto px-6 sm:px-8 py-5 flex items-center justify-between select-none">
        {/* Brand logo */}
        <a
          id="brand-header-logo"
          href="#"
          className="flex items-center gap-3.5 group transition-all duration-200"
        >
          <LogoSVG className="w-8 h-8 group-hover:scale-105 transition-transform duration-300" />
          <span
            className="text-2xl font-black bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text text-transparent tracking-tight transition-colors duration-300"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            FDASmart
          </span>
        </a>

        {/* Central Nav Links: Premium Asian FinTech inspired (Stripe / Toss aesthetic) */}
        <nav className="hidden md:flex items-center gap-8 lg:gap-10">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-sm font-semibold text-text-primary/90 hover:text-brand-cobalt transition-colors">{link.label}</a>
          ))}
        </nav>

        {/* Right Switcher & CTA */}
        <div className="flex items-center gap-4">
          {/* Global Dark Mode Toggle */}
          <button
            id="global-theme-toggle"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-bg-card border border-border-primary text-text-primary shadow-sm hover:border-brand-cobalt/40 transition-all cursor-pointer active:scale-90"
            title={theme === 'light' ? 'Mở Chế độ Tối' : 'Mở Chế độ Sáng'}
            aria-label="Toggle Global Theme"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-text-primary" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 rotate-12 transition-transform duration-300" />
            )}
          </button>

          <div className="relative">
            <button
              id="lang-menu-btn"
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-bg-card border border-border-primary hover:border-brand-cobalt/35 shadow-sm cursor-pointer text-xs font-bold tracking-wider text-text-primary transition-all active:scale-95"
            >
              <Globe className="w-3.5 h-3.5 text-text-muted" />
              <span>{lang}</span>
              <ChevronRight className={`w-3 h-3 text-text-muted/70 transition-transform duration-250 ${isLangMenuOpen ? "rotate-90" : ""}`} />
            </button>

            <AnimatePresence>
              {isLangMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40 cursor-default" onClick={() => setIsLangMenuOpen(false)} />
                  <motion.div
                    id="lang-selector-options"
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="absolute right-0 mt-2 z-50 w-28 bg-bg-card border border-border-primary rounded-2xl shadow-xl overflow-hidden py-1"
                  >
                    <button
                      onClick={() => { setLang('VN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'VN' ? 'bg-brand-cobalt/10 text-brand-cobalt text-white' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      Tiếng Việt
                    </button>
                    <button
                      onClick={() => { setLang('EN'); setIsLangMenuOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors ${lang === 'EN' ? 'bg-brand-cobalt/10 text-brand-cobalt text-white' : 'text-text-primary hover:bg-bg-secondary'}`}
                    >
                      English
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <a
              href="#login"
              className="text-xs font-bold text-text-primary hover:text-brand-cobalt px-3.5 py-2 rounded-full transition-colors"
            >
              Đăng nhập
            </a>
            <a
              href="#register"
              className="bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs px-4 py-2 rounded-full transition-colors shadow-sm"
            >
              Đăng ký
            </a>
          </div>

          {/* Trigger button for fine-tuned Mobile Slide-in Menu */}
          <button
            id="mobile-nav-toggle-btn"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex md:hidden items-center justify-center p-2 rounded-full hover:bg-bg-secondary transition-colors cursor-pointer text-text-primary"
            aria-label="Open Mobile Menu"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </header>

      {/* Slide-in Mobile Menu Sheet (AnimatePresence + Framer Motion) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            {/* Backdrop with elegant blur(4px) to blend into background */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="fixed inset-0 z-50 bg-[#0A2540]/40 backdrop-blur-[4px]"
              onClick={() => setIsMobileMenuOpen(false)}
            />

            {/* Slide-in Menu Sheet */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ ease: [0.22, 1, 0.36, 1], duration: 0.45 }}
              className="fixed right-0 top-0 w-[min(88vw,360px)] h-[100dvh] bg-bg-primary border-l border-border-primary shadow-[-12px_0_48px_rgba(0,0,0,0.25)] z-50 p-6 flex flex-col justify-between"
            >
              {/* Menu Content Wrapper */}
              <div>
                {/* Header (Logo + Close Button) */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <LogoSVG className="w-7 h-7" />
                    <span
                      className="text-xl font-black bg-gradient-to-r from-text-primary to-brand-cobalt bg-clip-text text-transparent tracking-tight"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      FDASmart
                    </span>
                  </div>
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 rounded-full hover:bg-bg-secondary transition-colors text-text-primary"
                    aria-label="Close Mobile Menu"
                  >
                    <X className="w-5.5 h-5.5" />
                  </button>
                </div>

                {/* 1px divider */}
                <div className="h-[1px] bg-border-primary w-full my-6" />

                {/* Staggered Navigation Links */}
                <nav className="flex flex-col gap-5">
                  {navLinks.map((link, i) => (
                    <motion.a
                      key={link.href}
                      href={link.href}
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.18 + i * 0.07, duration: 0.4, ease: "easeOut" }}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="text-base font-bold text-text-primary hover:text-brand-cobalt transition-colors py-1"
                    >
                      {link.label}
                    </motion.a>
                  ))}
                </nav>
              </div>

              {/* Bottom CTA Block */}
              <div className="flex flex-col gap-3 mt-auto">
                <div className="h-[1px] bg-border-primary w-full mb-4" />
                <a
                  href="#login"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-center text-sm font-bold text-text-primary hover:text-brand-cobalt bg-bg-secondary hover:bg-bg-secondary/80 py-3.5 rounded-xl transition-all"
                >
                  Đăng nhập
                </a>
                <a
                  href="#register"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center justify-center bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-[#0052FF]/10 hover:shadow-[#0052FF]/15"
                >
                  Đăng ký
                </a>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Hero with Fullscreen Background Video - Full bleeding viewport representation */}
      <main className="relative w-full min-h-[calc(100vh-120px)] flex flex-col justify-center overflow-hidden z-10">
        {/* Fullscreen Background Video covering the entire viewport/container */}
        <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none -z-10 bg-bg-primary transition-colors duration-300">
          <video
            className="absolute inset-0 w-full h-full object-cover opacity-100"
            src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260518_003132_8b7edcb6-c64d-4a52-a9ca-879942e122ad.mp4"
            autoPlay
            muted
            loop
            playsInline
          />
        </div>

        {/* Content Container (max-width 1280px) */}
        <div className="w-full max-w-[1280px] mx-auto px-6 sm:px-8 pt-10 pb-16">
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="flex flex-col items-start justify-center max-w-[640px]"
          >

            {/* Audit / Trust Badge Header */}
            <motion.div
              variants={staggerItem}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-cobalt/5 border border-brand-cobalt/15 text-brand-cobalt font-bold text-[11px] mb-6 uppercase tracking-wider select-none transition-all"
            >
              <CheckCircle2 className="w-4 h-4 text-brand-cobalt" />
              <span>Được kiểm toán độc lập • ISO 27001 Certified</span>
            </motion.div>

            {/* Headline with exact Asian marketplace wording */}
            <motion.h1
              variants={staggerItem}
              id="hero-vietnam-headline"
              className="text-text-primary font-extrabold tracking-tight text-left leading-[1.12] mb-6 transition-colors duration-300"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2.5rem, 5.25vw, 3.8rem)',
                letterSpacing: '-0.025em'
              }}
            >
              Freelance Digital Assets
              <br />
              <span className="bg-gradient-to-r from-brand-cobalt to-text-primary bg-clip-text text-transparent transition-all">Minh bạch. An toàn.</span>
              <br />
              <span className="text-brand-cobalt">Sở hữu vĩnh viễn.</span>
            </motion.h1>

            {/* Subheadline detailing AI Matching, Smart Contract and NFT Ownership */}
            <motion.p
              variants={staggerItem}
              className="text-text-muted font-normal text-left mb-8 max-w-[530px] transition-colors duration-300"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'clamp(1rem, 2.5vw, 1.15rem)',
                lineHeight: '1.65'
              }}
            >
              Nền tảng giao dịch tài sản số phi tập trung ưu việt châu Á. Tự động liên kết tài năng qua bộ máy <strong>AI Matching</strong>, bảo vệ dòng tiền bằng <strong>Smart Contract ký quỹ</strong> tin cậy và cấp chứng chỉ <strong>NFT Ownership</strong> bản quyền chuỗi khối vĩnh viễn.
            </motion.p>

            {/* Custom CTA Actions */}
            <motion.div
              variants={staggerItem}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full sm:w-auto mb-10 select-none"
            >
              <a
                id="btn-main-primary"
                href="#register"
                className="px-8 py-4 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold rounded-xl shadow-[0_10px_20px_rgba(0,82,255,0.15)] hover:shadow-[0_12px_24px_rgba(0,82,255,0.22)] transition-all duration-200 text-center text-sm tracking-wide flex items-center justify-center gap-2 group cursor-pointer"
              >
                <span>Bắt đầu ngay</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </a>

              <a
                id="btn-main-secondary"
                href="#solutions"
                className="px-8 py-4 bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/20 text-text-primary font-bold rounded-xl transition-all duration-200 text-center text-sm tracking-wide flex items-center justify-center cursor-pointer"
              >
                Tìm hiểu thêm
              </a>
            </motion.div>

            {/* Minimalist Trust Indicator with live state */}
            <motion.div
              variants={staggerItem}
              className="flex items-center gap-3 text-xs font-semibold text-text-primary/75 select-none bg-bg-card/85 border border-border-primary p-3 rounded-xl w-full max-w-[480px] shadow-sm transition-all duration-300"
            >
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>10,000+ Completed Projects verified on-chain in real-time</span>
            </motion.div>

          </motion.div>
        </div>
      </main>

      {/* ── TICKER ─────────────────────────────────────────────────────────── */}
      <StatTicker />

      {/* Brand Board style like Stripe / Linear image */}
      <motion.section
        variants={staggerContainer}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, margin: "-120px" }}
        className="relative z-10 bg-bg-secondary border-y border-border-primary py-14 select-none transition-colors duration-300"
      >
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8 text-center">
          <motion.span
            variants={staggerItem}
            className="text-xs font-extrabold uppercase tracking-widest text-[#0052FF] bg-[#0052FF]/8 px-3.5 py-1.5 rounded-full inline-block mb-8"
          >
            Hạ tầng bảo mật & Đối tác chiến lược
          </motion.span>

          <div className="flex flex-wrap items-center justify-center gap-5">
            {/* Avalanche */}
            <motion.div
              variants={staggerItem}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.99 }}
              className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
            >
              <AvalancheIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#E84142] transition-colors duration-300"/>
              <span className="text-[16px] font-black text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">Avalanche</span>
            </motion.div>
            {/* Chainlink */}
            <motion.div
              variants={staggerItem}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.99 }}
              className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
            >
              <ChainlinkIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#375BD2] transition-colors duration-300" />
              <span className="text-[16px] font-black text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">Chainlink</span>
            </motion.div>
            {/* IPFS */}
            <motion.div
              variants={staggerItem}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.99 }}
              className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
            >
              <IPFSIcon className="w-6 h-6 text-text-primary/70 group-hover:text-[#65C2CB] transition-colors duration-300" />
              <span className="text-[16px] font-black text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">IPFS DATA</span>
            </motion.div>
            {/* OpenZeppelin */}
            <motion.div
              variants={staggerItem}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.99 }}
              className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
            >
              <OpenZeppelinIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#4E5EE4] transition-colors duration-300" />
              <span className="text-[16px] font-black text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">OpenZeppelin</span>
            </motion.div>
          </div>
        </div>
      </motion.section>

      {/* ── HOW IT WORKS ───────────────────────────────────────────────────── */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-80px' }}
        className="py-20 bg-bg-primary select-none" id="solutions">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
          <motion.div variants={fadeUp} className="mb-14">
            <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">Cách hoạt động</span>
            <h2 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight mt-2 max-w-lg" style={{ fontFamily: 'var(--font-heading)' }}>
              Giao dịch tài sản số, hoàn chỉnh trong 4 bước
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {HOW_STEPS.map((step, i) => (
              <motion.div key={step.num} variants={fadeUp}
                className="group relative flex flex-col p-6 rounded-2xl bg-bg-card border border-border-primary hover:border-[#0052FF]/30 hover:shadow-[0_8px_24px_rgba(0,82,255,0.06)] transition-all duration-300">
                {/* Step connector line (desktop) */}
                {i < HOW_STEPS.length - 1 && (
                  <div className="hidden lg:block absolute top-[2.6rem] right-[-1.5rem] w-6 border-t border-dashed border-border-primary z-10" />
                )}
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[#0052FF]/10 flex items-center justify-center text-[#0052FF]">
                    {step.icon}
                  </div>
                  <span className="text-3xl font-black text-border-primary font-mono select-none">{step.num}</span>
                </div>
                <h3 className="text-sm font-bold text-text-primary mb-2">{step.title}</h3>
                <p className="text-xs text-text-muted leading-relaxed">{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── NFT 3D SHOWCASE SECTION ────────────────────────────────────────── */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-80px' }}
        className="py-20 bg-bg-secondary select-none border-t border-border-primary overflow-visible">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8 overflow-visible">
          <motion.div variants={fadeUp} className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">
              {lang === 'VN' ? 'Chứng chỉ On-Chain Thực tế' : 'Real-time On-chain Proof of Work'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight mt-2" style={{ fontFamily: 'var(--font-heading)' }}>
              {lang === 'VN'
                ? 'Minh họa tài sản số được mint dạng ERC-721'
                : 'Interactive NFT Deliverables Showcase'}
            </h2>
            <p className="text-xs sm:text-sm text-text-muted mt-2 max-w-lg mx-auto">
              {lang === 'VN'
                ? 'Mỗi sản phẩm bàn giao thành công đều được biến đổi thành NFT bảo vệ bản quyền, lưu trữ phi tập trung trên IPFS và Avalanche C-Chain.'
                : 'Every validated workspace delivery secures absolute copyright as an ERC-721 token fingerprint backed by distributed IPFS registries.'}
            </p>
          </motion.div>
          <NFT3DShowcase lang={lang} />
        </div>
      </motion.section>

      {/* ── TRUST BAR (dark) ───────────────────────────────────────────────── */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-80px' }}
        className="bg-[#0A2540] text-white py-14 border-t border-white/5">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
          <motion.div variants={fadeUp} className="text-center mb-10">
            <span className="text-[11px] font-extrabold tracking-widest text-[#0052FF] uppercase bg-white/5 py-1.5 px-4 rounded-full">Enterprise Trust Stack</span>
            <h2 className="text-xl font-bold mt-3 text-white">Cam kết Tính chuẩn xác và An toàn pháp lý</h2>
          </motion.div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              { icon: <ShieldCheck className="w-5 h-5" />, title: 'Smart Contract Secured', desc: 'Ký quỹ tự động, thanh toán minh bạch, không cần trung gian.' },
              { icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Verified', desc: 'Bản quyền số hóa thông tin minh bạch, chứng minh nguồn gốc sở hữu.' },
              { icon: <Cpu className="w-5 h-5" />, title: 'AI Matching Powered', desc: 'Thuật toán ghép cặp tự động dựa trên độ tương thích kỹ năng ngữ nghĩa.' },
              { icon: <CheckCircle2 className="w-5 h-5" />, title: '10,000+ Completed', desc: 'Dự án hoàn thành thực tế và được xác minh on-chain.' },
            ].map(({ icon, title, desc }) => (
              <motion.div key={title} variants={fadeUp} className="flex gap-4 items-start">
                <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-[#0052FF] shrink-0 border border-white/10">{icon}</div>
                <div>
                  <div className="text-sm font-bold text-white mb-1">{title}</div>
                  <div className="text-xs text-white/60 leading-relaxed">{desc}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* ── TESTIMONIALS ──────────────────────────────────────────────────── */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-80px' }}
        className="py-20 bg-bg-secondary select-none border-t border-b border-border-primary">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
          <motion.div variants={fadeUp} className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">
              {lang === 'VN' ? 'Đánh giá từ cộng đồng' : 'Community Reviews'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight mt-2" style={{ fontFamily: 'var(--font-heading)' }}>
              {lang === 'VN'
                ? 'Nhận xét từ các đối tác & lập trình viên hàng đầu'
                : 'Highly trusted by premium tech leaders & builders'}
            </h2>
          </motion.div>
          <TestimonialCarousel lang={lang} />
        </div>
      </motion.section>

      {/* ── METRICS ────────────────────────────────────────────────────────── */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-80px' }}
        className="py-20 bg-bg-primary select-none">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
          <motion.div variants={fadeUp} className="max-w-[560px] mb-14">
            <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">Hạ tầng &amp; Hiệu suất</span>
            <h2 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight mt-2" style={{ fontFamily: 'var(--font-heading)' }}>
              Được tin cậy bởi hàng nghìn freelancer và doanh nghiệp công nghệ
            </h2>
          </motion.div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 md:gap-12">
            {[
              ['$12.4M', 'Tổng khối lượng giao dịch'],
              ['10,000+', 'Dự án được bảo chứng'],
              ['8,500+', 'Freelancers đã xác minh'],
              ['98.6%', 'Độ hài lòng người dùng'],
            ].map(([val, label]) => (
              <motion.div key={label} variants={fadeUp} className="flex flex-col border-l-2 border-[#0052FF] pl-5">
                <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-text-primary font-mono">{val}</span>
                <span className="text-xs sm:text-sm font-semibold text-text-muted mt-2 uppercase tracking-wide">{label}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* Clean Global Tech Footer */}
      <footer className="relative z-10 bg-[#0A2540] text-[#F0F4F8]/60 py-10 border-t border-white/5 select-none font-mono text-[11px]">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <LogoSVG className="w-5 h-5 filter brightness-0 invert opacity-70" />
            <span className="font-sans font-bold text-sm tracking-tight text-white/90">FDASmart Inc.</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-[#F0F4F8]/40">
            <a href="#terms" className="hover:text-white">Điều khoản vận hành</a>
            <span>•</span>
            <a href="#privacy" className="hover:text-white">Bảo mật thông tin</a>
            <span>•</span>
            <a href="#audit" className="hover:text-white">Khớp lệnh phi tập trung</a>
          </div>

          <div>
            <span>© 2026 FDASmart. Cung cấp bởi các node bảo mật an toàn.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
