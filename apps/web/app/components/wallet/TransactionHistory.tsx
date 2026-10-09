"use client";

import React, { useState, useMemo } from 'react';
import { 
  ArrowDownLeft, 
  ArrowUpRight, 
  ArrowRightLeft, 
  ShieldCheck, 
  Check, 
  Clock, 
  AlertCircle, 
  Search, 
  Download, 
  ExternalLink, 
  Copy, 
  History, 
  X,
  ChevronRight
} from 'lucide-react';

export interface TransactionRecord {
  id: string;
  type: 'deposit' | 'withdraw' | 'escrow_release' | 'transfer';
  asset: string;
  amount: number;
  usdValue: number;
  networkOrMethod: string;
  status: 'completed' | 'processing' | 'pending' | 'failed';
  txHash?: string;
  timestamp: string;
  destinationOrSource: string;
  feeUSD?: number;
  note?: string;
}

export interface TransactionHistoryProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  transactions?: TransactionRecord[];
  showBalances?: boolean;
  onDepositClick?: () => void;
  onWithdrawClick?: () => void;
  maxItems?: number;
  isCompact?: boolean;
  className?: string;
}

const DEFAULT_SAMPLE_TRANSACTIONS: TransactionRecord[] = [
  {
    id: 'tx-100-pending',
    type: 'withdraw',
    asset: 'AVAX',
    amount: 12.50,
    usdValue: 355.00,
    networkOrMethod: 'Avalanche C-Chain',
    status: 'processing',
    txHash: '0xa411928374619283746192837461928374619283746192837461928374cc8821',
    timestamp: '23/09/2026 17:05',
    destinationOrSource: '0x9182...88A1 (Pending 12/32 blocks)',
    feeUSD: 0.15,
    note: 'Awaiting Avalanche L1 finality confirmation'
  },
  {
    id: 'tx-101',
    type: 'deposit',
    asset: 'USDC',
    amount: 500.00,
    usdValue: 500.00,
    networkOrMethod: 'VietQR Banking (Techcombank)',
    status: 'completed',
    txHash: '0x8f2a99d412b3e87019c4b10091823abce1283941a87b1c3e10f92b7164c4b123',
    timestamp: '23/09/2026 14:20',
    destinationOrSource: 'VietQR Auto Gateway 24/7',
    feeUSD: 0.00,
    note: 'Instant bank credit'
  },
  {
    id: 'tx-102',
    type: 'escrow_release',
    asset: 'USDC',
    amount: 450.00,
    usdValue: 450.00,
    networkOrMethod: 'Smart Contract Escrow (L2)',
    status: 'completed',
    txHash: '0x3e11aa7881023910c2299a200192847291a9284918293849102938491099a291',
    timestamp: '22/09/2026 18:45',
    destinationOrSource: 'Contract Milestone #MS-8812 Release',
    feeUSD: 0.05,
    note: 'Milestone 2 approval for UI/UX Design project'
  },
  {
    id: 'tx-103',
    type: 'withdraw',
    asset: 'USDC',
    amount: 200.00,
    usdValue: 200.00,
    networkOrMethod: 'Arbitrum One',
    status: 'completed',
    txHash: '0x71C8A942E16124578a1c8930c2c2f10b8F2c38A919283746192837461938A922',
    timestamp: '20/09/2026 09:12',
    destinationOrSource: '0x71C8A942E...b8F2c38A9',
    feeUSD: 0.20,
    note: 'Withdrawal to cold storage'
  },
  {
    id: 'tx-104',
    type: 'deposit',
    asset: 'ETH',
    amount: 0.05,
    usdValue: 155.26,
    networkOrMethod: 'Base L2',
    status: 'completed',
    txHash: '0x1b44918237461928374619283746192837461928374619283746192837ee2901',
    timestamp: '18/09/2026 16:30',
    destinationOrSource: 'MetaMask External Wallet (0x82F4...4E21)',
    feeUSD: 0.02
  },
  {
    id: 'tx-105',
    type: 'withdraw',
    asset: 'USDC',
    amount: 150.00,
    usdValue: 150.00,
    networkOrMethod: 'Vietcombank 24/7',
    status: 'completed',
    txHash: 'VCB_REF_99182374',
    timestamp: '15/09/2026 11:05',
    destinationOrSource: 'STK: 1018 **** 9912 (NGUYEN VAN A)',
    feeUSD: 0.00
  },
  {
    id: 'tx-106',
    type: 'transfer',
    asset: 'PROVA',
    amount: 500.00,
    usdValue: 148.50,
    networkOrMethod: 'Internal P2P Network',
    status: 'completed',
    txHash: '0x9928172635418273645192837461928374619283746192837461928374aa1192',
    timestamp: '12/09/2026 15:40',
    destinationOrSource: 'Developer Bounty Reward #DEV-402',
    feeUSD: 0.00
  }
];

