"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Bell, 
  CheckCheck, 
  ArrowDownLeft, 
  ArrowUpRight, 
  ShieldCheck, 
  AlertCircle, 
  Clock, 
  Trash2, 
  X, 
  Check, 
  Copy, 
  ExternalLink, 
  Sparkles,
  Volume2,
  VolumeX
} from 'lucide-react';

export interface WalletNotification {
  id: string;
  type: 'deposit_confirmed' | 'withdraw_completed' | 'withdraw_processing' | 'escrow_released' | 'security_alert';
  title: string;
  message: string;
  asset?: string;
  amount?: number;
  usdValue?: number;
  network?: string;
  txHash?: string;
  timestamp: string; // ISO or formatted
  relativeTime: string;
  isRead: boolean;
  status?: 'completed' | 'processing' | 'failed';
}

export interface WalletNotificationCenterProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  initialNotifications?: WalletNotification[];
  onNotificationClick?: (notif: WalletNotification) => void;
  className?: string;
}

const DEFAULT_NOTIFICATIONS: WalletNotification[] = [
  {
    id: 'notif-1',
    type: 'deposit_confirmed',
    title: 'Nạp tiền thành công',
    message: 'Tài khoản của bạn đã được cộng +500.00 USDC qua cổng VietQR Banking (Techcombank 24/7).',
    asset: 'USDC',
    amount: 500.00,
    usdValue: 500.00,
    network: 'VietQR Banking (Techcombank)',
    txHash: '0x8f2a99d412b3e87019c4b10091823abce1283941a87b1c3e10f92b7164c4b123',
    timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    relativeTime: '5 phút trước',
    isRead: false,
    status: 'completed'
  },
  {
    id: 'notif-2',
    type: 'escrow_released',
    title: 'Giải ngân Milestone Escrow',
    message: 'Khách hàng đã nghiệm thu Milestone 2. Đã giải ngân +450.00 USDC từ hợp đồng #MS-8812 vào số dư khả dụng.',
    asset: 'USDC',
    amount: 450.00,
    usdValue: 450.00,
    network: 'Smart Contract Escrow (L2)',
    txHash: '0x3e11aa7881023910c2299a200192847291a9284918293849102938491099a291',
    timestamp: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    relativeTime: '45 phút trước',
    isRead: false,
    status: 'completed'
  },
  {
    id: 'notif-3',
    type: 'withdraw_completed',
    title: 'Rút tiền hoàn tất',
    message: 'Giao dịch rút 200.00 USDC đến ví 0x71C8...38A9 trên mạng Arbitrum One đã hoàn tất xác thực On-Chain.',
    asset: 'USDC',
    amount: 200.00,
    usdValue: 200.00,
    network: 'Arbitrum One',
    txHash: '0x71C8A942E16124578a1c8930c2c2f10b8F2c38A919283746192837461938A922',
    timestamp: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    relativeTime: '4 giờ trước',
    isRead: true,
    status: 'completed'
  },
  {
    id: 'notif-4',
    type: 'deposit_confirmed',
    title: 'Xác nhận On-Chain ETH',
    message: 'Giao dịch nạp +0.05 ETH (≈ $155.26 USD) từ Base L2 đã đạt 64 block confirmations.',
    asset: 'ETH',
    amount: 0.05,
    usdValue: 155.26,
    network: 'Base L2',
    txHash: '0x1b44918237461928374619283746192837461928374619283746192837ee2901',
    timestamp: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    relativeTime: '1 ngày trước',
    isRead: true,
    status: 'completed'
  }
];

