"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Wallet, 
  ArrowRight, 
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
  CheckCircle2,
  Trash2,
  Search,
  Shield,
  Info,
  ArrowLeft
} from 'lucide-react';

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

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AuthViewProps {
  lang: 'VN' | 'EN';
  onBack: () => void;
  defaultMode?: 'login' | 'register';
}

export default function AuthView({ lang, onBack, defaultMode = 'login' }: AuthViewProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>(defaultMode);
  const [authType, setAuthType] = useState<'wallet' | 'email'>('wallet'); // Set Wallet as Primary as requested
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // Custom states for fidelity of Web3/Email Auth
  const [isLoading, setIsLoading] = useState(false);
  const [simulatedError, setSimulatedError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  
  // Web3 Specific States
  const [activeWalletStep, setActiveWalletStep] = useState<'select' | 'sign' | 'dashboard'>('select');
  const [selectedWalletProvider, setSelectedWalletProvider] = useState<string | null>(null);
  const [primaryWalletAddress, setPrimaryWalletAddress] = useState<string | null>(null);
  const [connectedWallets, setConnectedWallets] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [walletSearch, setWalletSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'popular' | 'hardware' | 'multi-chain'>('all');

  // Multi-wallet Link Modal States
  const [isAddWalletModalOpen, setIsAddWalletModalOpen] = useState(false);
  const [modalWalletSearch, setModalWalletSearch] = useState('');
  const [modalSelectedCategory, setModalSelectedCategory] = useState<'all' | 'popular' | 'hardware' | 'multi-chain'>('all');
  const [connectingNewProvider, setConnectingNewProvider] = useState<string | null>(null);

  // Connection tracking states across multiple providers
  const [walletProviderMap, setWalletProviderMap] = useState<Record<string, string>>({});
  const [providerStatuses, setProviderStatuses] = useState<Record<string, 'disconnected' | 'connecting' | 'connected' | 'error'>>({});
  const [providerAddresses, setProviderAddresses] = useState<Record<string, string>>({});
  const [retryCountMap, setRetryCountMap] = useState<Record<string, number>>({});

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

  // Synchronize authMode when parent defaultMode changes (e.g. clicking header buttons)
  useEffect(() => {
    setAuthMode(defaultMode);
  }, [defaultMode]);

  // Show Toast Function
  const pushToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    setToasts(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  // Pre-populate some addresses on startup and sync provider connections
  useEffect(() => {
    const saved = localStorage.getItem('logged_wallet');
    const savedWallets = localStorage.getItem('connected_wallets');
    const savedMap = localStorage.getItem('wallet_provider_map');
    
    let map: Record<string, string> = {};
    if (savedMap) {
      try {
        map = JSON.parse(savedMap);
        setWalletProviderMap(map);
      } catch (e) {
        console.error(e);
      }
    }

    let wallets: string[] = [];
    if (saved) {
      setPrimaryWalletAddress(saved);
      setActiveWalletStep('dashboard');
    }
    if (savedWallets) {
      try {
        wallets = JSON.parse(savedWallets);
        setConnectedWallets(wallets);
      } catch (e) {
        console.error(e);
      }
    } else {
      setConnectedWallets([]);
    }

    // Calculate provider statuses on startup
    const initialStatuses: Record<string, 'disconnected' | 'connecting' | 'connected' | 'error'> = {};
    const initialAddresses: Record<string, string> = {};

    const providerIds = ['metamask', 'binance', 'coinbase', 'trust', 'phantom', 'okx', 'ledger', 'safe', 'walletconnect'];
    providerIds.forEach(id => {
      initialStatuses[id] = 'disconnected';
    });

    wallets.forEach((addr) => {
      const foundProviderId = Object.keys(map).find(key => map[key] === addr);
      if (foundProviderId) {
        initialStatuses[foundProviderId] = 'connected';
        initialAddresses[foundProviderId] = addr;
      }
    });

    wallets.forEach((addr, idx) => {
      const alreadyHasMapping = Object.values(map).includes(addr);
      if (!alreadyHasMapping) {
        const fallbacks = ['metamask', 'trust', 'coinbase', 'binance'];
        const pId = fallbacks[idx % fallbacks.length];
        initialStatuses[pId] = 'connected';
        initialAddresses[pId] = addr;
        map[pId] = addr;
      }
    });

    setProviderStatuses(initialStatuses);
    setProviderAddresses(initialAddresses);
    setWalletProviderMap(map);
    localStorage.setItem('wallet_provider_map', JSON.stringify(map));
  }, []);

  const handleWalletSelect = (provider: string) => {
    setSimulatedError(null);
    setIsLoading(true);
    setSelectedWalletProvider(provider);
    pushToast(
      lang === 'VN' 
        ? `Đang kết nối tới ${provider.toUpperCase()}...` 
        : `Connecting to ${provider.toUpperCase()}...`, 
      'info'
    );

    setTimeout(() => {
      setIsLoading(false);
      setActiveWalletStep('sign');
      pushToast(
        lang === 'VN' 
          ? 'Kết nối ví thành công! Vui lòng ký thông báo.' 
          : 'Wallet connected! Please sign verification message.', 
        'success'
      );
    }, 1200);
  };

  const signMessageText = `Welcome to FDASmart Inc.
Decentralized Smart Escrow Protection Node.

Action: Authenticate Identity
Timestamp: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC
Contract: fdas.verify.v2.sol
Chain ID: 43114 (Avalanche C-Chain)

I authorize FDASmart to verify my digital signature to secure on-chain peer-to-peer operations.`;

  const handleSignMessage = () => {
    setIsLoading(true);
    setSimulatedError(null);

    setTimeout(() => {
      setIsLoading(false);
      
      const hex = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(hex);
      const updatedWallets = [hex];
      setConnectedWallets(updatedWallets);
      
      localStorage.setItem('logged_wallet', hex);
      localStorage.setItem('connected_wallets', JSON.stringify(updatedWallets));
      
      setActiveWalletStep('dashboard');
      pushToast(
        lang === 'VN' 
          ? 'Ký số thành công! Đã đăng nhập Web3 Node.' 
          : 'Signature verified! Logged into Web3 Node.', 
        'success'
      );
    }, 1800);
  };

  const handleAddNewWallet = () => {
    setIsAddWalletModalOpen(true);
    setModalWalletSearch('');
    setModalSelectedCategory('all');
    setConnectingNewProvider(null);
  };

  const handleSelectNewWalletProvider = (providerId: string, providerName: string) => {
    // If currently connecting, do not trigger action
    if (providerStatuses[providerId] === 'connecting') return;

    // Check if provider is already connected
    if (providerStatuses[providerId] === 'connected') {
      const address = providerAddresses[providerId];
      pushToast(
        lang === 'VN'
          ? `Ví ${providerName} đang liên kết với địa chỉ: ${address?.slice(0, 6)}...${address?.slice(-4)}`
          : `Wallet ${providerName} is already linked with address: ${address?.slice(0, 6)}...${address?.slice(-4)}`,
        'success'
      );
      return;
    }

    // Set provider status to 'connecting'
    setProviderStatuses(prev => ({ ...prev, [providerId]: 'connecting' }));
    setConnectingNewProvider(providerId);
    
    pushToast(
      lang === 'VN' 
        ? `Đang bắt đầu liên kết tới ${providerName}...` 
        : `Initializing cryptographic bridge to ${providerName}...`, 
      'info'
    );

    setTimeout(() => {
      // 15% random simulation error rate to showcase error tracking state
      const isRetried = retryCountMap[providerId] && retryCountMap[providerId] > 0;
      const willSucceed = isRetried || Math.random() > 0.15;

      if (!willSucceed) {
        setProviderStatuses(prev => ({ ...prev, [providerId]: 'error' }));
        setRetryCountMap(prev => ({ ...prev, [providerId]: (prev[providerId] || 0) + 1 }));
        setConnectingNewProvider(null);
        pushToast(
          lang === 'VN'
            ? `Kết nối tới ${providerName} thất bại. Vui lòng thử lại.`
            : `Secure connection to ${providerName} failed. Please try again.`,
          'error'
        );
        return;
      }

      setConnectingNewProvider(null);
      
      const brandNew = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      
      if (connectedWallets.includes(brandNew)) {
        pushToast(
          lang === 'VN' ? 'Địa chỉ ví này đã có trong hệ thống!' : 'Wallet address already loaded!', 
          'error'
        );
        setProviderStatuses(prev => ({ ...prev, [providerId]: 'error' }));
        return;
      }

      const updated = [...connectedWallets, brandNew];
      setConnectedWallets(updated);
      localStorage.setItem('connected_wallets', JSON.stringify(updated));

      const updatedMap = { ...walletProviderMap, [providerId]: brandNew };
      setWalletProviderMap(updatedMap);
      localStorage.setItem('wallet_provider_map', JSON.stringify(updatedMap));

      setProviderStatuses(prev => ({ ...prev, [providerId]: 'connected' }));
      setProviderAddresses(prev => ({ ...prev, [providerId]: brandNew }));

      pushToast(
        lang === 'VN' 
          ? `Đã liên kết ví mới qua ${providerName}: ${brandNew.slice(0,6)}...${brandNew.slice(-4)}` 
          : `Linked backup wallet address via ${providerName} successfully: ${brandNew.slice(0,6)}...${brandNew.slice(-4)}`, 
        'success'
      );
    }, 2000);
  };

  const handleDisconnectWallet = (targetAddress: string) => {
    const updated = connectedWallets.filter(w => w !== targetAddress);
    setConnectedWallets(updated);
    localStorage.setItem('connected_wallets', JSON.stringify(updated));

    // Update state maps
    const foundProviderId = Object.keys(walletProviderMap).find(key => walletProviderMap[key] === targetAddress);
    if (foundProviderId) {
      setProviderStatuses(prev => ({ ...prev, [foundProviderId]: 'disconnected' }));
      setProviderAddresses(prev => {
        const next = { ...prev };
        delete next[foundProviderId];
        return next;
      });
      setWalletProviderMap(prev => {
        const next = { ...prev };
        delete next[foundProviderId];
        localStorage.setItem('wallet_provider_map', JSON.stringify(next));
        return next;
      });
    }

    if (targetAddress === primaryWalletAddress) {
      if (updated.length > 0) {
        setPrimaryWalletAddress(updated[0]);
        localStorage.setItem('logged_wallet', updated[0]);
      } else {
        handleLogout();
      }
    }
    pushToast(
      lang === 'VN' ? 'Đã gỡ liên kết ví.' : 'Wallet unlinked.', 
      'success'
    );
  };

  const handleLogout = () => {
    setPrimaryWalletAddress(null);
    setConnectedWallets([]);
    setWalletProviderMap({});
    setProviderStatuses({});
    setProviderAddresses({});
    setRetryCountMap({});
    localStorage.removeItem('logged_wallet');
    localStorage.removeItem('connected_wallets');
    localStorage.removeItem('wallet_provider_map');
    setActiveWalletStep('select');
    setSelectedWalletProvider(null);
    pushToast(
      lang === 'VN' ? 'Đã đăng xuất tài khoản.' : 'Logged out completely.', 
      'info'
    );
  };

  const handleEmailAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setSimulatedError(lang === 'VN' ? 'Vui lòng điền đầy đủ email và mật khẩu.' : 'Please provide all details.');
      return;
    }

    setIsLoading(true);
    setSimulatedError(null);

    setTimeout(() => {
      setIsLoading(false);
      
      if (password.length < 6) {
        setSimulatedError(
          lang === 'VN' 
            ? 'Mật khẩu phải chứa ít nhất 6 ký tự.' 
            : 'Password must contain at least 6 characters.'
        );
        pushToast(lang === 'VN' ? 'Lỗi đăng nhập!' : 'Authentication failed!', 'error');
        return;
      }

      const mockEmailWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(mockEmailWallet);
      setConnectedWallets([mockEmailWallet]);
      localStorage.setItem('logged_wallet', mockEmailWallet);
      localStorage.setItem('connected_wallets', JSON.stringify([mockEmailWallet]));
      
      setActiveWalletStep('dashboard');
      pushToast(
        lang === 'VN' 
          ? `Đăng nhập thành công qua Email: ${email}` 
          : `Signed in successfully via email: ${email}`, 
        'success'
      );
    }, 1500);
  };

  const handleGoogleSignIn = () => {
    setIsLoading(true);
    setSimulatedError(null);
    pushToast(
      lang === 'VN' ? 'Đang chuyển hướng lấy uỷ quyền từ Google...' : 'Connecting to Google OAuth client...', 
      'info'
    );

    setTimeout(() => {
      setIsLoading(false);
      const mockOAuthWallet = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
      setPrimaryWalletAddress(mockOAuthWallet);
      setConnectedWallets([mockOAuthWallet]);
      
      localStorage.setItem('logged_wallet', mockOAuthWallet);
      localStorage.setItem('connected_wallets', JSON.stringify([mockOAuthWallet]));
      
      setActiveWalletStep('dashboard');
      pushToast(
        lang === 'VN' 
          ? 'Đăng nhập Google thành công!' 
          : 'Authenticated with Google profile!', 
        'success'
      );
    }, 1400);
  };

  const handleResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setSimulatedError(lang === 'VN' ? 'Vui lòng cung cấp email của bạn.' : 'Please type your email.');
      return;
    }
    setIsLoading(true);
    setSimulatedError(null);

    setTimeout(() => {
      setIsLoading(false);
      setIsSuccess(true);
      pushToast(
        lang === 'VN' 
          ? 'Đã gửi mã khôi phục! Vui lòng check hòm thư.' 
          : 'Reset instructions dispatched! Check inbox.', 
        'success'
      );
    }, 1500);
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
      className="w-full min-h-[calc(100vh-140px)] py-4 sm:py-6 px-4 flex items-center justify-center relative select-none"
      style={{ fontFamily: 'var(--font-body)' }}
    >
      
      {/* Absolute floating notifications/toasts */}
      <div className="fixed bottom-6 right-6 z-[999] flex flex-col gap-2.5 max-w-sm w-full">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`p-3.5 rounded-xl shadow-lg border text-xs font-bold leading-relaxed flex items-center gap-2.5 backdrop-blur-md ${
                t.type === 'success' 
                  ? 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' 
                  : t.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/90 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : 'bg-blue-50 dark:bg-blue-950/90 text-blue-600 dark:text-blue-400 border-blue-500/20'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                t.type === 'success' ? 'bg-emerald-500' : t.type === 'error' ? 'bg-rose-500' : 'bg-blue-500'
              }`} />
              <p className="flex-1 text-left">{t.text}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Swipe right to dismiss gesture info hint on mobile */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-brand-cobalt/5 border border-brand-cobalt/10 text-brand-cobalt px-3 py-1 rounded-full text-[9px] font-mono font-bold uppercase tracking-wider scale-95 pointer-events-none md:hidden z-10 animate-pulse">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0052FF]" />
        <span>Vuốt sang phải để quay lại / Swipe right to back</span>
      </div>

      <motion.div 
        drag={typeof window !== 'undefined' && window.innerWidth < 1024 ? "x" : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 380 }}
        dragElastic={{ left: 0.05, right: 0.2 }}
        onDragEnd={(event, info) => {
          if (info.offset.x > 100 || info.velocity.x > 250) {
            onBack();
          }
        }}
        className="w-full max-w-[1040px] bg-bg-card border border-border-primary rounded-3xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.06)] grid grid-cols-1 lg:grid-cols-12 relative touch-pan-y"
      >
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2]" />

        {/* Left Side: Modern Interactive Branding Console - highly compact on mobile */}
        <div className="lg:col-span-5 bg-bg-secondary p-4 sm:p-5 lg:p-8 border-b lg:border-b-0 lg:border-r border-border-primary flex flex-col justify-between gap-4 lg:gap-6">
          <div>
            <button 
              onClick={onBack}
              className="group inline-flex items-center gap-2 px-2.5 py-1.5 bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/40 rounded-xl text-[10px] font-extrabold text-text-muted hover:text-brand-cobalt uppercase tracking-widest font-mono cursor-pointer transition-all duration-200 shadow-sm hover:shadow active:scale-95"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-text-muted group-hover:text-brand-cobalt group-hover:-translate-x-0.5 transition-transform" />
              <span>{lang === 'VN' ? 'Về trang chủ' : 'Back to home'}</span>
            </button>

            <div className="mt-3 lg:mt-6">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-brand-cobalt/10 text-brand-cobalt text-[9px] sm:text-[10px] font-bold tracking-wider uppercase font-mono border border-brand-cobalt/15 select-none">
                <Sparkles className="w-2.5 h-2.5 text-[#0052FF]" />
                Web3 Identity Protocol
              </span>

              <h2 
                className="text-lg lg:text-xl font-black text-text-primary tracking-tight mt-2 lg:mt-3 leading-tight"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {lang === 'VN' 
                  ? 'Cổng Xác Thực Chuỗi Khối' 
                  : 'On-Chain Security Access'}
              </h2>
              <p className="text-[11px] text-text-muted mt-1 leading-normal hidden sm:block">
                {lang === 'VN'
                  ? 'Bảo sở hữu trí tuệ, hash IPFS bản quyền và các hợp đồng ký quỹ tự động hoàn toàn qua mật mã học bảo mật.'
                  : 'Protecting works, IPFS copyrights and programmatic smart escrow settlement transparently via secure keys.'}
              </p>
            </div>
          </div>

          {/* Miniature live stats container to look incredibly state-of-the-art - Hidden on mobile viewports to prevent scrolling */}
          <div className="bg-bg-primary rounded-xl border border-border-primary/80 p-3 font-mono text-[9px] text-text-muted/80 flex flex-col gap-1.5 hidden lg:flex">
            <div className="flex items-center justify-between border-b border-border-primary/50 pb-1.5">
              <span className="font-bold text-text-primary uppercase tracking-wide">FDA Verified Node</span>
              <span className="flex items-center gap-1 text-emerald-500 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> LIVE
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>Active Trust Engine:</span>
              <span className="text-text-primary font-bold">FAISS/Sentence-BERT</span>
            </div>
            <div className="flex justify-between items-center">
              <span>Standard Compliance:</span>
              <span className="text-text-primary font-semibold text-brand-cobalt">ERC-721 / Arbitrum L2</span>
            </div>
            <div className="flex justify-between items-center">
              <span>Security Audited:</span>
              <span className="text-text-primary font-semibold text-emerald-500">100% Secure</span>
            </div>
          </div>

          <div className="text-[9px] text-text-muted hidden sm:block">
            <span>© 2026 FDASmart. Cung cấp bởi hạ tầng nodes phi tập trung.</span>
          </div>
        </div>

        {/* Right Side: Tabbed Dynamic Authentication Shell */}
        <div className="lg:col-span-7 p-5 sm:p-6 lg:p-8 flex flex-col justify-center min-h-[460px]">
          {activeWalletStep === 'dashboard' ? (
            <motion.div 
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
              className="flex flex-col gap-6"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-brand-cobalt/10 flex items-center justify-center text-brand-cobalt">
                    <UserCheck className="w-5.5 h-5.5" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-[10px] uppercase font-bold tracking-widest text-text-muted font-mono">{lang === 'VN' ? 'Trạng thái Đăng nhập' : 'Authentication Node'}</span>
                    <span className="text-sm font-black text-text-primary">{lang === 'VN' ? 'Đã Nhận Diện Ví Chủ' : 'Primary Wallet Active'}</span>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-bold tracking-wider uppercase font-mono cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" /> {lang === 'VN' ? 'Đăng xuất' : 'Logout'}
                </button>
              </div>

              <div className="bg-bg-secondary border border-border-primary rounded-2xl p-5 relative overflow-hidden text-left">
                <div className="absolute top-0 right-0 w-24 h-24 bg-brand-cobalt/5 blur-xl rounded-full" />
                
                <span className="text-[9px] font-bold tracking-widest text-[#0052FF] uppercase font-mono bg-brand-cobalt/15 px-2 py-0.5 rounded-md border border-brand-cobalt/10">Active Primary Hotspot</span>
                <h3 className="text-lg font-black text-text-primary mt-2 flex items-center gap-1 text-[15px]">
                  {shortenAddress(primaryWalletAddress || '')}
                  <button 
                    onClick={() => copyToClipboard(primaryWalletAddress || '')}
                    className="p-1 rounded hover:bg-bg-primary text-text-muted hover:text-text-primary transition-all active:scale-90"
                    title="Copy Address"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </h3>
                <div className="text-[11px] font-mono text-text-muted mt-1 leading-snug">
                  Key Hash: <span className="font-bold text-text-primary/70">{primaryWalletAddress?.slice(0, 20)}...</span>
                </div>
              </div>

              {/* Connected Wallets List (Multi-Wallet Feature) */}
              <div className="flex flex-col gap-3 text-left">
                <div className="flex items-center justify-between border-b border-border-primary pb-2">
                  <span className="text-xs font-black text-text-primary tracking-wide">{lang === 'VN' ? 'Danh Sách Ví Đã Liên Kết' : 'Linked Multi-Wallets'}</span>
                  <span className="text-[10px] font-bold text-text-muted font-mono">{connectedWallets.length} {lang === 'VN' ? 'Ví đã cấu hình' : 'Wallets structured'}</span>
                </div>

                <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                  {connectedWallets.map((addr, idx) => (
                    <div 
                      key={`${addr}-${idx}`} 
                      className="flex items-center justify-between p-3 bg-bg-card hover:bg-bg-secondary border border-border-primary rounded-xl transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500 font-mono text-xs font-bold shrink-0">
                          #{idx + 1}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-mono font-bold text-text-primary truncate">{shortenAddress(addr)}</span>
                          <span className="text-[9px] text-text-muted flex items-center gap-1 mt-0.5">
                            <span className="w-1 h-1 rounded-full bg-emerald-500 inline-block animate-ping" />
                            {idx === 0 ? (lang === 'VN' ? 'Ví Kênh Chủ (Email/OAuth Root)' : 'Primary Active Root') : (lang === 'VN' ? 'Ví Liên Kết Phụ' : 'Auxiliary Secondary Node')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button 
                          onClick={() => copyToClipboard(addr)}
                          className="p-1.5 rounded-lg bg-bg-secondary hover:bg-bg-primary text-text-muted hover:text-[#0052FF]"
                          title="Copy Address"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={() => triggerDisconnectConfirmation(addr)}
                          className="p-1.5 rounded-lg bg-bg-secondary hover:bg-rose-500/10 text-text-muted hover:text-rose-500 transition-colors"
                          title="Unlink Wallet"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {isLoading ? (
                  <div className="flex items-center justify-center gap-2 py-3 border border-dashed border-border-primary rounded-xl bg-bg-secondary text-xs text-text-muted font-bold font-mono">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Link processing...
                  </div>
                ) : (
                  <button
                    onClick={handleAddNewWallet}
                    className="flex items-center justify-center gap-2 py-3 border border-dashed border-border-primary hover:border-brand-cobalt rounded-xl bg-bg-card hover:bg-brand-cobalt/5 text-xs text-text-primary hover:text-brand-cobalt font-bold font-mono transition-all duration-200 cursor-pointer active:scale-[0.98]"
                  >
                    <Plus className="w-4 h-4" /> {lang === 'VN' ? 'Liên kết thêm ví khác (Add Wallet)' : 'Link Another Backup Wallet'}
                  </button>
                )}
              </div>

              <button
                onClick={onBack}
                className="w-full bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-xs rounded-xl transition-all shadow-md shadow-[#0052FF]/10 hover:shadow-[#0052FF]/15 cursor-pointer text-center tracking-wide uppercase font-mono mt-4"
              >
                {lang === 'VN' ? 'Xong, quay về Trang chủ' : 'Done, return to Main Dashboard'}
              </button>
            </motion.div>
          ) : (
            <>
              {authMode !== 'forgot' && (
                <div className="grid grid-cols-2 bg-bg-secondary p-1 rounded-xl border border-border-primary mb-5">
                  <button
                    onClick={() => { setAuthType('wallet'); setSimulatedError(null); }}
                    className={`flex items-center justify-center gap-2 text-xs py-2.5 rounded-lg font-bold font-mono tracking-wide transition-all cursor-pointer ${
                      authType === 'wallet' 
                        ? 'bg-bg-card text-brand-cobalt shadow-[0_2px_8px_rgba(0,0,0,0.04)] font-black' 
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <Wallet className={`w-4 h-4 transition-colors ${authType === 'wallet' ? 'text-brand-cobalt' : 'text-text-muted'}`} />
                    <span>Web3 Wallet (Primary)</span>
                  </button>
                  <button
                    onClick={() => { setAuthType('email'); setSimulatedError(null); }}
                    className={`flex items-center justify-center gap-2 text-xs py-2.5 rounded-lg font-bold font-mono tracking-wide transition-all cursor-pointer ${
                      authType === 'email' 
                        ? 'bg-bg-card text-brand-cobalt shadow-[0_2px_8px_rgba(0,0,0,0.04)] font-black' 
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <Mail className={`w-4 h-4 transition-colors ${authType === 'email' ? 'text-brand-cobalt' : 'text-text-muted'}`} />
                    <span>Email / Web2 Auth</span>
                  </button>
                </div>
              )}

              {simulatedError && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold leading-relaxed flex items-center gap-2.5 mb-6 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <p>{simulatedError}</p>
                </div>
              )}

              <AnimatePresence mode="wait">
                {authMode === 'forgot' ? (
                  <motion.div
                    key="forgot-panel"
                    initial={{ opacity: 0, x: -15 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 15 }}
                    transition={{ duration: 0.25 }}
                    className="flex flex-col gap-5 text-left"
                  >
                    <div>
                      <h3 
                        className="text-xl font-bold font-heading text-text-primary tracking-tight"
                        style={{ fontFamily: 'var(--font-heading)' }}
                      >
                        {lang === 'VN' ? 'Khôi phục mật khẩu' : 'Restore Passphrase'}
                      </h3>
                      <p className="text-xs text-text-muted mt-1 leading-relaxed">
                        {lang === 'VN' 
                          ? 'Vui lòng cung cấp hòm thư đã đăng ký để nhận mã an toàn thiết lập lại.' 
                          : 'Type your account credentials below to get verification resets.'}
                      </p>
                    </div>

                    {isSuccess ? (
                      <div className="bg-emerald-500/10 border border-emerald-500/20 p-5 rounded-2xl flex flex-col items-center gap-3 text-center my-4">
                        <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                        <h4 className="text-sm font-black text-text-primary">{lang === 'VN' ? 'Hệ thống đã phát mật mã!' : 'Verification issued!'}</h4>
                        <p className="text-xs text-text-muted leading-relaxed">
                          {lang === 'VN' 
                            ? `Một email chứa hướng dẫn khôi phục đã gửi đến ${email}.` 
                            : `A security link has been successfully dispatched to ${email}.`}
                        </p>
                        <button
                          onClick={() => { setAuthMode('login'); setIsSuccess(false); }}
                          className="text-xs font-bold text-brand-cobalt hover:underline mt-2 cursor-pointer"
                        >
                          ← {lang === 'VN' ? 'Quay lại Đăng nhập' : 'Back to Login'}
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[11px] font-bold text-text-muted uppercase tracking-wider font-mono">Email Address</label>
                          <div className="relative">
                            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted/65" />
                            <input
                              type="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="you@example.com"
                              className="w-full bg-bg-card border border-border-primary focus:border-[#0052FF] focus:ring-1 focus:ring-[#0052FF] py-3 pl-11 pr-4 rounded-xl text-xs sm:text-sm font-medium outline-none transition-all placeholder:text-text-muted/50"
                              disabled={isLoading}
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={isLoading}
                          className="w-full bg-brand-cobalt hover:bg-[#0042D0] py-3.5 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {isLoading ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <span>{lang === 'VN' ? 'Khôi Phục Mật Khẩu' : 'Reset Credentials'}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => { setAuthMode('login'); setSimulatedError(null); }}
                          className="text-xs font-bold text-text-muted hover:text-text-primary text-center mt-2 font-mono uppercase tracking-wide cursor-pointer"
                        >
                          ← {lang === 'VN' ? 'Quay lại đăng nhập' : 'Or returning to login'}
                        </button>
                      </form>
                    )}
                  </motion.div>
                ) : authType === 'wallet' ? (
                  <motion.div
                    key="wallet-panel"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="flex flex-col gap-6 text-left"
                  >
                    {activeWalletStep === 'select' ? (
                      <>
                        <div>
                          <h3 
                            id="wallet-auth-header" 
                            className="text-xl font-bold font-heading text-text-primary tracking-tight"
                            style={{ fontFamily: 'var(--font-heading)' }}
                          >
                            {lang === 'VN' ? 'Kết nối Ví điện tử' : 'Connect Cryptographic Wallet'}
                          </h3>
                          <p className="text-xs text-text-muted mt-1 leading-relaxed">
                            {lang === 'VN' 
                              ? 'Chọn ví kỹ thuật số của bạn để thiết lập kết nối an toàn với nốt thông tin FDASmart.' 
                              : 'Select your preferred digital vault credential to securely authenticate and sign in.'}
                          </p>
                        </div>

                        {/* Search and Category Filters for Scalability & Ease of Use */}
                        <div className="flex flex-col gap-3">
                          {/* Search Input */}
                          <div className="relative">
                            <input
                              type="text"
                              value={walletSearch}
                              onChange={(e) => setWalletSearch(e.target.value)}
                              placeholder={lang === 'VN' ? 'Tìm nhanh ví điện tử...' : 'Search wallet providers...'}
                              className="w-full pl-9 pr-4 py-2 bg-bg-card border border-border-primary rounded-xl text-xs placeholder:text-text-muted text-text-primary focus:outline-none focus:border-brand-cobalt transition-colors"
                            />
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                            {walletSearch && (
                              <button 
                                onClick={() => setWalletSearch('')}
                                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer"
                              >
                                {lang === 'VN' ? 'Xoá' : 'Clear'}
                              </button>
                            )}
                          </div>

                          {/* Category Chips */}
                          <div className="flex flex-wrap gap-2">
                            {[
                              { id: 'all', label: lang === 'VN' ? 'Tất cả' : 'All' },
                              { id: 'popular', label: lang === 'VN' ? 'Phổ biến' : 'Popular' },
                              { id: 'multi-chain', label: lang === 'VN' ? 'Đa chuỗi' : 'Multi-chain' },
                              { id: 'hardware', label: lang === 'VN' ? 'Ví cứng / Multisig' : 'Hardware / Safe' }
                            ].map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setSelectedCategory(cat.id as any)}
                                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                                  selectedCategory === cat.id
                                    ? 'bg-brand-cobalt border-brand-cobalt text-white'
                                    : 'bg-bg-card border-border-primary text-text-muted hover:text-text-primary hover:border-brand-cobalt/30'
                                }`}
                              >
                                {cat.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Scalable Wallet Providers Grid & Scrollbar Container */}
                        <div className="max-h-[175px] overflow-y-auto pr-1 flex flex-col gap-1.5 scrollbar-thin scrollbar-thumb-border-primary">
                          {(() => {
                            const walletCatalog = [
                              { id: 'metamask', name: 'MetaMask', desc: 'Ledger & Browser Extension', popular: true, category: 'popular', icon: <MetamaskIcon /> },
                              { id: 'binance', name: 'Binance Web3 Wallet', desc: 'Secure Binance Ecosystem Bridge', popular: true, category: 'popular', icon: <BinanceWalletIcon /> },
                              { id: 'coinbase', name: 'Coinbase Wallet', desc: 'Coinbase Smart Link', popular: true, category: 'popular', icon: <CoinbaseWalletIcon /> },
                              { id: 'trust', name: 'Trust Wallet', desc: 'Multi-chain Secure Card', popular: true, category: 'multi-chain', icon: <TrustWalletIcon /> },
                              { id: 'phantom', name: 'Phantom Wallet', desc: 'Solana & EVM Key Vault', popular: false, category: 'multi-chain', icon: <PhantomWalletIcon /> },
                              { id: 'okx', name: 'OKX Web3 Wallet', desc: 'OKX Multi-chain Gateway', popular: false, category: 'multi-chain', icon: <OKXWalletIcon /> },
                              { id: 'ledger', name: 'Ledger Live', desc: 'Cold Storage Ledger Hardware', popular: false, category: 'hardware', icon: <LedgerWalletIcon /> },
                              { id: 'safe', name: 'Safe (Gnosis Safe)', desc: 'Multi-sig Smart Asset Custody', popular: false, category: 'hardware', icon: <SafeWalletIcon /> },
                              { id: 'walletconnect', name: 'WalletConnect App', desc: 'Universal Mobile Remote Bridge', popular: false, category: 'multi-chain', icon: <WalletConnectIcon /> }
                            ];

                            const filtered = walletCatalog.filter(wallet => {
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
                                <div className="text-center py-4 border border-dashed border-border-primary rounded-xl bg-bg-card/50">
                                  <Info className="w-4 h-4 text-text-muted mx-auto mb-1.5" />
                                  <div className="text-[11px] font-bold text-text-muted">
                                    {lang === 'VN' ? 'Không tìm thấy ví phù hợp' : 'No matching wallets found'}
                                  </div>
                                  <button
                                    onClick={() => { setWalletSearch(''); setSelectedCategory('all'); }}
                                    className="text-[9px] text-brand-cobalt hover:underline mt-0.5 font-bold link cursor-pointer"
                                  >
                                    {lang === 'VN' ? 'Xoá bộ lọc' : 'Reset filters'}
                                  </button>
                                </div>
                              );
                            }

                            return filtered.map((prov) => (
                              <button
                                key={prov.id}
                                onClick={() => handleWalletSelect(prov.id)}
                                disabled={isLoading}
                                className="w-full flex items-center justify-between p-2.5 bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/40 rounded-xl transition-all duration-150 cursor-pointer active:scale-[0.995] group text-left"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-lg bg-bg-primary flex items-center justify-center p-1 border border-border-primary shadow-sm group-hover:scale-105 transition-transform shrink-0">
                                    {prov.icon}
                                  </div>
                                  <div>
                                    <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                                      <span>{prov.name}</span>
                                      {prov.popular && (
                                        <span className="text-[8px] bg-brand-cobalt/10 text-brand-cobalt px-1.5 py-0.2 rounded font-black uppercase tracking-wider scale-90">Hot</span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-text-muted font-normal tracking-tight mt-0.5 line-clamp-1">{prov.desc}</div>
                                  </div>
                                </div>
                                <ArrowRight className="w-3" />
                              </button>
                            ));
                          })()}
                        </div>

                        <div className="text-[10px] leading-normal text-text-muted font-medium bg-emerald-500/5 p-2.5 rounded-xl border border-emerald-500/10 border-dashed text-left">
                          💡 <span className="font-extrabold text-text-primary">{lang === 'VN' ? 'Gợi ý Web3' : 'Onboarding Hint'}:</span>{' '}
                          {lang === 'VN' 
                            ? 'FDA Smart Escrow tự động hóa. Không đòi hỏi mật khẩu, bảo vệ bản quyền on-chain.' 
                            : 'No central passwords or databases required. Direct peer-to-peer code escrow governed on-chain.'}
                        </div>
                      </>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, x: 15 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex flex-col gap-5 text-left"
                      >
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-widest text-brand-cobalt font-mono bg-brand-cobalt/10 px-2 py-0.5 rounded-md border border-brand-cobalt/15">Step 2: Sign Message Verification</span>
                          <h3 
                            className="text-xl font-bold font-heading text-text-primary tracking-tight mt-2.5"
                            style={{ fontFamily: 'var(--font-heading)' }}
                          >
                            {lang === 'VN' ? 'Ký Nhận Diện Khóa Số' : 'Verify Key Ownership'}
                          </h3>
                          <p className="text-xs text-text-muted mt-1 leading-relaxed">
                            {lang === 'VN' 
                              ? 'Vui lòng ký thông điệp mã hoá dưới đây để chứng minh bạn thực sự sở hữu ví lưu trữ này.' 
                              : 'Please execute signature request shown below through your credentials to log in.'}
                          </p>
                        </div>

                        <div className="bg-[#0A2540] text-[#D0E2FF] p-4.5 rounded-2xl border border-[#0052FF]/20 relative overflow-hidden">
                          <div className="absolute top-0 right-0 w-32 h-32 bg-brand-cobalt/5 blur-2xl rounded-full" />
                          <div className="flex items-center gap-1.5 text-[9px] font-bold text-[#00D4B2] tracking-widest uppercase font-mono border-b border-white/10 pb-2 mb-2.5">
                            <Key className="w-3.5 h-3.5" /> Secure Key Fingerprint Request
                          </div>
                          
                          <pre className="text-[10px] font-mono leading-relaxed whitespace-pre-wrap text-left break-all max-h-48 overflow-y-auto">
                            {signMessageText}
                          </pre>
                        </div>

                        <div className="flex gap-3">
                          <button
                            onClick={() => { setActiveWalletStep('select'); setSelectedWalletProvider(null); }}
                            className="bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-text-primary/20 text-text-primary font-bold text-xs px-4 py-3 rounded-xl transition-all cursor-pointer font-mono uppercase tracking-wider"
                          >
                            {lang === 'VN' ? 'Từ chối' : 'Decline'}
                          </button>
                          
                          <button
                            onClick={handleSignMessage}
                            disabled={isLoading}
                            className="flex-1 bg-gradient-to-r from-brand-cobalt to-blue-600 hover:opacity-95 text-white font-bold text-xs px-4 py-3.5 rounded-xl transition-all shadow-md shadow-[#0052FF]/15 flex items-center justify-center gap-2 cursor-pointer font-mono uppercase tracking-wider"
                          >
                            {isLoading ? (
                              <RefreshCw className="w-4 h-4 animate-spin font-bold" />
                            ) : (
                              <>
                                <Check className="w-4 h-4 stroke-[2.5]" />
                                <span>{lang === 'VN' ? 'Ký Và Xác Thực' : 'Sign and Verify'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="email-panel"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.25 }}
                    className="flex flex-col gap-3.5 text-left"
                  >
                    <div>
                      <h3 
                        className="text-lg font-bold text-text-primary tracking-tight"
                        style={{ fontFamily: 'var(--font-heading)' }}
                      >
                        {authMode === 'login' 
                          ? (lang === 'VN' ? 'Chào mừng trở lại' : 'Welcome back') 
                          : (lang === 'VN' ? 'Tạo tài khoản mới' : 'Create Web2 account')}
                      </h3>
                      <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">
                        {authMode === 'login' 
                          ? (lang === 'VN' ? 'Đăng nhập hệ thống qua email và mật khẩu của bạn.' : 'Access your workspace via unified credentials.') 
                          : (lang === 'VN' ? 'Đăng ký tài khoản nhanh để liên kết ví ký quỹ.' : 'Register secure identity to deploy automated escrow operations.')}
                      </p>
                    </div>

                    <motion.form 
                      onSubmit={handleEmailAuthSubmit} 
                      className="flex flex-col gap-3"
                      variants={{
                        hidden: { opacity: 0 },
                        show: {
                          opacity: 1,
                          transition: {
                            staggerChildren: 0.05,
                            delayChildren: 0.02
                          }
                        }
                      }}
                      initial="hidden"
                      animate="show"
                    >
                      {authMode === 'register' && (
                        <motion.div 
                          variants={{
                            hidden: { opacity: 0, y: 6 },
                            show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 26 } }
                          }}
                          className="flex flex-col gap-1"
                        >
                          <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider font-mono">Full Name</label>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="John Doe"
                            className="w-full bg-bg-card border border-border-primary focus:border-[#0052FF] focus:ring-1 focus:ring-[#0052FF] py-1.5 px-3 rounded-lg text-xs font-semibold outline-none transition-all placeholder:text-text-muted/40 h-9"
                            required
                          />
                        </motion.div>
                      )}

                      <motion.div 
                        variants={{
                          hidden: { opacity: 0, y: 6 },
                          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 26 } }
                        }}
                        className="flex flex-col gap-1"
                      >
                        <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider font-mono font-bold">Email Address</label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted/65" />
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full bg-bg-card border border-border-primary focus:border-[#0052FF] focus:ring-1 focus:ring-[#0052FF] py-1.5 pl-9 pr-3 rounded-lg text-xs font-semibold outline-none transition-all placeholder:text-text-muted/40 h-9"
                            required
                          />
                        </div>
                      </motion.div>

                      <motion.div 
                        variants={{
                          hidden: { opacity: 0, y: 6 },
                          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 26 } }
                        }}
                        className="flex flex-col gap-1"
                      >
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] font-bold text-text-muted uppercase tracking-wider font-mono font-bold">Password</label>
                          {authMode === 'login' && (
                            <button
                              type="button"
                              onClick={() => { setAuthMode('forgot'); setSimulatedError(null); }}
                              className="text-[10px] font-bold text-[#0052FF] hover:underline cursor-pointer"
                            >
                              {lang === 'VN' ? 'Quên mật khẩu?' : 'Forgot password?'}
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted/65" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full bg-bg-card border border-border-primary focus:border-[#0052FF] focus:ring-1 focus:ring-[#0052FF] py-1.5 pl-9 pr-11 rounded-lg text-xs font-semibold outline-none transition-all placeholder:text-text-muted/40 h-9"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-primary transition-all active:scale-95"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </motion.div>

                      <motion.button
                        variants={{
                          hidden: { opacity: 0, y: 6 },
                          show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 26 } }
                        }}
                        type="submit"
                        disabled={isLoading}
                        className="w-full bg-brand-cobalt hover:bg-[#0042D0] py-2 text-white font-bold text-[11px] rounded-lg transition-all shadow-md shadow-[#0052FF]/10 flex items-center justify-center gap-1.5 cursor-pointer font-mono uppercase tracking-wide h-9"
                      >
                        {isLoading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin font-bold" />
                        ) : (
                          <>
                            <span>{authMode === 'login' ? (lang === 'VN' ? 'Đăng Nhập Ngay' : 'Authenticate') : (lang === 'VN' ? 'Tạo Tài Khoản' : 'Register Account')}</span>
                            <ArrowRight className="w-3 h-3 stroke-[2.5]" />
                          </>
                        )}
                      </motion.button>
                    </motion.form>

                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-border-primary/60"></div>
                      <span className="flex-shrink mx-3 text-[9px] font-bold text-text-muted uppercase tracking-wider font-mono">Or connect with Google OAuth</span>
                      <div className="flex-grow border-t border-border-primary/60"></div>
                    </div>

                    <button
                      onClick={handleGoogleSignIn}
                      disabled={isLoading}
                      className="w-full flex items-center justify-center gap-2 py-2 border border-border-primary hover:bg-bg-secondary rounded-lg font-bold text-[10px] text-text-primary font-mono transition-all uppercase duration-200 cursor-pointer active:scale-[0.98] h-9"
                    >
                      <GoogleIcon />
                      <span>{authMode === 'login' ? (lang === 'VN' ? 'Tiếp tục với Google' : 'Continue with Google') : (lang === 'VN' ? 'Đăng ký qua Google' : 'Sign up with Google')}</span>
                    </button>

                    {/* Trust Seals & Security Badge to focus trust */}
                    <div className="mt-2 text-[10px] text-text-muted font-medium bg-emerald-500/[0.03] p-2 rounded-xl border border-emerald-500/10 border-dashed text-left flex items-start gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-bold text-text-primary text-[10.5px]">
                          {lang === 'VN' ? 'Kết nối mã hoá bảo mật SSL' : 'Secure Encrypted Connection'}
                        </div>
                        <div className="text-[9.5px] leading-tight text-text-muted mt-0.5">
                          {lang === 'VN' ? 'Hệ thống Smart Contract của FDASmart đã được audit bảo mật 100%, bảo vệ toàn diện tài sản và dữ liệu.' : 'FDASmart audited smart contracts encrypt work hashes and transactions decentralizely.'}
                        </div>
                      </div>
                    </div>

                    <div className="text-center mt-2">
                      {authMode === 'login' ? (
                        <p className="text-[11px] text-text-muted">
                          {lang === 'VN' ? 'Chưa tuyển khoản mới?' : 'New developer or client?'}{' '}
                          <button
                            onClick={() => { setAuthMode('register'); setSimulatedError(null); }}
                            className="font-bold text-[#0052FF] hover:underline cursor-pointer"
                          >
                            {lang === 'VN' ? 'Đăng ký ví ngay' : 'Sign up account here'}
                          </button>
                        </p>
                      ) : (
                        <p className="text-[11px] text-text-muted">
                          {lang === 'VN' ? 'Đã có tài khoản?' : 'Already stored profile?'}{' '}
                          <button
                            onClick={() => { setAuthMode('login'); setSimulatedError(null); }}
                            className="font-bold text-[#0052FF] hover:underline cursor-pointer"
                          >
                            {lang === 'VN' ? 'Quay lại đăng nhập' : 'Login directly'}
                          </button>
                        </p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      </motion.div>

      {/* Dynamic Modal Selector: Link Another Backup Wallet */}
      <AnimatePresence>
        {isAddWalletModalOpen && (
          <>
            {/* Backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="fixed inset-0 bg-[#0A2540]/60 backdrop-blur-[6px] z-[1000] cursor-default"
              onClick={() => { if (!connectingNewProvider) setIsAddWalletModalOpen(false); }}
            />

            {/* Modal Body with swipe-to-dismiss support */}
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.93, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 350 }}
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: 0, right: 380 }}
              dragElastic={{ left: 0.05, right: 0.2 }}
              onDragEnd={(event, info) => {
                // Wipe to dismiss is only active if we are not in loading/connecting flow
                if (!connectingNewProvider && (info.offset.x > 80 || info.velocity.x > 250)) {
                  setIsAddWalletModalOpen(false);
                }
              }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-[380px] bg-bg-primary border border-border-primary rounded-3xl shadow-[0_32px_80px_rgba(0,0,0,0.3)] z-[1001] p-6 flex flex-col gap-4 overflow-hidden touch-pan-y"
            >
              {/* Drag Indicator Pill */}
              <div className="md:hidden w-12 h-1 bg-neutral-400/25 rounded-full mx-auto mb-1 shrink-0" />
              
              {/* Swipe to dismiss indicator tag */}
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-mono tracking-wider text-text-muted font-bold uppercase md:hidden">
                  ✨ {lang === 'VN' ? 'Vuốt sang phải để đóng' : 'Swipe right to close'}
                </span>
                {!connectingNewProvider && (
                  <button
                    onClick={() => setIsAddWalletModalOpen(false)}
                    className="p-1.5 rounded-full hover:bg-bg-secondary transition-colors text-text-muted hover:text-text-primary ml-auto cursor-pointer"
                    aria-label="Close Modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Wallet provider selection lists with multi-connection feedback */}
              <>
                <div className="text-left">
                  <h3 className="text-base font-black text-text-primary tracking-tight">
                    {lang === 'VN' ? 'Liên kết thêm ví khác' : 'Link Another Wallet'}
                  </h3>
                  <p className="text-[11px] text-text-muted mt-0.5 leading-normal">
                    {lang === 'VN' 
                      ? 'Chọn một trong các nhà cung cấp phổ biến sau để liên kết tự động.' 
                      : 'Select from available secure keystores to deploy unified automated backups.'}
                  </p>
                </div>

                {/* Search bar inside multi-wallet modal */}
                <div className="relative">
                  <input
                    type="text"
                    value={modalWalletSearch}
                    onChange={(e) => setModalWalletSearch(e.target.value)}
                    placeholder={lang === 'VN' ? 'Tìm nhà cung cấp ví...' : 'Search wallet providers...'}
                    className="w-full pl-9 pr-8 py-2 bg-bg-card border border-border-primary rounded-xl text-xs placeholder:text-text-muted/65 text-text-primary focus:outline-none focus:border-brand-cobalt transition-colors"
                  />
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted/65" />
                  {modalWalletSearch && (
                    <button 
                      onClick={() => setModalWalletSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#0052FF]"
                    >
                      {lang === 'VN' ? 'Xoá' : 'Clear'}
                    </button>
                  )}
                </div>

                {/* Category Filter inside multi-wallet modal */}
                <div className="flex flex-wrap gap-1">
                  {[
                    { id: 'all', label: lang === 'VN' ? 'Tất cả' : 'All' },
                    { id: 'popular', label: lang === 'VN' ? 'Phổ biến' : 'Popular' },
                    { id: 'multi-chain', label: lang === 'VN' ? 'Đa chuỗi' : 'Multi-chain' },
                    { id: 'hardware', label: lang === 'VN' ? 'Ví cứng' : 'Hardware (Safe)' }
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setModalSelectedCategory(cat.id as any)}
                      className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                        modalSelectedCategory === cat.id
                          ? 'bg-brand-cobalt border-brand-cobalt text-white'
                          : 'bg-bg-card border-border-primary text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {/* List Container */}
                <div className="max-h-[240px] overflow-y-auto pr-0.5 flex flex-col gap-1.5 scrollbar-thin scrollbar-thumb-border-primary">
                  {(() => {
                    const walletCatalog = [
                      { id: 'metamask', name: 'MetaMask', desc: 'Browser Extension & Mobile App', popular: true, category: 'popular', icon: <MetamaskIcon className="w-5.5 h-5.5" /> },
                      { id: 'binance', name: 'Binance Web3 Wallet', desc: 'Secure Binance Ecosystem Bridge', popular: true, category: 'popular', icon: <BinanceWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'coinbase', name: 'Coinbase Wallet', desc: 'Safe smart contract credential', popular: true, category: 'popular', icon: <CoinbaseWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'trust', name: 'Trust Wallet', desc: 'Trust Multi-chain Cryptography', popular: true, category: 'multi-chain', icon: <TrustWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'phantom', name: 'Phantom Wallet', desc: 'Solana & EVM key signature', popular: false, category: 'multi-chain', icon: <PhantomWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'okx', name: 'OKX Web3 Wallet', desc: 'OKX Decentralized wallet', popular: false, category: 'multi-chain', icon: <OKXWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'ledger', name: 'Ledger Live', desc: 'Cold storage physical ledger device', popular: false, category: 'hardware', icon: <LedgerWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'safe', name: 'Safe (Gnosis Multi-sig)', desc: 'Enterprise cryptographic vaults', popular: false, category: 'hardware', icon: <SafeWalletIcon className="w-5.5 h-5.5" /> },
                      { id: 'walletconnect', name: 'WalletConnect App', desc: 'Standard mobile qr-code bridge', popular: false, category: 'multi-chain', icon: <WalletConnectIcon className="w-5.5 h-5.5" /> }
                    ];

                    const filtered = walletCatalog.filter(wallet => {
                      const matchesSearch = wallet.name.toLowerCase().includes(modalWalletSearch.toLowerCase()) || 
                                            wallet.desc.toLowerCase().includes(modalWalletSearch.toLowerCase());
                      if (modalSelectedCategory === 'all') return matchesSearch;
                      if (modalSelectedCategory === 'popular') return matchesSearch && (wallet.popular || wallet.category === 'popular');
                      if (modalSelectedCategory === 'hardware') return matchesSearch && wallet.category === 'hardware';
                      if (modalSelectedCategory === 'multi-chain') return matchesSearch && wallet.category === 'multi-chain';
                      return matchesSearch;
                    });

                    if (filtered.length === 0) {
                      return (
                        <div className="text-center py-6 border border-dashed border-border-primary rounded-2xl bg-bg-secondary/40">
                          <Info className="w-4 h-4 text-text-muted mx-auto mb-1" />
                          <div className="text-[10px] text-text-muted font-bold">
                            {lang === 'VN' ? 'Không thấy nhà cung cấp này' : 'No wallet provider found'}
                          </div>
                        </div>
                      );
                    }

                    return filtered.map((provider) => {
                      const status = providerStatuses[provider.id] || 'disconnected';
                      const isConnecting = status === 'connecting';
                      const isConnected = status === 'connected';
                      const isError = status === 'error';
                      const address = providerAddresses[provider.id];

                      return (
                        <div
                          key={provider.id}
                          className={`w-full flex items-center justify-between p-2.5 bg-bg-card hover:bg-bg-secondary border rounded-xl transition-all text-left ${
                            isConnecting ? 'border-brand-cobalt bg-brand-cobalt/5' :
                            isConnected ? 'border-emerald-500/20 bg-emerald-500/[0.02]' :
                            isError ? 'border-rose-500/20 bg-rose-500/[0.02]' : 'border-border-primary hover:border-brand-cobalt/30'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <div className="w-7.5 h-7.5 rounded-lg bg-bg-primary flex items-center justify-center p-1 border border-border-primary shadow-sm shrink-0">
                              {provider.icon}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-text-primary flex items-center gap-1.5 leading-snug">
                                <span className="truncate">{provider.name}</span>
                                {provider.popular && (
                                  <span className="text-[8px] bg-[#0052FF]/10 text-[#0052FF] px-1 rounded font-black scale-90 shrink-0">Hot</span>
                                )}
                              </div>
                              {isConnected && address ? (
                                <div className="text-[9.5px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                                  {address.slice(0, 8)}...{address.slice(-6)}
                                </div>
                              ) : (
                                <div className="text-[9.5px] text-text-muted mt-0.5 line-clamp-1">{provider.desc}</div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isConnecting && (
                              <div className="flex items-center gap-1 bg-brand-cobalt/10 text-brand-cobalt px-2 py-1 rounded-lg text-[9px] font-mono font-bold uppercase animate-pulse">
                                <RefreshCw className="w-3 h-3 animate-spin text-[#0052FF]" />
                                <span className="hidden xs:inline">{lang === 'VN' ? 'Đang nối...' : 'Linking...'}</span>
                              </div>
                            )}

                            {isConnected && (
                              <div className="flex items-center gap-1">
                                <span className="flex items-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold">
                                  {lang === 'VN' ? 'Đã nối' : 'Linked'}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (address) triggerDisconnectConfirmation(address);
                                  }}
                                  className="p-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 transition-colors cursor-pointer"
                                  title={lang === 'VN' ? 'Huỷ liên kết' : 'Disconnect'}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}

                            {isError && (
                              <div className="flex items-center gap-1">
                                <span className="flex items-center bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold truncate">
                                  <AlertCircle className="w-2.5 h-2.5 text-rose-500 mr-0.5" />
                                  <span>{lang === 'VN' ? 'Lỗi' : 'Failed'}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleSelectNewWalletProvider(provider.id, provider.name)}
                                  className="bg-brand-cobalt hover:bg-[#0042D0] text-white px-2 py-0.5 rounded-lg text-[9px] font-bold transition-all cursor-pointer shadow-sm shadow-[#0052FF]/10 active:scale-95"
                                >
                                  {lang === 'VN' ? 'Thử' : 'Retry'}
                                </button>
                              </div>
                            )}

                            {status === 'disconnected' && (
                              <button
                                type="button"
                                onClick={() => handleSelectNewWalletProvider(provider.id, provider.name)}
                                className="flex items-center gap-1 text-[10px] bg-bg-secondary hover:bg-bg-primary border border-border-primary text-text-muted hover:text-text-primary px-2 py-1 rounded-lg font-bold group-hover:border-brand-cobalt group-hover:text-brand-cobalt transition-colors cursor-pointer"
                              >
                                <span>{lang === 'VN' ? 'Liên kết' : 'Link'}</span>
                                <Plus className="w-3 h-3 transition-transform group-hover:rotate-90 duration-200" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Dynamic Modal Selector: Confirm Unlink Wallet */}
      <AnimatePresence>
        {isDisconnectConfirmOpen && (
          <>
            {/* Backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-[#0A2540]/60 backdrop-blur-[6px] z-[1200] cursor-default"
              onClick={() => { setIsDisconnectConfirmOpen(false); setAddressToDisconnect(null); }}
            />

            {/* Modal Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", damping: 25, stiffness: 350 }}
              className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-[380px] bg-bg-card border border-border-primary/80 shadow-2xl rounded-3xl p-6 z-[1300] overflow-hidden flex flex-col gap-5 text-center"
            >
              <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center text-rose-500 mx-auto">
                <Trash2 className="w-5 h-5 animate-pulse" />
              </div>

              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-black text-text-primary tracking-tight">
                  {lang === 'VN' ? 'Xác nhận hủy liên kết' : 'Confirm Unlink Wallet'}
                </h3>
                <p className="text-xs text-text-muted leading-relaxed">
                  {lang === 'VN'
                    ? 'Bạn có chắc chắn muốn huỷ liên kết địa chỉ ví sau khỏi hệ thống không?'
                    : 'Are you sure you want to unlink the following wallet address from the system?'}
                </p>
                {addressToDisconnect && (
                  <div className="mt-2 text-[11px] font-mono font-bold bg-bg-secondary p-2.5 rounded-xl border border-border-primary text-rose-600 dark:text-rose-400 break-all select-all">
                    {addressToDisconnect}
                  </div>
                )}
              </div>

              <div className="flex gap-2.5 w-full mt-1">
                <button
                  type="button"
                  onClick={() => { setIsDisconnectConfirmOpen(false); setAddressToDisconnect(null); }}
                  className="flex-1 py-2.5 bg-bg-secondary hover:bg-bg-primary text-text-primary border border-border-primary rounded-xl text-xs font-bold transition-all cursor-pointer select-none active:scale-95"
                >
                  {lang === 'VN' ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={confirmDisconnect}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg shadow-rose-600/15 select-none active:scale-95"
                >
                  {lang === 'VN' ? 'Huỷ liên kết' : 'Confirm Unlink'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