export default function TransactionHistory({
  lang = 'VN',
  theme: _theme = 'light',
  transactions = DEFAULT_SAMPLE_TRANSACTIONS,
  showBalances = true,
  onDepositClick,
  onWithdrawClick,
  maxItems,
  isCompact: _isCompact = false,
  className = ''
}: TransactionHistoryProps) {
  const isVN = lang === 'VN';

  // Filters & Search
  const [activeTab, setActiveTab] = useState<'all' | 'deposit' | 'withdraw' | 'pending' | 'escrow' | 'transfer'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'processing' | 'failed'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedTxDetail, setSelectedTxDetail] = useState<TransactionRecord | null>(null);

  // Copy handler
  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Tab Counts
  const tabCounts = useMemo(() => {
    return {
      all: transactions.length,
      deposit: transactions.filter(t => t.type === 'deposit').length,
      withdraw: transactions.filter(t => t.type === 'withdraw').length,
      pending: transactions.filter(t => t.status === 'processing' || t.status === 'pending').length,
      escrow: transactions.filter(t => t.type === 'escrow_release').length,
      transfer: transactions.filter(t => t.type === 'transfer').length,
    };
  }, [transactions]);

  // Filtered List
  const filteredList = useMemo(() => {
    return transactions.filter(tx => {
      // Tab filter
      if (activeTab === 'deposit' && tx.type !== 'deposit') return false;
      if (activeTab === 'withdraw' && tx.type !== 'withdraw') return false;
      if (activeTab === 'pending' && tx.status !== 'processing' && tx.status !== 'pending') return false;
      if (activeTab === 'escrow' && tx.type !== 'escrow_release') return false;
      if (activeTab === 'transfer' && tx.type !== 'transfer') return false;

      // Status filter
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;

      // Search query
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchAsset = tx.asset.toLowerCase().includes(query);
        const matchMethod = tx.networkOrMethod.toLowerCase().includes(query);
        const matchDest = tx.destinationOrSource.toLowerCase().includes(query);
        const matchHash = tx.txHash ? tx.txHash.toLowerCase().includes(query) : false;
        if (!matchAsset && !matchMethod && !matchDest && !matchHash) {
          return false;
        }
      }

      return true;
    });
  }, [transactions, activeTab, statusFilter, searchQuery]);

  const displayedList = maxItems ? filteredList.slice(0, maxItems) : filteredList;

  // Render Status Badge
  const renderStatusBadge = (status: TransactionRecord['status']) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <Check className="w-2.5 h-2.5" />
            <span>{isVN ? 'Thành công' : 'Completed'}</span>
          </span>
        );
      case 'processing':
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Clock className="w-2.5 h-2.5 animate-spin" />
            <span>{isVN ? 'Đang xử lý' : 'Processing'}</span>
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            <AlertCircle className="w-2.5 h-2.5" />
            <span>{isVN ? 'Thất bại' : 'Failed'}</span>
          </span>
        );
      default:
        return null;
    }
  };

  // Render Type Icon & Info
  const getTypeDetails = (type: TransactionRecord['type']) => {
    switch (type) {
      case 'deposit':
        return {
          title: isVN ? 'Nạp tiền vào ví' : 'Deposit to Wallet',
          badge: isVN ? 'Nạp' : 'Deposit',
          icon: ArrowDownLeft,
          iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          amountPrefix: '+',
          amountClass: 'text-emerald-600 dark:text-emerald-400'
        };
      case 'withdraw':
        return {
          title: isVN ? 'Rút tiền' : 'Withdrawal',
          badge: isVN ? 'Rút' : 'Withdraw',
          icon: ArrowUpRight,
          iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
          amountPrefix: '-',
          amountClass: 'text-rose-600 dark:text-rose-400'
        };
      case 'escrow_release':
        return {
          title: isVN ? 'Giải ngân Escrow' : 'Escrow Milestone Release',
          badge: isVN ? 'Ký quỹ' : 'Escrow',
          icon: ShieldCheck,
          iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
          amountPrefix: '+',
          amountClass: 'text-emerald-600 dark:text-emerald-400'
        };
      case 'transfer':
      default:
        return {
          title: isVN ? 'Chuyển tiền P2P' : 'P2P Transfer',
          badge: isVN ? 'Chuyển' : 'Transfer',
          icon: ArrowRightLeft,
          iconBg: 'bg-blue-500/10 text-brand-cobalt dark:text-blue-400',
          amountPrefix: '±',
          amountClass: 'text-brand-cobalt dark:text-blue-400'
        };
    }
  };

  // Export CSV simulation
  const handleExportCSV = () => {
    const headers = ['ID', 'Type', 'Asset', 'Amount', 'USD Value', 'Network/Method', 'Status', 'Timestamp', 'TxHash', 'Destination/Source'];
    const rows = filteredList.map(tx => [
      tx.id,
      tx.type,
      tx.asset,
      tx.amount,
      tx.usdValue,
      `"${tx.networkOrMethod}"`,
      tx.status,
      `"${tx.timestamp}"`,
      tx.txHash || '',
      `"${tx.destinationOrSource}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `prova_wallet_transactions_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className={`rounded-3xl bg-bg-card border border-border-primary p-5 sm:p-6 shadow-sm space-y-5 text-left ${className}`}>
      
      {/* ── HEADER & SEARCH BAR ────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border-primary/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
            <History className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold tracking-tight text-text-primary font-heading">
                {isVN ? 'Lịch sử Giao dịch Nạp & Rút' : 'Deposit & Withdrawal History'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-bg-secondary text-text-muted border border-border-primary">
                {filteredList.length} {isVN ? 'giao dịch' : 'records'}
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              {isVN 
                ? 'Ghi nhận minh bạch trên Blockchain Layer-2 & Cổng ngân hàng VietQR' 
                : 'Auditable records across Layer-2 blockchains & VietQR banking'}
            </p>
          </div>
        </div>

        {/* Action buttons: Search & Export CSV */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Search Box */}
          <div className="relative flex-1 sm:w-60 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isVN ? 'Tìm token, hash, ví...' : 'Search token, hash, address...'}
              className="w-full pl-9 pr-3 py-1.5 bg-bg-secondary border border-border-primary rounded-xl text-xs font-bold text-text-primary placeholder:text-text-muted outline-none focus:border-brand-cobalt transition-colors"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Export CSV Button */}
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-bg-secondary hover:bg-border-primary/40 border border-border-primary rounded-xl text-xs font-bold text-text-muted hover:text-text-primary transition-colors cursor-pointer"
            title={isVN ? 'Xuất báo cáo CSV' : 'Export CSV'}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isVN ? 'Xuất CSV' : 'Export'}</span>
          </button>
        </div>
      </div>

      {/* ── FILTER TABS ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Type Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-bg-secondary/70 rounded-2xl border border-border-primary/50 overflow-x-auto max-w-full w-full sm:w-auto min-w-0">
          {[
            { id: 'all', label: isVN ? 'Tất cả' : 'All', count: tabCounts.all },
            { id: 'deposit', label: isVN ? 'Nạp tiền' : 'Deposits', count: tabCounts.deposit },
            { id: 'withdraw', label: isVN ? 'Rút tiền' : 'Withdrawals', count: tabCounts.withdraw },
            { id: 'pending', label: isVN ? 'Đang xử lý' : 'Pending', count: tabCounts.pending, isAlert: tabCounts.pending > 0 },
            { id: 'escrow', label: isVN ? 'Ký quỹ' : 'Escrow', count: tabCounts.escrow },
            { id: 'transfer', label: isVN ? 'Chuyển P2P' : 'Transfers', count: tabCounts.transfer }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? 'bg-bg-card text-brand-cobalt dark:text-blue-400 shadow-sm border border-border-primary'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                activeTab === tab.id
                  ? 'bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400'
                  : tab.isAlert 
                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 animate-pulse'
                    : 'bg-bg-secondary text-text-muted'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Status Quick Filter */}
        <div className="flex items-center gap-2 self-end sm:self-auto text-xs text-text-muted font-bold">
          <span>{isVN ? 'Trạng thái:' : 'Status:'}</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-2.5 py-1 bg-bg-secondary border border-border-primary rounded-xl text-xs font-bold text-text-primary outline-none cursor-pointer"
          >
            <option value="all">{isVN ? 'Tất cả trạng thái' : 'All Status'}</option>
            <option value="completed">{isVN ? 'Thành công' : 'Completed'}</option>
            <option value="processing">{isVN ? 'Đang xử lý' : 'Processing'}</option>
            <option value="failed">{isVN ? 'Thất bại' : 'Failed'}</option>
          </select>
        </div>
      </div>

      {/* ── TRANSACTIONS TABLE / LIST ─────────────────────────────────────────── */}
      <div className="divide-y divide-border-primary/50">
        {displayedList.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-bg-secondary border border-border-primary flex items-center justify-center mx-auto text-text-muted">
              <History className="w-6 h-6 opacity-60" />
            </div>
            <div>
              <p className="text-sm font-bold text-text-primary">
                {isVN ? 'Không tìm thấy giao dịch nào phù hợp' : 'No matching transactions found'}
              </p>
              <p className="text-xs text-text-muted mt-1">
                {searchQuery || activeTab !== 'all' || statusFilter !== 'all'
                  ? (isVN ? 'Hãy thử đổi bộ lọc hoặc từ khóa tìm kiếm' : 'Try adjusting your filters or search keyword')
                  : (isVN ? 'Thực hiện nạp hoặc rút tiền để ghi nhận lịch sử tại đây' : 'Make your first deposit or withdrawal to see history')}
              </p>
            </div>
            {(onDepositClick || onWithdrawClick) && (
              <div className="flex items-center justify-center gap-2 pt-2">
                {onDepositClick && (
                  <button
                    onClick={onDepositClick}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition-all cursor-pointer"
                  >
                    {isVN ? 'Nạp tiền ngay' : 'Deposit Now'}
                  </button>
                )}
                {onWithdrawClick && (
                  <button
                    onClick={onWithdrawClick}
                    className="px-4 py-2 bg-bg-secondary hover:bg-border-primary border border-border-primary text-text-primary rounded-xl text-xs font-extrabold transition-all cursor-pointer"
                  >
                    {isVN ? 'Rút tiền' : 'Withdraw'}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          displayedList.map(tx => {
            const typeInfo = getTypeDetails(tx.type);
            const IconComp = typeInfo.icon;

            return (
              <div 
                key={tx.id} 
                onClick={() => setSelectedTxDetail(tx)}
                className="py-3.5 px-2.5 sm:px-3 hover:bg-bg-secondary/60 rounded-2xl transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
              >
                {/* Left: Icon, Type, Method, and Timestamp */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${typeInfo.iconBg} transition-transform group-hover:scale-105`}>
                    <IconComp className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-xs text-text-primary group-hover:text-brand-cobalt transition-colors">
                        {typeInfo.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-bg-secondary border border-border-primary/60 text-text-muted">
                        {tx.networkOrMethod}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-text-muted truncate">
                      <span className="font-mono">{tx.timestamp}</span>
                      <span>•</span>
                      <span className="truncate max-w-[200px] sm:max-w-xs">{tx.destinationOrSource}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Status Badge */}
                <div className="flex items-center justify-between sm:justify-end gap-4 pl-13 sm:pl-0">
                  <div className="text-left sm:text-right">
                    <p className={`font-mono font-extrabold text-xs sm:text-sm tracking-tight ${typeInfo.amountClass}`}>
                      {showBalances ? (
                        <>
                          {typeInfo.amountPrefix}{tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} {tx.asset}
                        </>
                      ) : (
                        '••••••••'
                      )}
                    </p>
                    <p className="text-[10px] font-mono text-text-muted">
                      {showBalances ? `≈ $${tx.usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD` : '••••'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {renderStatusBadge(tx.status)}
                    <ChevronRight className="w-4 h-4 text-text-muted group-hover:text-text-primary group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ── TRANSACTION DETAILS MODAL ────────────────────────────────────────── */}
      {selectedTxDetail && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 max-w-lg w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${getTypeDetails(selectedTxDetail.type).iconBg}`}>
                  {React.createElement(getTypeDetails(selectedTxDetail.type).icon, { className: 'w-5 h-5' })}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary font-heading">
                    {isVN ? 'Chi tiết Giao dịch' : 'Transaction Details'}
                  </h3>
                  <p className="text-[11px] font-mono text-text-muted">
                    ID: {selectedTxDetail.id}
                  </p>
                </div>
              </div>

              <button 
                onClick={() => setSelectedTxDetail(null)}
                className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Amount Hero */}
            <div className="p-4 bg-bg-secondary/60 rounded-2xl border border-border-primary text-center space-y-1">
              <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider">
                {isVN ? 'Số lượng giao dịch' : 'Transaction Amount'}
              </span>
              <div className={`text-2xl font-extrabold font-mono ${getTypeDetails(selectedTxDetail.type).amountClass}`}>
                {getTypeDetails(selectedTxDetail.type).amountPrefix}{selectedTxDetail.amount.toLocaleString()} {selectedTxDetail.asset}
              </div>
              <p className="text-xs font-mono font-bold text-text-muted">
                ≈ ${selectedTxDetail.usdValue.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
              </p>
            </div>

            {/* Details Table */}
            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                <span className="text-text-muted">{isVN ? 'Loại giao dịch:' : 'Transaction Type:'}</span>
                <span className="font-bold text-text-primary">{getTypeDetails(selectedTxDetail.type).title}</span>
              </div>

              <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                <span className="text-text-muted">{isVN ? 'Trạng thái:' : 'Status:'}</span>
                <span>{renderStatusBadge(selectedTxDetail.status)}</span>
              </div>

              <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                <span className="text-text-muted">{isVN ? 'Mạng lưới / Cổng:' : 'Network / Method:'}</span>
                <span className="font-bold text-text-primary">{selectedTxDetail.networkOrMethod}</span>
              </div>

              <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                <span className="text-text-muted">{isVN ? 'Thời gian:' : 'Timestamp:'}</span>
                <span className="font-mono font-bold text-text-primary">{selectedTxDetail.timestamp}</span>
              </div>

              <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                <span className="text-text-muted">{isVN ? 'Nguồn / Đích đến:' : 'Source / Destination:'}</span>
                <span className="font-mono text-text-primary truncate max-w-[240px] text-right font-bold">
                  {selectedTxDetail.destinationOrSource}
                </span>
              </div>

              {selectedTxDetail.feeUSD !== undefined && (
                <div className="flex justify-between py-1.5 border-b border-border-primary/40">
                  <span className="text-text-muted">{isVN ? 'Phí giao dịch (Gas/Fee):' : 'Transaction Fee:'}</span>
                  <span className="font-mono font-bold text-emerald-600">
                    {selectedTxDetail.feeUSD === 0 ? (isVN ? 'Miễn phí (0 USD)' : 'Free (0 USD)') : `$${selectedTxDetail.feeUSD} USD`}
                  </span>
                </div>
              )}

              {/* TX HASH ROW */}
              {selectedTxDetail.txHash && (
                <div className="pt-1">
                  <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block mb-1">
                    {isVN ? 'Mã băm giao dịch (TxHash / Receipt):' : 'Transaction Hash / Receipt:'}
                  </span>
                  <div className="flex items-center gap-2 p-2.5 bg-bg-secondary rounded-xl border border-border-primary">
                    <span className="font-mono text-xs font-bold text-brand-cobalt truncate select-all flex-1">
                      {selectedTxDetail.txHash}
                    </span>
                    <button
                      onClick={() => handleCopy(selectedTxDetail.txHash || '', 'tx_detail_copy')}
                      className="p-1.5 rounded-lg hover:bg-bg-card text-text-muted hover:text-text-primary transition-colors cursor-pointer shrink-0"
                      title={isVN ? 'Sao chép' : 'Copy'}
                    >
                      {copiedId === 'tx_detail_copy' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-border-primary/60">
              <button
                onClick={() => {
                  if (selectedTxDetail.txHash && selectedTxDetail.txHash.startsWith('0x')) {
                    window.open(`https://arbiscan.io/tx/${selectedTxDetail.txHash}`, '_blank');
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-bg-secondary hover:bg-border-primary text-text-primary text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isVN ? 'Xem trên Explorer' : 'View on Explorer'}</span>
              </button>

              <button
                onClick={() => setSelectedTxDetail(null)}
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
