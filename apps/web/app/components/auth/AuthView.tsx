"use client";

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Mail, 
  Wallet, 
  ArrowRight, 
  ArrowLeft,
  Check, 
  Plus, 
  LogOut, 
  X, 
  AlertCircle, 
  RefreshCw, 
  Copy, 
  Sparkles, 
  Key, 
  UserCheck, 
  Trash2,
  Search,
  Shield,
  Info,
  ExternalLink,
  Download,
  Laptop
} from 'lucide-react';

export interface WalletItemMeta {
  id: string;
  name: string;
  desc: string;
  popular: boolean;
  category: 'popular' | 'hardware' | 'multi-chain';
  installUrl: string;
  isExtension: boolean;
}

export const WALLET_CATALOG: WalletItemMeta[] = [
  { 
    id: 'metamask', 
    name: 'MetaMask', 
    desc: 'Browser Extension & Mobile', 
    popular: true, 
    category: 'popular', 
    installUrl: 'https://metamask.io/download/',
    isExtension: true
  },
  { 
    id: 'binance', 
    name: 'Binance Web3 Wallet', 
    desc: 'Binance Ecosystem Vault', 
    popular: true, 
    category: 'popular', 
    installUrl: 'https://www.binance.com/en/web3wallet',
    isExtension: true
  },
  { 
    id: 'okx', 
    name: 'OKX Web3 Wallet', 
    desc: 'OKX Multi-chain Gateway', 
    popular: true, 
    category: 'multi-chain', 
    installUrl: 'https://www.okx.com/web3',
    isExtension: true
  },
  { 
    id: 'coinbase', 
    name: 'Coinbase Wallet', 
    desc: 'Coinbase Smart Link', 
    popular: true, 
    category: 'popular', 
    installUrl: 'https://www.coinbase.com/wallet',
    isExtension: true
  },
  { 
    id: 'trust', 
    name: 'Trust Wallet', 
    desc: 'Multi-chain Secure Card', 
    popular: true, 
    category: 'multi-chain', 
    installUrl: 'https://trustwallet.com/browser-extension',
    isExtension: true
  },
  { 
    id: 'phantom', 
    name: 'Phantom Wallet', 
    desc: 'Solana & EVM Key Vault', 
    popular: false, 
    category: 'multi-chain', 
    installUrl: 'https://phantom.app/download',
    isExtension: true
  },
  { 
    id: 'ledger', 
    name: 'Ledger Live', 
    desc: 'Cold Storage Ledger Hardware', 
    popular: false, 
    category: 'hardware', 
    installUrl: 'https://www.ledger.com/ledger-live',
    isExtension: false
  },
  { 
    id: 'safe', 
    name: 'Safe (Gnosis Safe)', 
    desc: 'Multi-sig Smart Asset Custody', 
    popular: false, 
    category: 'hardware', 
    installUrl: 'https://safe.global/',
    isExtension: false
  },
  { 
    id: 'walletconnect', 
    name: 'WalletConnect', 
    desc: 'QR Code & Universal Bridge', 
    popular: false, 
    category: 'multi-chain', 
    installUrl: 'https://walletconnect.com/',
    isExtension: false
  }
];

interface BrowserWalletProvider {
  request: (args: { method: string; params?: string[] }) => Promise<unknown>;
  providers?: BrowserWalletProvider[];
  isMetaMask?: boolean;
  isBinance?: boolean;
  isOkxWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isTrust?: boolean;
}

interface WalletWindow extends Window {
  ethereum?: BrowserWalletProvider;
  BinanceChain?: unknown;
  binance?: unknown;
  okxwallet?: BrowserWalletProvider;
  phantom?: { ethereum?: BrowserWalletProvider; solana?: unknown };
  solana?: { isPhantom?: boolean };
  coinbaseWalletExtension?: BrowserWalletProvider;
  trustwallet?: unknown;
}

export function detectWalletExtension(walletId: string): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as WalletWindow;
  try {
    switch (walletId) {
      case 'metamask': {
        const isDirect = Boolean(win.ethereum?.isMetaMask);
        const isInProviders = Boolean(win.ethereum?.providers?.some((provider) => provider.isMetaMask));
        return isDirect || isInProviders;
      }
      case 'binance': {
        return Boolean(win.BinanceChain) || Boolean(win.binance) || Boolean(win.ethereum?.isBinance);
      }
      case 'okx': {
        return Boolean(win.okxwallet) || Boolean(win.ethereum?.isOkxWallet);
      }
      case 'phantom': {
        return Boolean(win.phantom?.ethereum) || Boolean(win.phantom?.solana) || Boolean(win.solana?.isPhantom);
      }
      case 'coinbase': {
        return Boolean(win.coinbaseWalletExtension) || Boolean(win.ethereum?.isCoinbaseWallet);
      }
      case 'trust': {
        return Boolean(win.trustwallet) || Boolean(win.ethereum?.isTrust);
      }
      case 'ledger':
      case 'safe':
      case 'walletconnect':
        return true; // Not browser extension dependent
      default:
        return Boolean(win.ethereum);
    }
  } catch {
    return false;
  }
}

// Specialized Icons for Wallet Providers
function MetamaskIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M29 5L17.5 14L19.5 5H29Z" fill="#E2761B"/>
      <path d="M3 5L14.5 14L12.5 5H3Z" fill="#E4761B"/>
      <path d="M26 23.5L19.5 28L17.5 22.5L26 23.5Z" fill="#E2761B"/>
      <path d="M6 23.5L12.5 28L14.5 22.5L6 23.5Z" fill="#E4761B"/>
      <path d="M16 11.5L25 15L24 19L16 11.5Z" fill="#D7C1B1"/>
      <path d="M16 11.5L7 15L8 19L16 11.5Z" fill="#D7C1B1"/>
      <path d="M16 21.5L19.5 28L12.5 28L16 21.5Z" fill="#161616"/>
      <path d="M21 18.5L26 23.5L19.5 28L21 18.5Z" fill="#763D16"/>
      <path d="M11 18.5L6 23.5L12.5 28L11 18.5Z" fill="#763D16"/>
      <path d="M26 13.5L29 5L26.5 19L21 18.5L26 13.5Z" fill="#F6851B"/>
      <path d="M6 13.5L3 5L5.5 19L11 18.5L6 13.5Z" fill="#F6851B"/>
      <path d="M16 7L24 10.5L26 13.5L16 11.5V7Z" fill="#E27525"/>
      <path d="M16 7L8 10.5L6 13.5L16 11.5V7Z" fill="#E27525"/>
      <path d="M24 19L26.5 19L26 23.5L21 22L24 19Z" fill="#F6851B"/>
      <path d="M8 19L5.5 19L6 23.5L11 22L8 19Z" fill="#F6851B"/>
    </svg>
  );
}

function BinanceWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#F0B90B"/>
      <path d="M12 6.24l2.124 2.13h-4.248L12 6.24zM7.5 10.74h4.248l-2.124-2.13L7.5 10.74zm9 0l-2.124-2.13-2.124 2.13h4.248zm-1.124 1.26l2.124 2.13v-4.26l-2.124 2.13zm-2.124-2.13h4.248l-2.124 2.13-2.124-2.13zm-3.252 2.13l2.124-2.13-2.124-2.13v4.26zm2.124-2.13H7.5l2.124 2.13 2.124-2.13zM12 17.76l-2.124-2.13h4.248L12 17.76z" fill="#FFF"/>
    </svg>
  );
}

function CoinbaseWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#0052FF"/>
      <path d="M7 7h10v10H7V7z" fill="#FFF"/>
      <rect x="9.5" y="9.5" width="5" height="5" rx="1.5" fill="#0052FF" />
    </svg>
  );
}

function TrustWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#3375BB"/>
      <path d="M16.52 7.7a.38.38 0 0 0-.32-.2L12 7 7.8 7.5a.38.38 0 0 0-.32.2c-.38.74-.75 2-.45 4.3.45 3.4 3.44 6.74 4.8 8.1l.17.16a.37.37 0 0 0 .5-.16c1.36-1.36 4.35-4.7 4.8-8.1.3-2.3-.06-3.56-.44-4.3z" fill="#FFF"/>
    </svg>
  );
}

function PhantomWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#4E44CE"/>
      <path d="M17.44 11.02c-.37-1.46-1.46-2.58-2.92-2.95-.59-.15-1.57-.17-2.18-.04l-.34.07-.34-.07c-.6-.13-1.59-.11-2.18.04-1.46.37-2.55 1.49-2.92 2.95-.21.84-.21 1.68 0 2.52C6.93 15 8.02 16.12 15 16.12c1.46 0 2.55-1.12 2.92-2.58.21-.84.21-1.68 0-2.52z" fill="#FFF"/>
      <circle cx="9.5" cy="11.5" r="1.2" fill="#4E44CE"/>
      <circle cx="14.5" cy="11.5" r="1.2" fill="#4E44CE"/>
      <path d="M11 14.5h2" stroke="#4E44CE" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function LedgerWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#1C1C1C"/>
      <rect x="7" y="7" width="10" height="10" rx="1.5" fill="#FFF"/>
      <path d="M9 11.5h6" stroke="#1C1C1C" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 9.5h4" stroke="#1C1C1C" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function OKXWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#000000"/>
      <path d="M6 6h4v4H6V6zm8 0h4v4h-4V6zm-8 8h4v4H6v-4zm8 0h4v4h-4v-4z" fill="#FFF"/>
    </svg>
  );
}

function SafeWalletIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12z" fill="#12ff80"/>
      <path d="M7.5 12a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0z" fill="#133022"/>
      <circle cx="12" cy="12" r="1.5" fill="#12ff80"/>
    </svg>
  );
}

function WalletConnectIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M16.924 10.021a6.837 6.837 0 0 0-9.848 0L5.32 11.758a.4.4 0 0 0 0 .565l1.6 1.6a.4.4 0 0 0 .565 0l1.328-1.328a4.42 4.42 0 0 1 6.374 0l1.328 1.328a.4.4 0 0 0 .565 0l1.6-1.6a.4.4 0 0 0 0-.565l-1.756-1.737zM22.062 6.467a14.113 14.113 0 0 0-20.124 0a.4.4 0 0 0 0 .565l1.6 1.6a.4.4 0 0 0 .565 0A10.871 10.871 0 0 1 12 5.56a10.871 10.871 0 0 1 7.897 3.072.4.4 0 0 0 .565 0l1.6-1.6a.4.4 0 0 0 0-.565z" fill="#3B99FC"/>
    </svg>
  );
}

export function renderWalletIcon(id: string, className = "w-6 h-6") {
  switch (id) {
    case 'metamask': return <MetamaskIcon className={className} />;
    case 'binance': return <BinanceWalletIcon className={className} />;
    case 'coinbase': return <CoinbaseWalletIcon className={className} />;
    case 'trust': return <TrustWalletIcon className={className} />;
    case 'phantom': return <PhantomWalletIcon className={className} />;
    case 'okx': return <OKXWalletIcon className={className} />;
    case 'ledger': return <LedgerWalletIcon className={className} />;
    case 'safe': return <SafeWalletIcon className={className} />;
    case 'walletconnect': return <WalletConnectIcon className={className} />;
    default: return <Wallet className={className} />;
  }
}

// Social OAuth Icons
function GoogleIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.08H2.18C1.43 8.55 1 10.22 1 11.99s.43 3.44 1.18 4.91l3.66-2.8z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.08l3.66 2.8c.87-2.6 3.3-4.5 6.16-4.5z" fill="#EA4335"/>
    </svg>
  );
}

function GithubIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

function AppleIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 0.92-2.85-.9.04-2 .6-2.65 1.35-.58.67-1.09 1.74-.95 2.77.99.08 2.05-.52 2.68-1.27z"/>
    </svg>
  );
}

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface AuthUserData {
  email: string;
  fullName: string;
  isNewUser?: boolean;
  needsOnboarding?: boolean;
  walletAddress?: string;
  role?: 'client' | 'freelancer' | 'admin';
}

interface AuthViewProps {
  lang: 'VN' | 'EN';
  onBack: () => void;
  defaultMode?: 'login' | 'register';
  onAuthSuccess?: (user: AuthUserData) => void;
  isModal?: boolean;
}

let toastIdCounter = 0;
function generateToastId(): string {
  toastIdCounter += 1;
  return `toast-${Date.now()}-${toastIdCounter}-${Math.floor(Math.random() * 10000)}`;
}

function generateOTPCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export default function AuthView({ 
  lang, 
  onBack, 
  defaultMode = 'login', 
  onAuthSuccess,
  isModal = true 
}: AuthViewProps) {
  const [authType, setAuthType] = useState<'wallet' | 'email'>('wallet');
  const [email, setEmail] = useState('');
  const [name] = useState('');

  // Email OTP Verification States
  const [emailStep, setEmailStep] = useState<'input' | 'otp_verify'>('input');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [sentOtpCode, setSentOtpCode] = useState<string>('');
  const [otpCountdown, setOtpCountdown] = useState<number>(60);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  
  // Fidelity states
  const [isLoading, setIsLoading] = useState(false);
  const [simulatedError, setSimulatedError] = useState<string | null>(null);
  
  // Mobile Bottom Sheet Detection
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 640 : false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 640);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);
  
  // Web3 Specific States with lazy state initialization
  const [activeWalletStep, setActiveWalletStep] = useState<'select' | 'sign' | 'dashboard'>(() => {
    if (typeof window === 'undefined') return 'select';
    const authSession = localStorage.getItem('prova_auth_user');
    return authSession ? 'dashboard' : 'select';
  });
  const [selectedWalletProvider, setSelectedWalletProvider] = useState<string | null>(null);
  const [primaryWalletAddress, setPrimaryWalletAddress] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const saved = localStorage.getItem('logged_wallet');
    if (saved) return saved;
    const savedWallets = localStorage.getItem('connected_wallets');
    if (savedWallets) {
      try {
        const parsed = JSON.parse(savedWallets);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
      } catch (e) {
        console.error(e);
      }
    }
    return null;
  });
  const [connectedWallets, setConnectedWallets] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    const savedWallets = localStorage.getItem('connected_wallets');
    const saved = localStorage.getItem('logged_wallet');
    if (savedWallets) {
      try {
        const parsed = JSON.parse(savedWallets);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    } else if (saved) {
      return [saved];
    }
    return [];
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [walletSearch, setWalletSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'popular' | 'hardware' | 'multi-chain'>('all');

  // Wallet Extension Detection & Modal State
  const [detectedWallets, setDetectedWallets] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    WALLET_CATALOG.forEach(w => {
      initial[w.id] = detectWalletExtension(w.id);
    });
    return initial;
  });
  const [isScanningExtensions, setIsScanningExtensions] = useState(false);
  const [missingExtensionWallet, setMissingExtensionWallet] = useState<WalletItemMeta | null>(null);

  const handleScanExtensions = () => {
    setIsScanningExtensions(true);
    setTimeout(() => {
      const updated: Record<string, boolean> = {};
      WALLET_CATALOG.forEach(w => {
        updated[w.id] = detectWalletExtension(w.id);
      });
      setDetectedWallets(updated);
      setIsScanningExtensions(false);
      pushToast(
        lang === 'VN' ? 'Đã cập nhật trạng thái tiện ích ví trên trình duyệt.' : 'Browser wallet extensions re-scanned.',
        'info'
      );
    }, 450);
  };

  useEffect(() => {
    const handleFocus = () => {
      const rechecked: Record<string, boolean> = {};
      WALLET_CATALOG.forEach(w => {
        rechecked[w.id] = detectWalletExtension(w.id);
      });
      setDetectedWallets(rechecked);
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('ethereum#initialized', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('ethereum#initialized', handleFocus);
    };
  }, []);

  // Multi-wallet Link Modal States
  const [isAddWalletModalOpen, setIsAddWalletModalOpen] = useState(false);
  const [connectingNewProvider, setConnectingNewProvider] = useState<string | null>(null);

  // Disconnect Confirmation Modal States
  const [isDisconnectConfirmOpen, setIsDisconnectConfirmOpen] = useState(false);
  const [addressToDisconnect, setAddressToDisconnect] = useState<string | null>(null);

  const triggerDisconnectConfirmation = (targetAddress: string) => {
    setAddressToDisconnect(targetAddress);
    setIsDisconnectConfirmOpen(true);
  };

  const confirmDisconnect = () => {
    if (addressToDisconnect) {
      handleDisconnectWallet(addressToDisconnect);
    }
    setIsDisconnectConfirmOpen(false);
    setAddressToDisconnect(null);
  };

  // Countdown timer for OTP resend
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (emailStep === 'otp_verify' && otpCountdown > 0) {
      timer = setInterval(() => {
        setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [emailStep, otpCountdown]);

  // Handle ESC key to dismiss
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

  // Show Toast Function
  const pushToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = generateToastId();
    setToasts(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  const handleWalletSelect = async (providerId: string, bypassExtensionCheck = false) => {
    setSimulatedError(null);
    const provMeta = WALLET_CATALOG.find(w => w.id === providerId);
    const isInstalled = detectWalletExtension(providerId);

    // Gatekeep: Check if extension is installed in browser
    if (provMeta?.isExtension && !isInstalled && !bypassExtensionCheck) {
      setMissingExtensionWallet(provMeta);
      pushToast(
        lang === 'VN'
          ? `Chưa phát hiện tiện ích ${provMeta.name} trên trình duyệt.`
          : `${provMeta.name} extension not detected in browser.`,
        'info'
      );
      return;
    }

    setIsLoading(true);
    setSelectedWalletProvider(providerId);
    pushToast(
      lang === 'VN' 
        ? `Đang kết nối tới ${provMeta?.name || providerId.toUpperCase()}...` 
        : `Connecting to ${provMeta?.name || providerId.toUpperCase()}...`, 
      'info'
    );

    // Attempt real browser extension interaction if present
    try {
      if (typeof window !== 'undefined' && (window as WalletWindow).ethereum && isInstalled) {
        const win = window as WalletWindow;
        let targetProvider = win.ethereum;
        if (providerId === 'okx' && win.okxwallet) targetProvider = win.okxwallet;
        if (providerId === 'phantom' && win.phantom?.ethereum) targetProvider = win.phantom.ethereum;
        if (providerId === 'coinbase' && win.coinbaseWalletExtension) targetProvider = win.coinbaseWalletExtension;

        if (targetProvider && typeof targetProvider.request === 'function') {
          const accounts = await targetProvider.request({ method: 'eth_requestAccounts' }).catch(() => null);
          if (Array.isArray(accounts) && typeof accounts[0] === 'string') {
            setPrimaryWalletAddress(accounts[0]);
          }
        }
      }
    } catch (e) {
      console.log('Provider interaction notice:', e);
    }

    setTimeout(() => {
      setIsLoading(false);
      setActiveWalletStep('sign');
      pushToast(
        lang === 'VN' 
          ? 'Kết nối ví thành công! Vui lòng ký thông báo.' 
          : 'Wallet connected! Please sign verification message.', 
        'success'
      );
    }, 850);
  };

  const signMessageText = `Welcome to Prova.
Decentralized Smart Escrow Protection Node.

Action: Authenticate Identity
Timestamp: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC
Contract: prova.verify.v2.sol
Chain ID: 42161 (Arbitrum One)

I authorize Prova to verify my digital signature to secure on-chain peer-to-peer operations.`;

  const handleEnterDashboard = (role: 'client' | 'freelancer' | 'admin' = 'freelancer', needsSurvey = false) => {
    const hex = primaryWalletAddress || '0x71C8A9b239C1683E58Ddf96a6f1B8380eB013B38';
    const pName = selectedWalletProvider ? selectedWalletProvider.toUpperCase() : 'WEB3';
    const userObj: AuthUserData = {
      email: email.trim() || `${selectedWalletProvider || 'web3'}_${hex.slice(2, 8)}@prova.io`,
      fullName: (name.trim() || `${pName} (${hex.slice(0, 6)}...${hex.slice(-4)})`).trim(),
      isNewUser: defaultMode === 'register',
      needsOnboarding: needsSurvey,
      walletAddress: hex,
      role: role
    };

    localStorage.setItem('prova_auth_user', JSON.stringify(userObj));
    localStorage.setItem('logged_wallet', hex);

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: userObj }));

    if (onAuthSuccess) {
      onAuthSuccess(userObj);
    } else {
      setActiveWalletStep('dashboard');
    }
  };

  const handleSignMessage = async () => {
    setIsLoading(true);
    setSimulatedError(null);

    let walletAddr = primaryWalletAddress;
    const isInstalled = selectedWalletProvider ? detectWalletExtension(selectedWalletProvider) : false;

    // Trigger genuine personal_sign if extension is present in browser
    if (typeof window !== 'undefined' && (window as WalletWindow).ethereum && isInstalled && walletAddr) {
      try {
        const win = window as WalletWindow;
        let targetProvider = win.ethereum;
        if (selectedWalletProvider === 'okx' && win.okxwallet) targetProvider = win.okxwallet;
        if (selectedWalletProvider === 'phantom' && win.phantom?.ethereum) targetProvider = win.phantom.ethereum;
        if (selectedWalletProvider === 'coinbase' && win.coinbaseWalletExtension) targetProvider = win.coinbaseWalletExtension;

        if (targetProvider && typeof targetProvider.request === 'function') {
          await targetProvider.request({
            method: 'personal_sign',
            params: [signMessageText, walletAddr]
          });
        }
      } catch (err: unknown) {
        console.log('User signature event:', err);
        const walletError = err as { code?: number; message?: string };
        if (walletError.code === 4001 || walletError.message?.includes('User rejected')) {
          setIsLoading(false);
          setSimulatedError(lang === 'VN' ? 'Bạn đã từ chối ký thông báo xác thực.' : 'You rejected the signature request.');
          return;
        }
      }
    }

    if (!walletAddr) {
      walletAddr = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(walletAddr);
    }

    setTimeout(() => {
      setIsLoading(false);
      const finalAddress = walletAddr!;
      const newConnected = connectedWallets.includes(finalAddress) ? connectedWallets : [finalAddress, ...connectedWallets];
      setConnectedWallets(newConnected);
      
      localStorage.setItem('logged_wallet', finalAddress);
      localStorage.setItem('connected_wallets', JSON.stringify(newConnected));
      
      const authUserData: AuthUserData = {
        email: email.trim() || `${selectedWalletProvider || 'web3'}_${finalAddress.slice(2, 8)}@prova.io`,
        fullName: name.trim() || `${(selectedWalletProvider || 'Web3').toUpperCase()} User`,
        walletAddress: finalAddress,
        isNewUser: defaultMode === 'register',
        needsOnboarding: false,
        role: 'freelancer'
      };

      localStorage.setItem('prova_auth_user', JSON.stringify(authUserData));

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: authUserData }));

      if (onAuthSuccess) {
        onAuthSuccess(authUserData);
      } else {
        setActiveWalletStep('dashboard');
      }

      pushToast(
        lang === 'VN' ? 'Xác thực chữ ký thành công!' : 'Signature verified successfully!', 
        'success'
      );
    }, 750);
  };

  const handleAddNewWallet = () => {
    setIsAddWalletModalOpen(true);
  };

  const handleDisconnectWallet = (targetAddress: string) => {
    const updated = connectedWallets.filter(a => a !== targetAddress);
    setConnectedWallets(updated);
    localStorage.setItem('connected_wallets', JSON.stringify(updated));

    if (primaryWalletAddress === targetAddress) {
      const nextPrimary = updated.length > 0 ? updated[0] : null;
      setPrimaryWalletAddress(nextPrimary);
      if (nextPrimary) {
        localStorage.setItem('logged_wallet', nextPrimary);
      } else {
        localStorage.removeItem('logged_wallet');
      }
    }

    pushToast(
      lang === 'VN' ? 'Đã ngắt liên kết ví khỏi tài khoản.' : 'Wallet unlinked from your account.',
      'info'
    );
  };

  const handleLogout = () => {
    localStorage.removeItem('prova_auth_user');
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: null }));
    setActiveWalletStep('select');
    pushToast(
      lang === 'VN' ? 'Đã đăng xuất phiên làm việc an toàn.' : 'Signed out of session safely.',
      'info'
    );
  };

  // Dispatch OTP verification code to email
  const handleSendEmailOtp = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email || !email.includes('@')) {
      setSimulatedError(lang === 'VN' ? 'Vui lòng nhập địa chỉ email hợp lệ.' : 'Please enter a valid email address.');
      return;
    }
    setSimulatedError(null);
    setIsLoading(true);

    const code = generateOTPCode();
    setSentOtpCode(code);
    setOtpDigits(['', '', '', '', '', '']);
    setOtpCountdown(60);

    setTimeout(() => {
      setIsLoading(false);
      setEmailStep('otp_verify');
      pushToast(
        lang === 'VN'
          ? `Mã xác thực 6 số đã được gửi tới email ${email}`
          : `6-digit verification code sent to ${email}`,
        'success'
      );
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 150);
    }, 700);
  };

  // Resend OTP
  const handleResendOtp = () => {
    if (otpCountdown > 0) return;
    setIsLoading(true);
    const code = generateOTPCode();
    setSentOtpCode(code);
    setOtpDigits(['', '', '', '', '', '']);
    setOtpCountdown(60);

    setTimeout(() => {
      setIsLoading(false);
      pushToast(
        lang === 'VN'
          ? `Đã gửi mã xác thực mới đến ${email}`
          : `New verification code sent to ${email}`,
        'success'
      );
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 100);
    }, 600);
  };

  // Change individual OTP digit
  const handleOtpDigitChange = (index: number, val: string) => {
    const cleanVal = val.replace(/\D/g, '');

    // Pasting multiple digits
    if (cleanVal.length > 1) {
      const newDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        if (cleanVal[i]) {
          newDigits[i] = cleanVal[i];
        }
      }
      setOtpDigits(newDigits);
      const nextIdx = Math.min(cleanVal.length, 5);
      otpInputRefs.current[nextIdx]?.focus();

      if (newDigits.every(d => d !== '')) {
        verifyOtpAndLogin(newDigits.join(''));
      }
      return;
    }

    const newDigits = [...otpDigits];
    newDigits[index] = cleanVal.slice(-1);
    setOtpDigits(newDigits);

    if (cleanVal && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    if (cleanVal && index === 5) {
      const fullCode = newDigits.join('');
      if (fullCode.length === 6) {
        verifyOtpAndLogin(fullCode);
      }
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleFillDemoCode = () => {
    if (!sentOtpCode) return;
    const digits = sentOtpCode.split('');
    setOtpDigits(digits);
    verifyOtpAndLogin(sentOtpCode);
  };

  // Verify OTP and complete login / new user activation
  const verifyOtpAndLogin = (codeToVerify: string) => {
    if (codeToVerify !== sentOtpCode) {
      setSimulatedError(lang === 'VN' ? 'Mã xác thực không chính xác. Vui lòng kiểm tra lại!' : 'Incorrect verification code. Please check again!');
      return;
    }

    setIsLoading(true);
    setSimulatedError(null);

    setTimeout(() => {
      setIsLoading(false);
      let knownEmails: string[] = [];
      try {
        const stored = localStorage.getItem('prova_known_emails');
        if (stored) knownEmails = JSON.parse(stored);
      } catch (err) {
        console.error(err);
      }

      const isNew = !knownEmails.includes(email.toLowerCase().trim());
      if (isNew) {
        knownEmails.push(email.toLowerCase().trim());
        localStorage.setItem('prova_known_emails', JSON.stringify(knownEmails));
      }

      const generatedWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(generatedWallet);
      
      const newConnected = connectedWallets.includes(generatedWallet) ? connectedWallets : [generatedWallet, ...connectedWallets];
      setConnectedWallets(newConnected);
      
      localStorage.setItem('logged_wallet', generatedWallet);
      localStorage.setItem('connected_wallets', JSON.stringify(newConnected));

      const authUserData: AuthUserData = {
        email: email.trim(),
        fullName: name.trim() || email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
        walletAddress: generatedWallet,
        isNewUser: isNew,
        needsOnboarding: isNew,
        role: 'freelancer'
      };

      localStorage.setItem('prova_auth_user', JSON.stringify(authUserData));

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: authUserData }));

      if (onAuthSuccess) {
        onAuthSuccess(authUserData);
      } else {
        setActiveWalletStep('dashboard');
      }

      pushToast(
        lang === 'VN' 
          ? (isNew ? `Xác thực email thành công! Đã kích hoạt tài khoản: ${email}` : `Đăng nhập thành công qua Email: ${email}`) 
          : (isNew ? `Email verified! Account activated for: ${email}` : `Signed in successfully via email: ${email}`), 
        'success'
      );
    }, 900);
  };

  // Google OAuth Handler
  const handleGoogleSignIn = () => {
    setIsLoading(true);
    setSimulatedError(null);
    pushToast(
      lang === 'VN' ? 'Đang kết nối uỷ quyền Google...' : 'Connecting to Google OAuth...', 
      'info'
    );

    setTimeout(() => {
      setIsLoading(false);
      const mockOAuthWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(mockOAuthWallet);
      const updated = connectedWallets.includes(mockOAuthWallet) ? connectedWallets : [mockOAuthWallet, ...connectedWallets];
      setConnectedWallets(updated);
      
      localStorage.setItem('logged_wallet', mockOAuthWallet);
      localStorage.setItem('connected_wallets', JSON.stringify(updated));
      
      const authUserData: AuthUserData = {
        email: 'user.google@gmail.com',
        fullName: 'Google User',
        walletAddress: mockOAuthWallet,
        isNewUser: false,
        needsOnboarding: false,
        role: 'freelancer'
      };
      localStorage.setItem('prova_auth_user', JSON.stringify(authUserData));

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: authUserData }));

      if (onAuthSuccess) {
        onAuthSuccess(authUserData);
      } else {
        setActiveWalletStep('dashboard');
      }

      pushToast(
        lang === 'VN' ? 'Đăng nhập Google thành công!' : 'Authenticated with Google profile!', 
        'success'
      );
    }, 1100);
  };

  // GitHub OAuth Handler
  const handleGithubSignIn = () => {
    setIsLoading(true);
    setSimulatedError(null);
    pushToast(
      lang === 'VN' ? 'Đang kết nối uỷ quyền GitHub...' : 'Connecting to GitHub OAuth...', 
      'info'
    );

    setTimeout(() => {
      setIsLoading(false);
      const mockOAuthWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(mockOAuthWallet);
      const updated = connectedWallets.includes(mockOAuthWallet) ? connectedWallets : [mockOAuthWallet, ...connectedWallets];
      setConnectedWallets(updated);
      
      localStorage.setItem('logged_wallet', mockOAuthWallet);
      localStorage.setItem('connected_wallets', JSON.stringify(updated));
      
      const authUserData: AuthUserData = {
        email: 'developer@github.com',
        fullName: 'GitHub Dev',
        walletAddress: mockOAuthWallet,
        isNewUser: false,
        needsOnboarding: false,
        role: 'freelancer'
      };
      localStorage.setItem('prova_auth_user', JSON.stringify(authUserData));

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: authUserData }));

      if (onAuthSuccess) {
        onAuthSuccess(authUserData);
      } else {
        setActiveWalletStep('dashboard');
      }

      pushToast(
        lang === 'VN' ? 'Đăng nhập GitHub thành công!' : 'Authenticated with GitHub profile!', 
        'success'
      );
    }, 1100);
  };

  // Apple OAuth Handler
  const handleAppleSignIn = () => {
    setIsLoading(true);
    setSimulatedError(null);
    pushToast(
      lang === 'VN' ? 'Đang kết nối Apple ID...' : 'Connecting to Apple ID...', 
      'info'
    );

    setTimeout(() => {
      setIsLoading(false);
      const mockOAuthWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(mockOAuthWallet);
      const updated = connectedWallets.includes(mockOAuthWallet) ? connectedWallets : [mockOAuthWallet, ...connectedWallets];
      setConnectedWallets(updated);
      
      localStorage.setItem('logged_wallet', mockOAuthWallet);
      localStorage.setItem('connected_wallets', JSON.stringify(updated));
      
      const authUserData: AuthUserData = {
        email: 'client@privaterelay.appleid.com',
        fullName: 'Apple ID User',
        walletAddress: mockOAuthWallet,
        isNewUser: false,
        needsOnboarding: false,
        role: 'client'
      };
      localStorage.setItem('prova_auth_user', JSON.stringify(authUserData));

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('prova_auth_change', { detail: authUserData }));

      if (onAuthSuccess) {
        onAuthSuccess(authUserData);
      } else {
        setActiveWalletStep('dashboard');
      }

      pushToast(
        lang === 'VN' ? 'Đăng nhập Apple thành công!' : 'Authenticated with Apple ID!', 
        'success'
      );
    }, 1100);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    pushToast(lang === 'VN' ? 'Đã sao chép vào bộ nhớ tạm!' : 'Address copied!', 'success');
  };

  const shortenAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-6)}`;
  };

  return (
    <div 
      className={`${
        isModal 
          ? 'fixed inset-0 z-[100] bg-[#0A2540]/65 dark:bg-black/80 backdrop-blur-md flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 overflow-x-hidden' 
          : 'w-full min-h-[calc(100vh-140px)] py-6 px-4 flex items-center justify-center relative'
      } select-none`}
      style={{ fontFamily: 'var(--font-body)' }}
      onClick={(e) => {
        // Dismiss modal if clicking outer backdrop
        if (e.target === e.currentTarget && isModal) {
          onBack();
        }
      }}
    >
      {/* Floating Notifications / Toasts */}
      <div className="fixed bottom-6 right-6 z-[999] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`p-3.5 rounded-xl shadow-xl border text-xs sm:text-sm font-bold leading-relaxed flex items-center gap-2.5 backdrop-blur-md pointer-events-auto ${
                t.type === 'success' 
                  ? 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' 
                  : t.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/90 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : 'bg-blue-50 dark:bg-blue-950/90 text-blue-600 dark:text-blue-400 border-blue-500/20'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${
                t.type === 'success' ? 'bg-emerald-500' : t.type === 'error' ? 'bg-rose-500' : 'bg-blue-500'
              }`} />
              <p className="flex-1 text-left">{t.text}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Main Bottom Sheet on Mobile / Centered Compact Card on Desktop */}
      <motion.div 
        drag={isMobile && isModal ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.05, bottom: 0.55 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 90 || info.velocity.y > 450) {
            onBack();
          }
        }}
        initial={isMobile ? { opacity: 0, y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={isMobile ? { opacity: 1, y: 0 } : { opacity: 1, scale: 1, y: 0 }}
        exit={isMobile ? { opacity: 0, y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
        transition={isMobile 
          ? { type: 'spring', damping: 28, stiffness: 300, mass: 0.8 } 
          : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
        }
        className="w-full sm:max-w-[740px] bg-bg-card border-t sm:border border-border-primary dark:border-white/10 rounded-t-[28px] sm:rounded-3xl rounded-b-none sm:rounded-b-3xl shadow-2xl overflow-y-auto sm:overflow-hidden relative max-h-[92dvh] sm:max-h-none sm:my-auto p-5 sm:p-6 sm:pb-5 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden flex flex-col items-center justify-center -mt-1 pb-2.5 w-full cursor-grab active:cursor-grabbing touch-none select-none">
          <div className="w-12 h-1.5 rounded-full bg-border-primary/80 dark:bg-white/20" />
        </div>

        {/* Top vibrant brand border accent */}
        <div className="absolute top-0 left-0 right-0 h-1 sm:h-1.5 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2] rounded-t-[28px] sm:rounded-t-3xl" />

        {/* Close Modal Button */}
        <button
          onClick={onBack}
          className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary text-text-muted hover:text-text-primary flex items-center justify-center transition-colors cursor-pointer active:scale-90 z-20"
          title={lang === 'VN' ? 'Đóng' : 'Close'}
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>

        {activeWalletStep === 'dashboard' ? (
          /* Logged-in State inside Modal */
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col gap-6 pt-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-brand-cobalt/10 flex items-center justify-center text-brand-cobalt">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs uppercase font-bold tracking-wider text-text-muted font-mono">
                    {lang === 'VN' ? 'Tài Khoản Đang Hoạt Động' : 'Active Account Session'}
                  </span>
                  <h3 className="text-lg font-extrabold text-text-primary">
                    {lang === 'VN' ? 'Đã Kết Nối Ví Chủ' : 'Primary Identity Active'}
                  </h3>
                </div>
              </div>

              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>{lang === 'VN' ? 'Đăng xuất' : 'Logout'}</span>
              </button>
            </div>

            <div className="bg-bg-secondary border border-border-primary rounded-2xl p-4.5 text-left">
              <span className="text-[10px] font-bold tracking-wider text-brand-cobalt uppercase font-mono bg-brand-cobalt/10 px-2 py-0.5 rounded-md">
                Primary Hotspot
              </span>
              <div className="text-base font-bold text-text-primary mt-2 flex items-center gap-2 font-mono">
                {shortenAddress(primaryWalletAddress || '')}
                <button 
                  onClick={() => copyToClipboard(primaryWalletAddress || '')}
                  className="p-1 rounded-md hover:bg-bg-primary text-text-muted hover:text-text-primary transition-all active:scale-90 cursor-pointer"
                  title="Copy Address"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Linked Wallets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                <span>{lang === 'VN' ? 'Ví đã liên kết:' : 'Linked Multi-Wallets:'}</span>
                <span className="font-mono">{connectedWallets.length}</span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {connectedWallets.map((addr, idx) => (
                  <div 
                    key={`${addr}-${idx}`}
                    className="flex items-center justify-between p-2.5 bg-bg-secondary/60 border border-border-primary rounded-xl text-xs"
                  >
                    <span className="font-mono font-bold text-text-primary truncate">{shortenAddress(addr)}</span>
                    <div className="flex items-center gap-1">
                      <button 
                        onClick={() => copyToClipboard(addr)}
                        className="p-1 text-text-muted hover:text-brand-cobalt cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button 
                        onClick={() => triggerDisconnectConfirmation(addr)}
                        className="p-1 text-text-muted hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={handleAddNewWallet}
                className="w-full flex items-center justify-center gap-2 py-2.5 border border-dashed border-border-primary hover:border-brand-cobalt rounded-xl bg-bg-card hover:bg-brand-cobalt/5 text-xs text-text-primary hover:text-brand-cobalt font-bold font-mono transition-all cursor-pointer active:scale-98"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'VN' ? 'Liên kết thêm ví khác' : 'Link Another Wallet'}</span>
              </button>
            </div>

            {/* Workspaces launch */}
            <div className="space-y-2 pt-2">
              <div className="text-xs font-bold text-text-muted">
                {lang === 'VN' ? 'Truy cập không gian làm việc:' : 'Launch workspace:'}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => handleEnterDashboard('freelancer')}
                  className="p-3 rounded-xl bg-bg-secondary hover:bg-brand-cobalt/10 border border-border-primary hover:border-brand-cobalt text-left transition-all cursor-pointer font-bold text-xs flex items-center justify-between group"
                >
                  <span>Freelancer</span>
                  <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-brand-cobalt group-hover:translate-x-0.5 transition-transform" />
                </button>
                <button
                  onClick={() => handleEnterDashboard('client')}
                  className="p-3 rounded-xl bg-bg-secondary hover:bg-emerald-500/10 border border-border-primary hover:border-emerald-500 text-left transition-all cursor-pointer font-bold text-xs flex items-center justify-between group"
                >
                  <span>Client / Buyer</span>
                  <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-emerald-500 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              <button
                onClick={() => handleEnterDashboard('freelancer')}
                className="w-full mt-2 bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <Sparkles className="w-4 h-4" />
                <span>{lang === 'VN' ? 'Vào Bảng Điều Khiển' : 'Enter Dashboard'}</span>
              </button>
            </div>
          </motion.div>
        ) : (
          /* Unauthenticated Login / Register Modal View */
          <div className="pt-0">
            {/* Header Title with larger, friendly typography */}
            <div className="mb-4">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-cobalt/10 text-brand-cobalt text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Prova Web3 Escrow</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight font-heading">
                {lang === 'VN' ? 'Đăng Nhập' : 'Sign In'}
              </h2>
              <p className="text-xs sm:text-sm text-text-muted mt-0.5 leading-relaxed">
                {lang === 'VN' 
                  ? 'Đăng nhập bảo mật qua Web3, mạng xã hội hoặc Email. Tài khoản mới sẽ tự động kích hoạt qua mã gửi về mail.' 
                  : 'Secure sign-in via Web3, social accounts, or Email. New accounts activate automatically via email code.'}
              </p>
            </div>

            {/* Error Message */}
            {simulatedError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-bold flex items-center gap-2.5 mb-3.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <p>{simulatedError}</p>
              </div>
            )}

            {/* Mode Selector Tabs: Web3 Wallet vs Email/Social */}
            <div className="grid grid-cols-2 p-1 bg-bg-secondary rounded-2xl border border-border-primary mb-4">
              <button
                onClick={() => { setAuthType('wallet'); setSimulatedError(null); }}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  authType === 'wallet'
                    ? 'bg-bg-card text-brand-cobalt shadow-xs font-extrabold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>Web3 Wallet</span>
              </button>
              <button
                onClick={() => { setAuthType('email'); setSimulatedError(null); }}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  authType === 'email'
                    ? 'bg-bg-card text-brand-cobalt shadow-xs font-extrabold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Mail className="w-4 h-4" />
                <span>Email & Social</span>
              </button>
            </div>

                {authType === 'wallet' ? (
                  /* Web3 Wallet Options */
                  <div className="space-y-3.5">
                    {activeWalletStep === 'select' ? (
                      <>
                        {/* Search & Categories */}
                        <div className="space-y-2">
                          <div className="relative">
                            <input
                              type="text"
                              value={walletSearch}
                              onChange={(e) => setWalletSearch(e.target.value)}
                              placeholder={lang === 'VN' ? 'Tìm nhanh ví Web3...' : 'Search wallet providers...'}
                              className="w-full h-9 sm:h-10 pl-9 pr-4 bg-bg-secondary border border-border-primary rounded-xl text-xs sm:text-sm placeholder:text-text-muted text-text-primary focus:outline-none focus:border-brand-cobalt transition-colors"
                            />
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                            {walletSearch && (
                              <button 
                                onClick={() => setWalletSearch('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer"
                              >
                                {lang === 'VN' ? 'Xoá' : 'Clear'}
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { id: 'all', label: lang === 'VN' ? 'Tất cả' : 'All' },
                              { id: 'popular', label: lang === 'VN' ? 'Phổ biến' : 'Popular' },
                              { id: 'multi-chain', label: lang === 'VN' ? 'Đa chuỗi' : 'Multi-chain' },
                              { id: 'hardware', label: lang === 'VN' ? 'Ví cứng / Multisig' : 'Hardware / Safe' }
                            ].map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setSelectedCategory(cat.id as typeof selectedCategory)}
                                className={`text-xs font-bold px-2.5 py-0.5 sm:py-1 rounded-full border transition-all cursor-pointer ${
                                  selectedCategory === cat.id
                                    ? 'bg-brand-cobalt border-brand-cobalt text-white'
                                    : 'bg-bg-secondary border-border-primary text-text-muted hover:text-text-primary'
                                }`}
                              >
                                {cat.label}
                              </button>
                            ))}
                          </div>

                          {/* Browser Extension Detection Banner */}
                          <div className="flex items-center justify-between px-3 py-1.5 bg-bg-secondary/90 border border-border-primary rounded-xl text-[11px] font-mono">
                            <div className="flex items-center gap-1.5">
                              <Laptop className="w-3.5 h-3.5 text-brand-cobalt shrink-0" />
                              <span className="text-text-muted">
                                {lang === 'VN' ? 'Tiện ích trình duyệt:' : 'Browser Extension:'}
                              </span>
                              {Object.entries(detectedWallets).some(([id, ok]) => ok && WALLET_CATALOG.find(w => w.id === id)?.isExtension) ? (
                                <span className="text-emerald-500 font-bold flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                  {lang === 'VN' 
                                    ? `Đã nhận diện (${Object.entries(detectedWallets).filter(([id, ok]) => ok && WALLET_CATALOG.find(w => w.id === id)?.isExtension).length} ví)` 
                                    : `Active (${Object.entries(detectedWallets).filter(([id, ok]) => ok && WALLET_CATALOG.find(w => w.id === id)?.isExtension).length} ready)`}
                                </span>
                              ) : (
                                <span className="text-amber-500 font-medium">
                                  {lang === 'VN' ? 'Chưa phát hiện tiện ích' : 'No extension active'}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={handleScanExtensions}
                              disabled={isScanningExtensions}
                              className="flex items-center gap-1 text-text-muted hover:text-brand-cobalt transition-colors cursor-pointer"
                              title={lang === 'VN' ? 'Quét lại tiện ích trình duyệt' : 'Re-scan browser extensions'}
                            >
                              <RefreshCw className={`w-3 h-3 ${isScanningExtensions ? 'animate-spin text-brand-cobalt' : ''}`} />
                              <span>{lang === 'VN' ? 'Quét lại' : 'Re-scan'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Wallet Catalog List in comfortable 2-column grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] sm:max-h-[240px] overflow-y-auto pr-1 scrollbar-thin">
                          {(() => {
                            const filtered = WALLET_CATALOG.filter(wallet => {
                              const matchesSearch = wallet.name.toLowerCase().includes(walletSearch.toLowerCase()) || 
                                                    wallet.desc.toLowerCase().includes(walletSearch.toLowerCase());
                              if (selectedCategory === 'all') return matchesSearch;
                              if (selectedCategory === 'popular') return matchesSearch && (wallet.popular || wallet.category === 'popular');
                              if (selectedCategory === 'hardware') return matchesSearch && wallet.category === 'hardware';
                              if (selectedCategory === 'multi-chain') return matchesSearch && wallet.category === 'multi-chain';
                              return matchesSearch;
                            });

                            if (filtered.length === 0) {
                              return (
                                <div className="sm:col-span-2 text-center py-6 border border-dashed border-border-primary rounded-2xl bg-bg-secondary/40">
                                  <Info className="w-5 h-5 text-text-muted mx-auto mb-2" />
                                  <div className="text-xs font-bold text-text-muted">
                                    {lang === 'VN' ? 'Không tìm thấy ví phù hợp' : 'No matching wallets found'}
                                  </div>
                                </div>
                              );
                            }

                            return filtered.map((prov) => {
                              const isInstalled = detectedWallets[prov.id] ?? false;

                              return (
                                <button
                                  key={prov.id}
                                  onClick={() => handleWalletSelect(prov.id)}
                                  disabled={isLoading}
                                  className="w-full flex items-center justify-between p-3 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/40 rounded-2xl transition-all cursor-pointer active:scale-98 group text-left"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-bg-primary flex items-center justify-center p-1 border border-border-primary shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                                      {renderWalletIcon(prov.id)}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs sm:text-sm font-bold text-text-primary flex items-center gap-1.5 truncate">
                                        <span className="truncate">{prov.name}</span>
                                        {prov.popular && (
                                          <span className="text-[9px] bg-brand-cobalt/10 text-brand-cobalt px-1.5 py-0.5 rounded font-extrabold uppercase shrink-0">Hot</span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-text-muted truncate flex items-center gap-1.5 mt-0.5">
                                        {prov.isExtension ? (
                                          isInstalled ? (
                                            <span className="text-[9px] font-bold text-emerald-500 flex items-center gap-1">
                                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                              {lang === 'VN' ? 'Đã cài đặt' : 'Detected'}
                                            </span>
                                          ) : (
                                            <span className="text-[9px] font-bold text-amber-500/90 flex items-center gap-0.5">
                                              {lang === 'VN' ? 'Chưa cài đặt' : 'Not installed'}
                                            </span>
                                          )
                                        ) : (
                                          <span className="text-[9px] font-bold text-blue-400">
                                            {prov.category === 'hardware' ? 'Hardware WebHID' : 'QR / Bridge'}
                                          </span>
                                        )}
                                        <span className="text-border-primary">•</span>
                                        <span className="truncate">{prov.desc}</span>
                                      </div>
                                    </div>
                                  </div>
                                  
                                  <div className="flex items-center gap-1 shrink-0 ml-1">
                                    {prov.isExtension && !isInstalled && (
                                      <span className="text-[9px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-1.5 py-0.5 rounded font-bold">
                                        {lang === 'VN' ? 'Cài' : 'Get'}
                                      </span>
                                    )}
                                    <ArrowRight className="w-3.5 h-3.5 text-text-muted group-hover:text-brand-cobalt group-hover:translate-x-0.5 transition-transform" />
                                  </div>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </>
                    ) : (
                      /* Sign Message Step */
                      <div className="space-y-4">
                        <div className="text-xs uppercase font-bold tracking-wider text-brand-cobalt font-mono bg-brand-cobalt/10 px-2.5 py-1 rounded-md inline-block">
                          Step 2: Sign Message Verification
                        </div>
                        <h3 className="text-lg font-bold text-text-primary">
                          {lang === 'VN' ? 'Ký Nhận Diện Khóa Số' : 'Verify Key Ownership'}
                        </h3>
                        <p className="text-xs sm:text-sm text-text-muted">
                          {lang === 'VN' 
                            ? 'Vui lòng xác nhận chữ ký số thông điệp trên ví của bạn để đăng nhập.' 
                            : 'Confirm the cryptographic signature in your wallet to authenticate.'}
                        </p>

                        <div className="bg-[#0A2540] text-[#D0E2FF] p-4 rounded-2xl border border-brand-cobalt/20 font-mono text-xs leading-relaxed max-h-40 overflow-y-auto">
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#00D4B2] tracking-wider uppercase pb-2 mb-2 border-b border-white/10">
                            <Key className="w-3.5 h-3.5" /> Arbitrum L2 Key Signature
                          </div>
                          <pre className="whitespace-pre-wrap break-all font-mono text-[11px]">
                            {signMessageText}
                          </pre>
                        </div>

                        <div className="flex gap-3">
                          <button
                            onClick={() => { setActiveWalletStep('select'); setSelectedWalletProvider(null); }}
                            className="flex-1 py-3 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary text-text-primary font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer"
                          >
                            {lang === 'VN' ? 'Quay lại' : 'Back'}
                          </button>
                          
                          <button
                            onClick={handleSignMessage}
                            disabled={isLoading}
                            className="flex-2 py-3 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                          >
                            {isLoading ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <Check className="w-4 h-4 stroke-[2.5]" />
                                <span>{lang === 'VN' ? 'Ký & Đăng Nhập' : 'Sign & Authenticate'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Email & Social Auth Panel */
                  <div className="space-y-3.5">
                    {/* Social Login Buttons: Google, GitHub, Apple */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] sm:text-xs font-bold uppercase font-mono text-text-muted">
                        {lang === 'VN' ? 'Đăng nhập nhanh với' : 'Quick sign in with'}
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:gap-3">
                        <button
                          type="button"
                          onClick={handleGoogleSignIn}
                          disabled={isLoading}
                          className="h-11 flex items-center justify-center gap-2 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/40 rounded-xl font-bold text-xs sm:text-sm text-text-primary transition-all cursor-pointer active:scale-95 shadow-xs"
                          title="Google"
                        >
                          <GoogleIcon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                          <span className="font-bold">Google</span>
                        </button>
                        
                        <button
                          type="button"
                          onClick={handleGithubSignIn}
                          disabled={isLoading}
                          className="h-11 flex items-center justify-center gap-2 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/40 rounded-xl font-bold text-xs sm:text-sm text-text-primary transition-all cursor-pointer active:scale-95 shadow-xs"
                          title="GitHub"
                        >
                          <GithubIcon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                          <span className="font-bold">GitHub</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleAppleSignIn}
                          disabled={isLoading}
                          className="h-11 flex items-center justify-center gap-2 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-brand-cobalt/40 rounded-xl font-bold text-xs sm:text-sm text-text-primary transition-all cursor-pointer active:scale-95 shadow-xs"
                          title="Apple ID"
                        >
                          <AppleIcon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                          <span className="font-bold">Apple</span>
                        </button>
                      </div>
                    </div>

                    <div className="relative flex py-0.5 items-center">
                      <div className="flex-grow border-t border-border-primary"></div>
                      <span className="flex-shrink mx-3 text-[11px] sm:text-xs font-bold text-text-muted uppercase tracking-wider font-mono">
                        {lang === 'VN' ? 'Hoặc đăng nhập với Email' : 'Or sign in with email'}
                      </span>
                      <div className="flex-grow border-t border-border-primary"></div>
                    </div>

                    {/* Email Authentication Flow */}
                    {emailStep === 'input' ? (
                      <form 
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendEmailOtp();
                        }} 
                        className="space-y-3"
                      >
                        <div className="space-y-1">
                          <label className="text-xs sm:text-sm font-bold uppercase font-mono text-text-muted">
                            {lang === 'VN' ? 'Địa chỉ Email' : 'Email Address'}
                          </label>
                          <div className="relative">
                            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                            <input
                              type="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="name@company.com"
                              className="w-full h-11 pl-10 pr-4 bg-bg-secondary border border-border-primary rounded-xl text-sm sm:text-base font-medium text-text-primary focus:outline-none focus:border-brand-cobalt transition-all"
                              required
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={isLoading}
                          className="w-full h-11 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-sm sm:text-base rounded-xl transition-all shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                        >
                          {isLoading ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Mail className="w-4 h-4" />
                              <span>{lang === 'VN' ? 'Gửi Mã Xác Thực Đăng Nhập' : 'Send Verification Code to Login'}</span>
                              <ArrowRight className="w-4 h-4 ml-1" />
                            </>
                          )}
                        </button>
                      </form>
                    ) : (
                      /* OTP Code Verification View */
                      <div className="space-y-4 pt-1">
                        {/* Notification / Target Email Box */}
                        <div className="p-4 rounded-2xl bg-brand-cobalt/10 border border-brand-cobalt/20 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-brand-cobalt text-white flex items-center justify-center shrink-0 shadow-xs">
                              <Mail className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-brand-cobalt uppercase font-mono tracking-wider">
                                {lang === 'VN' ? 'Xác thực mã đăng nhập' : 'Verify Login Code'}
                              </div>
                              <div className="text-sm sm:text-base font-bold text-text-primary font-mono truncate">
                                {email}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => { setEmailStep('input'); setSimulatedError(null); }}
                            className="text-xs font-bold text-brand-cobalt hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>{lang === 'VN' ? 'Đổi email' : 'Change'}</span>
                          </button>
                        </div>

                        {/* Interactive Autofill Simulator */}
                        {sentOtpCode && (
                          <div 
                            onClick={handleFillDemoCode}
                            className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-medium flex items-center justify-between gap-2 cursor-pointer hover:bg-emerald-500/15 transition-colors"
                            title={lang === 'VN' ? 'Bấm để tự động điền mã' : 'Click to autofill code'}
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
                              <span>
                                {lang === 'VN' ? 'Hộp thư mô phỏng: Mã của bạn là ' : 'Mailbox simulation: Your code is '}
                                <strong className="font-mono font-bold text-sm tracking-wider underline">{sentOtpCode}</strong>
                              </span>
                            </div>
                            <span className="text-[11px] font-bold bg-emerald-500/20 px-2.5 py-1 rounded-md font-mono shrink-0">
                              {lang === 'VN' ? 'Bấm để điền' : 'Autofill'}
                            </span>
                          </div>
                        )}

                        {/* 6 Digit OTP Inputs */}
                        <div className="space-y-2 py-1">
                          <label className="text-xs sm:text-sm font-bold uppercase font-mono text-text-muted text-center block">
                            {lang === 'VN' ? 'Nhập mã 6 chữ số gửi về hòm thư' : 'Enter 6-digit code from email'}
                          </label>
                          <div className="flex items-center justify-center gap-2 sm:gap-3 py-1">
                            {otpDigits.map((digit, idx) => (
                              <input
                                key={idx}
                                ref={(el) => { otpInputRefs.current[idx] = el; }}
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                value={digit}
                                onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                                onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                                className="w-11 h-14 sm:w-14 sm:h-16 text-center text-xl sm:text-2xl font-bold font-mono rounded-2xl bg-bg-secondary border-2 border-border-primary focus:border-brand-cobalt focus:bg-bg-card focus:outline-none transition-all shadow-xs"
                              />
                            ))}
                          </div>
                        </div>

                        {/* Verify & Login CTA */}
                        <button
                          type="button"
                          onClick={() => verifyOtpAndLogin(otpDigits.join(''))}
                          disabled={isLoading || otpDigits.some(d => !d)}
                          className="w-full h-12 bg-brand-cobalt hover:bg-[#0042D0] disabled:opacity-50 text-white font-bold text-sm sm:text-base rounded-xl transition-all shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                        >
                          {isLoading ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Check className="w-4 h-4 stroke-[2.5]" />
                              <span>{lang === 'VN' ? 'Xác Nhận & Đăng Nhập Ngay' : 'Verify & Sign In'}</span>
                            </>
                          )}
                        </button>

                        {/* Resend Code Timer */}
                        <div className="text-center pt-1">
                          {otpCountdown > 0 ? (
                            <span className="text-xs font-mono text-text-muted">
                              {lang === 'VN' ? `Gửi lại mã mới sau ${otpCountdown}s` : `Resend code in ${otpCountdown}s`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={handleResendOtp}
                              className="text-xs font-bold text-brand-cobalt hover:underline cursor-pointer"
                            >
                              {lang === 'VN' ? 'Gửi lại mã xác thực mới' : 'Resend verification code'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Footer Security Badge without Register Link */}
                <div className="mt-6 pt-4 border-t border-border-primary/60 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-muted font-mono">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>
                      {lang === 'VN' 
                        ? 'Tự động kích hoạt tài khoản mới qua mã xác thực Email' 
                        : 'New accounts automatically activated via Email code'}
                    </span>
                  </div>
                  <span className="text-[11px] text-text-muted/80">256-bit SSL • Arbitrum L2</span>
                </div>
          </div>
        )}
      </motion.div>

      {/* Multi-wallet Link Modal */}
      <AnimatePresence>
        {isAddWalletModalOpen && (
          <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-bg-card border border-border-primary rounded-2xl p-5 shadow-xl text-left"
            >
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-bold text-sm text-text-primary">
                  {lang === 'VN' ? 'Liên Kết Ví Phụ Mới' : 'Link Secondary Wallet'}
                </h4>
                <button 
                  onClick={() => setIsAddWalletModalOpen(false)}
                  className="p-1 rounded-lg text-text-muted hover:text-text-primary cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                {WALLET_CATALOG.slice(0, 6).map((wProv) => {
                  const isInstalled = detectedWallets[wProv.id] ?? false;

                  return (
                    <button
                      key={wProv.id}
                      onClick={() => {
                        if (wProv.isExtension && !isInstalled) {
                          setIsAddWalletModalOpen(false);
                          setMissingExtensionWallet(wProv);
                          return;
                        }

                        setConnectingNewProvider(wProv.id);
                        setTimeout(() => {
                          const newHex = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
                          const next = [newHex, ...connectedWallets];
                          setConnectedWallets(next);
                          localStorage.setItem('connected_wallets', JSON.stringify(next));
                          setConnectingNewProvider(null);
                          setIsAddWalletModalOpen(false);
                          pushToast(
                            lang === 'VN' ? `Đã liên kết ví ${wProv.name} thành công!` : `Linked ${wProv.name} wallet successfully!`,
                            'success'
                          );
                        }, 1000);
                      }}
                      disabled={connectingNewProvider !== null}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary text-xs sm:text-sm font-bold text-text-primary cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-bg-primary flex items-center justify-center p-0.5 border border-border-primary shrink-0">
                          {renderWalletIcon(wProv.id, "w-4 h-4")}
                        </div>
                        <span>{wProv.name}</span>
                      </div>
                      
                      <div className="flex items-center gap-1.5">
                        {wProv.isExtension && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                            isInstalled 
                              ? 'bg-emerald-500/10 text-emerald-500' 
                              : 'bg-amber-500/10 text-amber-500'
                          }`}>
                            {isInstalled ? (lang === 'VN' ? 'Sẵn sàng' : 'Ready') : (lang === 'VN' ? 'Chưa cài' : 'Get')}
                          </span>
                        )}
                        {connectingNewProvider === wProv.id ? (
                          <RefreshCw className="w-4 h-4 animate-spin text-brand-cobalt" />
                        ) : (
                          <ArrowRight className="w-4 h-4 text-text-muted" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Disconnect confirmation modal */}
      <AnimatePresence>
        {isDisconnectConfirmOpen && (
          <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-bg-card border border-border-primary rounded-2xl p-5 shadow-xl text-left"
            >
              <h4 className="font-bold text-base text-text-primary mb-2">
                {lang === 'VN' ? 'Xác nhận ngắt kết nối ví?' : 'Confirm Disconnect Wallet?'}
              </h4>
              <p className="text-xs text-text-muted mb-4 font-mono">
                {addressToDisconnect}
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setIsDisconnectConfirmOpen(false)}
                  className="flex-1 py-2.5 bg-bg-secondary border border-border-primary rounded-xl text-xs font-bold text-text-primary cursor-pointer"
                >
                  {lang === 'VN' ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  onClick={confirmDisconnect}
                  className="flex-1 py-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {lang === 'VN' ? 'Ngắt kết nối' : 'Disconnect'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Missing Wallet Extension Gatekeeper Modal */}
      <AnimatePresence>
        {missingExtensionWallet && (
          <div className="fixed inset-0 z-[160] bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-4">
            <motion.div
              initial={isMobile ? { y: '100%', opacity: 0.5 } : { scale: 0.94, opacity: 0 }}
              animate={isMobile ? { y: 0, opacity: 1 } : { scale: 1, opacity: 1 }}
              exit={isMobile ? { y: '100%', opacity: 0 } : { scale: 0.94, opacity: 0 }}
              transition={{ type: 'spring', damping: 26, stiffness: 280 }}
              className="w-full sm:max-w-md bg-bg-card border border-border-primary rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl text-left relative"
            >
              {/* Mobile Drawer Handle */}
              {isMobile && (
                <div className="flex justify-center pb-3">
                  <div className="w-12 h-1.5 bg-border-primary rounded-full opacity-60" />
                </div>
              )}

              {/* Header */}
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-bg-primary flex items-center justify-center p-2 border border-border-primary shadow-sm shrink-0">
                    {renderWalletIcon(missingExtensionWallet.id, "w-8 h-8")}
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase font-mono tracking-wider text-amber-500 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      <span>{lang === 'VN' ? 'Chưa cài đặt tiện ích' : 'Extension Not Detected'}</span>
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-text-primary">
                      {missingExtensionWallet.name}
                    </h3>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMissingExtensionWallet(null)}
                  className="p-1.5 rounded-xl text-text-muted hover:text-text-primary bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Explanatory Box */}
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-text-secondary leading-relaxed mb-4">
                <p className="font-medium">
                  {lang === 'VN' 
                    ? `Trình duyệt của bạn chưa cài đặt tiện ích mở rộng ${missingExtensionWallet.name}. Để đăng nhập và ký chữ ký số mật mã an toàn, vui lòng tải và kích hoạt tiện ích chính thức.` 
                    : `Your browser has not installed the ${missingExtensionWallet.name} extension yet. Please install the official extension to authenticate and sign cryptographic keys securely.`}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                {/* 1. Official Download Link */}
                <a
                  href={missingExtensionWallet.installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-brand-cobalt/20 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {lang === 'VN' ? `Cài đặt ${missingExtensionWallet.name}` : `Install ${missingExtensionWallet.name}`}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </a>

                {/* 2. Re-check after installation */}
                <button
                  type="button"
                  onClick={() => {
                    const isNowInstalled = detectWalletExtension(missingExtensionWallet.id);
                    const updated = { ...detectedWallets, [missingExtensionWallet.id]: isNowInstalled };
                    setDetectedWallets(updated);

                    if (isNowInstalled) {
                      const wId = missingExtensionWallet.id;
                      setMissingExtensionWallet(null);
                      handleWalletSelect(wId, true);
                    }
                  }}
                  className="w-full py-2.5 bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary text-text-primary font-bold text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-brand-cobalt" />
                  <span>
                    {lang === 'VN' ? 'Tôi đã cài đặt — Kiểm tra lại' : "I've Installed It — Check Again"}
                  </span>
                </button>

                {/* 3. Sandbox / Developer Simulator Fallback */}
                <button
                  type="button"
                  onClick={() => {
                    const wId = missingExtensionWallet.id;
                    setMissingExtensionWallet(null);
                    handleWalletSelect(wId, true);
                  }}
                  className="w-full py-2 text-[11px] text-text-muted hover:text-text-primary transition-colors font-mono text-center block cursor-pointer"
                >
                  {lang === 'VN' 
                    ? '⚡ Tiếp tục bằng chế độ mô phỏng Sandbox / Testnet' 
                    : '⚡ Continue using Sandbox / Testnet simulation'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