export default function WalletNotificationCenter({
  lang = 'VN',
  theme: _theme = 'light',
  initialNotifications = DEFAULT_NOTIFICATIONS,
  onNotificationClick,
  className = ''
}: WalletNotificationCenterProps) {
  const isVN = lang === 'VN';

  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'unread' | 'deposit' | 'withdraw'>('all');
  const [notifications, setNotifications] = useState<WalletNotification[]>(() => {
    try {
      const saved = localStorage.getItem('prova_wallet_notifications_v1');
      return saved ? JSON.parse(saved) : initialNotifications;
    } catch {
      return initialNotifications;
    }
  });
  const [isSoundEnabled, setIsSoundEnabled] = useState(true);
  const [selectedNotif, setSelectedNotif] = useState<WalletNotification | null>(null);
  const [copiedTx, setCopiedTx] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('prova_wallet_notifications_v1', JSON.stringify(notifications));
    } catch {
      // ignore
    }
  }, [notifications]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Global listener for new wallet events
  useEffect(() => {
    const handleNewWalletEvent = (e: Event) => {
      if (e instanceof CustomEvent && e.detail) {
        const payload = e.detail as Partial<WalletNotification>;
        const newNotif: WalletNotification = {
          id: `notif-${Date.now()}`,
          type: payload.type || 'deposit_confirmed',
          title: payload.title || (isVN ? 'Giao dịch ví mới' : 'New Wallet Transaction'),
          message: payload.message || '',
          asset: payload.asset || 'USDC',
          amount: payload.amount,
          usdValue: payload.usdValue,
          network: payload.network || 'L2 Smart Contract',
          txHash: payload.txHash || ('0x' + Math.random().toString(16).substring(2, 10)),
          timestamp: new Date().toISOString(),
          relativeTime: isVN ? 'Vừa xong' : 'Just now',
          isRead: false,
          status: 'completed'
        };

        setNotifications(prev => [newNotif, ...prev]);

        // Simple audio cue
        if (isSoundEnabled && typeof window !== 'undefined' && window.AudioContext) {
          try {
            const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 587.33; // D5
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
            osc.start();
            osc.stop(ctx.currentTime + 0.3);
          } catch {
            // AudioContext policy
          }
        }
      }
    };

    window.addEventListener('prova_wallet_notification_push', handleNewWalletEvent);
    return () => window.removeEventListener('prova_wallet_notification_push', handleNewWalletEvent);
  }, [isVN, isSoundEnabled]);

  // Counts
  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length;
  }, [notifications]);

  // Filtered Notifications
  const filteredNotifications = useMemo(() => {
    return notifications.filter(n => {
      if (activeFilter === 'unread') return !n.isRead;
      if (activeFilter === 'deposit') return n.type === 'deposit_confirmed' || n.type === 'escrow_released';
      if (activeFilter === 'withdraw') return n.type === 'withdraw_completed' || n.type === 'withdraw_processing';
      return true;
    });
  }, [notifications, activeFilter]);

  // Mark all as read
  const handleMarkAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  // Mark single as read
  const handleMarkAsRead = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
  };

  // Delete notification
  const handleDeleteNotif = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNotifications(prev => prev.filter(n => n.id !== id));
    if (selectedNotif?.id === id) {
      setSelectedNotif(null);
    }
  };

  // Clear all read
  const handleClearAllRead = () => {
    setNotifications(prev => prev.filter(n => !n.isRead));
  };

  // Copy txHash
  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTx(text);
    setTimeout(() => setCopiedTx(null), 2000);
  };

  // Simulate a test deposit notification
  const handleSimulateDeposit = () => {
    const event = new CustomEvent('prova_wallet_notification_push', {
      detail: {
        type: 'deposit_confirmed',
        title: isVN ? 'Xác nhận nạp tiền tự động' : 'Deposit Confirmed Automatically',
        message: isVN 
          ? 'Hệ thống đã xác nhận lệnh nạp +100.00 USDC thành công qua VietQR Napas 24/7.' 
          : 'System confirmed +100.00 USDC deposit successfully via instant banking.',
        asset: 'USDC',
        amount: 100.00,
        usdValue: 100.00,
        network: 'VietQR Banking 24/7',
        txHash: '0x' + Math.random().toString(16).substring(2, 10) + '...' + Math.random().toString(16).substring(2, 6)
      }
    });
    window.dispatchEvent(event);
  };

  // Helper for Icon & Badge Style
  const getNotificationStyle = (type: WalletNotification['type']) => {
    switch (type) {
      case 'deposit_confirmed':
        return {
          icon: ArrowDownLeft,
          colorClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
          badgeText: isVN ? 'Nạp tiền' : 'Deposit'
        };
      case 'withdraw_completed':
        return {
          icon: ArrowUpRight,
          colorClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
          badgeText: isVN ? 'Rút tiền' : 'Withdrawal'
        };
      case 'withdraw_processing':
        return {
          icon: Clock,
          colorClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
          badgeText: isVN ? 'Đang rút' : 'Processing'
        };
      case 'escrow_released':
        return {
          icon: ShieldCheck,
          colorClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
          badgeText: isVN ? 'Ký quỹ' : 'Escrow'
        };
      case 'security_alert':
      default:
        return {
          icon: AlertCircle,
          colorClass: 'bg-blue-500/10 text-brand-cobalt dark:text-blue-400 border-blue-500/20',
          badgeText: isVN ? 'Bảo mật' : 'Security'
        };
    }
  };

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      
      {/* ── TRIGGER BUTTON (BELL ICON WITH BADGE) ──────────────────────────── */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-bg-card border border-border-primary text-text-primary shadow-sm hover:border-brand-cobalt/40 transition-all cursor-pointer active:scale-90 shrink-0 group"
        aria-label="Wallet Notifications"
        title={isVN ? 'Thông báo giao dịch ví' : 'Wallet Notifications'}
      >
        <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-text-primary transition-transform group-hover:rotate-12 duration-200" />
        
        {/* Unread Counter Pulse Badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-rose-500 text-[9px] font-extrabold text-white ring-2 ring-bg-card shadow-xs animate-in zoom-in-50 duration-200">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* ── DROPDOWN POPOVER PANEL ─────────────────────────────────────────── */}
      {isOpen && (
        <div className="absolute right-0 mt-3 w-80 sm:w-96 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden animate-in fade-in-50 slide-in-from-top-2 duration-200">
          
          {/* Header */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400 flex items-center justify-center">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading flex items-center gap-1.5">
                  <span>{isVN ? 'Thông Báo Ví' : 'Wallet Alerts'}</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                      {unreadCount} {isVN ? 'mới' : 'new'}
                    </span>
                  )}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setIsSoundEnabled(!isSoundEnabled)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={isSoundEnabled ? (isVN ? 'Tắt âm báo' : 'Mute sound') : (isVN ? 'Bật âm báo' : 'Unmute sound')}
              >
                {isSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs & Quick Actions */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1">
              {[
                { id: 'all', label: isVN ? 'Tất cả' : 'All' },
                { id: 'unread', label: isVN ? 'Chưa đọc' : 'Unread' },
                { id: 'deposit', label: isVN ? 'Nạp' : 'Deposits' },
                { id: 'withdraw', label: isVN ? 'Rút' : 'Withdraws' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveFilter(tab.id as typeof activeFilter)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                    activeFilter === tab.id
                      ? 'bg-white dark:bg-[#182030] text-brand-cobalt dark:text-blue-400 shadow-sm border border-slate-200 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="text-[10px] font-extrabold text-brand-cobalt dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <CheckCheck className="w-3 h-3" />
                <span>{isVN ? 'Đọc tất cả' : 'Read all'}</span>
              </button>
            )}
          </div>

          {/* Notifications List */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {filteredNotifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-400">
                  <Bell className="w-5 h-5 opacity-40" />
                </div>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {isVN ? 'Không có thông báo nào' : 'No notifications'}
                </p>
                <button
                  onClick={handleSimulateDeposit}
                  className="px-3 py-1 bg-brand-cobalt/10 hover:bg-brand-cobalt/20 text-brand-cobalt dark:text-blue-400 text-[10px] font-extrabold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1 mt-1"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isVN ? 'Thử tạo thông báo nạp tiền' : 'Simulate deposit alert'}</span>
                </button>
              </div>
            ) : (
              filteredNotifications.map(notif => {
                const style = getNotificationStyle(notif.type);
                const IconComponent = style.icon;

                return (
                  <div
                    key={notif.id}
                    onClick={() => {
                      handleMarkAsRead(notif.id);
                      setSelectedNotif(notif);
                      onNotificationClick?.(notif);
                    }}
                    className={`p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start gap-3 cursor-pointer group relative ${
                      !notif.isRead ? 'bg-brand-cobalt/5 dark:bg-blue-500/10' : ''
                    }`}
                  >
                    {!notif.isRead && (
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-brand-cobalt dark:bg-blue-400" />
                    )}

                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${style.colorClass} mt-0.5`}>
                      <IconComponent className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                            {notif.title}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[8px] font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                            {style.badgeText}
                          </span>
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                          {notif.relativeTime}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {notif.message}
                      </p>

                      {notif.amount !== undefined && notif.asset && (
                        <div className="flex items-center justify-between text-[10px] font-mono font-bold pt-0.5">
                          <span className={notif.type === 'withdraw_completed' || notif.type === 'withdraw_processing' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                            {notif.type === 'withdraw_completed' || notif.type === 'withdraw_processing' ? '-' : '+'}{notif.amount} {notif.asset}
                          </span>
                          {notif.network && (
                            <span className="text-slate-400 dark:text-slate-500 text-[9px] truncate max-w-[120px]">
                              {notif.network}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={(e) => handleDeleteNotif(notif.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
                      title={isVN ? 'Xóa thông báo' : 'Delete'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <button
              onClick={handleSimulateDeposit}
              className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              <span>{isVN ? '+ Test Nạp tiền' : '+ Test Deposit'}</span>
            </button>

            {notifications.some(n => n.isRead) && (
              <button
                onClick={handleClearAllRead}
                className="text-[11px] font-bold text-slate-400 dark:text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                {isVN ? 'Xóa đã đọc' : 'Clear read'}
              </button>
            )}
          </div>

        </div>
      )}

      {/* ── NOTIFICATION DETAIL MODAL ────────────────────────────────────────── */}
      {selectedNotif && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-[2rem] p-6 max-w-md w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${getNotificationStyle(selectedNotif.type).colorClass}`}>
                  {React.createElement(getNotificationStyle(selectedNotif.type).icon, { className: 'w-5 h-5' })}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {selectedNotif.title}
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                    {selectedNotif.relativeTime} • {new Date(selectedNotif.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>

              <button 
                onClick={() => setSelectedNotif(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs leading-relaxed text-slate-900 dark:text-white font-medium">
              {selectedNotif.message}
            </div>

            {selectedNotif.amount !== undefined && (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">{isVN ? 'Số tiền:' : 'Amount:'}</span>
                  <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                    {selectedNotif.amount} {selectedNotif.asset}
                  </span>
                </div>

                {selectedNotif.network && (
                  <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">{isVN ? 'Mạng lưới:' : 'Network:'}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{selectedNotif.network}</span>
                  </div>
                )}

                {selectedNotif.txHash && (
                  <div className="pt-1">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block mb-1">
                      {isVN ? 'Mã xác nhận (TxHash / Receipt):' : 'TxHash / Receipt:'}
                    </span>
                    <div className="flex items-center gap-2 p-2.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800">
                      <span className="font-mono text-xs font-bold text-brand-cobalt dark:text-blue-400 truncate select-all flex-1">
                        {selectedNotif.txHash}
                      </span>
                      <button
                        onClick={() => handleCopy(selectedNotif.txHash || '')}
                        className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                        title={isVN ? 'Sao chép' : 'Copy'}
                      >
                        {copiedTx === selectedNotif.txHash ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              {selectedNotif.txHash && selectedNotif.txHash.startsWith('0x') ? (
                <button
                  onClick={() => window.open(`https://arbiscan.io/tx/${selectedNotif.txHash}`, '_blank')}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isVN ? 'Xem On-Chain' : 'View On-Chain'}</span>
                </button>
              ) : <div />}

              <button
                onClick={() => setSelectedNotif(null)}
                className="px-5 py-2 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-sm transition-all cursor-pointer"
              >
                {isVN ? 'Đóng' : 'Close'}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
