"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  Lock, 
  Unlock, 
  Edit3, 
  Copy, 
  Check, 
  X, 
  ChevronLeft, 
  ChevronRight
} from 'lucide-react';

interface UserManagementViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: 'Freelancer' | 'Client' | 'Admin' | 'Moderator';
  wallet: string;
  fullWallet: string;
  status: 'active' | 'banned';
  statusTextVN: string;
  statusTextEN: string;
  avatarSeed: string;
  avatarBg: string;
  joinedDate: string;
  completedJobs: number;
  totalVolume: string;
  reputation: number;
  kycTier: string;
  banReason?: string;
}

export default function UserManagementView({
  lang
}: UserManagementViewProps) {
  const isVN = lang === 'VN';

  // State for search and filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<'all' | 'Freelancer' | 'Client' | 'Admin' | 'Moderator'>('all');
  const [currentPage, setCurrentPage] = useState(1);

  // Users List matching image exactly
  const [users, setUsers] = useState<ManagedUser[]>([
    {
      id: 'usr-1',
      name: 'Nguyễn Văn A',
      email: 'nguyenvana@domain.com',
      role: 'Freelancer',
      wallet: '0x7a3...8f2c',
      fullWallet: '0x7a342B989c1Ef42F09Da578F8A43761D98f2cE21',
      status: 'active',
      statusTextVN: 'Hoạt động',
      statusTextEN: 'Active',
      avatarSeed: 'NguyenVanA',
      avatarBg: 'bg-emerald-500',
      joinedDate: '12/01/2025',
      completedJobs: 24,
      totalVolume: '14.8 ETH',
      reputation: 98,
      kycTier: 'Tier 3 Verified'
    },
    {
      id: 'usr-2',
      name: 'Trần Thị B',
      email: 'tranthib@domain.com',
      role: 'Client',
      wallet: '0x4b1...2d9e',
      fullWallet: '0x4b1C3574A999e083F81cde222AA41D99B2d9eF90',
      status: 'active',
      statusTextVN: 'Hoạt động',
      statusTextEN: 'Active',
      avatarSeed: 'TranThiB',
      avatarBg: 'bg-blue-500',
      joinedDate: '18/02/2025',
      completedJobs: 15,
      totalVolume: '32.5 ETH',
      reputation: 99,
      kycTier: 'Enterprise Verified'
    },
    {
      id: 'usr-3',
      name: 'Lê Minh C',
      email: 'leminhc@domain.com',
      role: 'Freelancer',
      wallet: '0x9c2...7e1a',
      fullWallet: '0x9c28AA4178bcEF01844De312A3098f1E7e1a34BC',
      status: 'active',
      statusTextVN: 'Hoạt động',
      statusTextEN: 'Active',
      avatarSeed: 'LeMinhC',
      avatarBg: 'bg-purple-500',
      joinedDate: '05/03/2025',
      completedJobs: 18,
      totalVolume: '9.2 ETH',
      reputation: 94,
      kycTier: 'Tier 2 Verified'
    },
    {
      id: 'usr-4',
      name: 'Phạm Thị D',
      email: 'phamthid@domain.com',
      role: 'Client',
      wallet: '0x3e5...9b7f',
      fullWallet: '0x3e52A877dDFe67A982bb11394Af08C999b7fA114',
      status: 'active',
      statusTextVN: 'Hoạt động',
      statusTextEN: 'Active',
      avatarSeed: 'PhamThiD',
      avatarBg: 'bg-rose-500',
      joinedDate: '22/03/2025',
      completedJobs: 8,
      totalVolume: '16.4 ETH',
      reputation: 96,
      kycTier: 'Tier 3 Verified'
    },
    {
      id: 'usr-5',
      name: 'Hoàng Văn E',
      email: 'hoange@domain.com',
      role: 'Admin',
      wallet: '0x6d8...4c2b',
      fullWallet: '0x6d8E4133A18c4B71eE44a2989c9103F84c2b99EE',
      status: 'active',
      statusTextVN: 'Hoạt động',
      statusTextEN: 'Active',
      avatarSeed: 'HoangVanE',
      avatarBg: 'bg-amber-500',
      joinedDate: '01/01/2025',
      completedJobs: 42,
      totalVolume: '150.0 ETH',
      reputation: 100,
      kycTier: 'SuperAdmin Master Key'
    },
    {
      id: 'usr-6',
      name: 'Đỗ Thu F',
      email: 'dothuf@domain.com',
      role: 'Moderator',
      wallet: '0x1f9...6a3e',
      fullWallet: '0x1f92e88B4c29Fa71661A0023Da0489916a3e00AA',
      status: 'banned',
      statusTextVN: 'Đã khóa',
      statusTextEN: 'Banned',
      avatarSeed: 'DoThuF',
      avatarBg: 'bg-slate-500',
      joinedDate: '10/04/2025',
      completedJobs: 3,
      totalVolume: '1.2 ETH',
      reputation: 62,
      kycTier: 'Suspended',
      banReason: 'Vi phạm chính sách bảo mật giao dịch và tranh chấp hợp đồng'
    }
  ]);

  // Modal states
  const [viewingUser, setViewingUser] = useState<ManagedUser | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editedRole, setEditedRole] = useState<'Freelancer' | 'Client' | 'Admin' | 'Moderator'>('Freelancer');
  const [editedStatus, setEditedStatus] = useState<'active' | 'banned'>('active');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filtered Users
  const filteredUsers = users.filter(u => {
    const matchesSearch = 
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.wallet.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesRole = selectedRoleFilter === 'all' || u.role === selectedRoleFilter;

    return matchesSearch && matchesRole;
  });

  const handleOpenEdit = (user: ManagedUser) => {
    setEditingUser(user);
    setEditedRole(user.role);
    setEditedStatus(user.status);
    setBanReasonInput(user.banReason || 'Vi phạm điều khoản dịch vụ');
  };

  const handleSaveUserChanges = () => {
    if (!editingUser) return;

    setUsers(prev => prev.map(u => {
      if (u.id === editingUser.id) {
        return {
          ...u,
          role: editedRole,
          status: editedStatus,
          statusTextVN: editedStatus === 'active' ? 'Hoạt động' : 'Đã khóa',
          statusTextEN: editedStatus === 'active' ? 'Active' : 'Banned',
          banReason: editedStatus === 'banned' ? banReasonInput : undefined
        };
      }
      return u;
    }));

    const msg = isVN 
      ? `Đã cập nhật thông tin thành viên ${editingUser.name} thành công!` 
      : `Successfully updated settings for ${editingUser.name}!`;

    setToastMessage(msg);
    setEditingUser(null);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedWallet(true);
    setTimeout(() => setCopiedWallet(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* ----------------- TOAST NOTIFICATION ----------------- */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 right-6 z-[160] bg-slate-900 text-white dark:bg-white dark:text-slate-900 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-bold"
          >
            <Check className="w-4 h-4 text-emerald-500" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ----------------- HEADER ----------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            User Management
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">
            {isVN 
              ? 'Quản lý người dùng, vai trò và quyền truy cập hệ thống' 
              : 'Manage system accounts, user roles, permission grants and security locks'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400 border border-purple-200 dark:border-purple-800 text-xs font-extrabold">
            Total Users: {users.length}
          </span>
        </div>
      </div>

      {/* ----------------- SEARCH & ROLE FILTER BAR (MATCHING IMAGE) ----------------- */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        
        {/* Search Input */}
        <div className="relative w-full sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isVN ? "Tìm kiếm theo username, email, ID..." : "Search by username, email, wallet..."}
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 shadow-xs"
          />
        </div>

        {/* Role Dropdown Filter */}
        <div className="w-full sm:w-56">
          <select
            value={selectedRoleFilter}
            onChange={(e) => setSelectedRoleFilter(e.target.value as typeof selectedRoleFilter)}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 shadow-xs cursor-pointer"
          >
            <option value="all">{isVN ? 'Tất cả vai trò' : 'All Roles'}</option>
            <option value="Freelancer">Freelancer</option>
            <option value="Client">Client</option>
            <option value="Admin">Admin</option>
            <option value="Moderator">Moderator</option>
          </select>
        </div>

      </div>

      {/* ----------------- USER LIST TABLE (EXACT REPLICA OF IMAGE) ----------------- */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-6 shadow-xs">
        <div className="mb-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
            {isVN ? 'Danh sách người dùng' : 'User Directory'}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">{isVN ? 'User' : 'User'}</th>
                <th className="py-3 px-4">{isVN ? 'Email' : 'Email'}</th>
                <th className="py-3 px-4">{isVN ? 'Roles' : 'Roles'}</th>
                <th className="py-3 px-4">{isVN ? 'Wallet' : 'Wallet'}</th>
                <th className="py-3 px-4">{isVN ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{isVN ? 'Thao tác' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-semibold">
              {filteredUsers.map((user) => (
                <tr 
                  key={user.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors group"
                >
                  {/* User Column (Avatar + Name) */}
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                        <img 
                          src={`https://api.dicebear.com/7.x/adventurer/svg?seed=${user.avatarSeed}`}
                          alt={user.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {user.name}
                      </span>
                    </div>
                  </td>

                  {/* Email */}
                  <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                    {user.email}
                  </td>

                  {/* Role Badge */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                      user.role === 'Freelancer' ? 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800' :
                      user.role === 'Client' ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800' :
                      user.role === 'Admin' ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800' :
                      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}>
                      {user.role}
                    </span>
                  </td>

                  {/* Wallet */}
                  <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                    {user.wallet}
                  </td>

                  {/* Status */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {user.status === 'active' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        {isVN ? user.statusTextVN : user.statusTextEN}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                        {isVN ? user.statusTextVN : user.statusTextEN}
                      </span>
                    )}
                  </td>

                  {/* Actions: Xem & Sửa (Buttons from image) */}
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setViewingUser(user)}
                        className="px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-lg transition-all shadow-2xs cursor-pointer"
                      >
                        {isVN ? 'Xem' : 'View'}
                      </button>
                      <button
                        onClick={() => handleOpenEdit(user)}
                        className="px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-lg transition-all shadow-2xs cursor-pointer"
                      >
                        {isVN ? 'Sửa' : 'Edit'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ----------------- PAGINATION (MATCHING IMAGE < 1 2 3 ... 10 >) ----------------- */}
        <div className="flex items-center justify-end gap-1.5 pt-6 border-t border-slate-100 dark:border-slate-800/80 text-xs font-bold text-slate-500">
          <button 
            onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          
          <button 
            onClick={() => setCurrentPage(1)}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              currentPage === 1 ? 'bg-blue-600 text-white font-extrabold' : 'border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            1
          </button>
          
          <button 
            onClick={() => setCurrentPage(2)}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              currentPage === 2 ? 'bg-blue-600 text-white font-extrabold' : 'border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            2
          </button>

          <button 
            onClick={() => setCurrentPage(3)}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              currentPage === 3 ? 'bg-blue-600 text-white font-extrabold' : 'border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            3
          </button>

          <span className="px-1 text-slate-400">...</span>

          <button 
            onClick={() => setCurrentPage(10)}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
              currentPage === 10 ? 'bg-blue-600 text-white font-extrabold' : 'border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            10
          </button>

          <button 
            onClick={() => setCurrentPage(Math.min(10, currentPage + 1))}
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ----------------- VIEW USER FULL PROFILE MODAL ----------------- */}
      <AnimatePresence>
        {viewingUser && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-lg w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                onClick={() => setViewingUser(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-4 mb-6">
                <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border-2 border-blue-500 shrink-0">
                  <img 
                    src={`https://api.dicebear.com/7.x/adventurer/svg?seed=${viewingUser.avatarSeed}`}
                    alt={viewingUser.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    {viewingUser.name}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">{viewingUser.email}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                      {viewingUser.role}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                      {viewingUser.kycTier}
                    </span>
                  </div>
                </div>
              </div>

              {/* Wallet Info */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 space-y-3 text-xs mb-4">
                <div>
                  <span className="text-slate-400 block mb-1">{isVN ? 'Địa chỉ ví Web3' : 'Connected Web3 Wallet'}:</span>
                  <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate mr-2">
                      {viewingUser.fullWallet}
                    </span>
                    <button
                      onClick={() => copyToClipboard(viewingUser.fullWallet)}
                      className="p-1 text-slate-400 hover:text-blue-600 transition-colors"
                      title="Copy Address"
                    >
                      {copiedWallet ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800 text-center">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase">{isVN ? 'Giao dịch' : 'Jobs'}</span>
                    <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">{viewingUser.completedJobs}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase">{isVN ? 'Tổng khối lượng' : 'Volume'}</span>
                    <p className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">{viewingUser.totalVolume}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase">{isVN ? 'Điểm uy tín' : 'Reputation'}</span>
                    <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{viewingUser.reputation}/100</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setViewingUser(null)}
                  className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {isVN ? 'Đóng' : 'Close'}
                </button>
                <button
                  onClick={() => {
                    const target = viewingUser;
                    setViewingUser(null);
                    handleOpenEdit(target);
                  }}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-blue-500/10 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isVN ? 'Chỉnh sửa quyền / Khóa' : 'Edit Role / Ban'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ----------------- EDIT ROLE / BAN / UNBAN MODAL ----------------- */}
      <AnimatePresence>
        {editingUser && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-lg w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative"
            >
              <button
                onClick={() => setEditingUser(null)}
                className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Edit3 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Phân quyền & Kiểm soát truy cập' : 'Edit Roles & Access Controls'}
                  </h3>
                  <p className="text-xs text-slate-400">{editingUser.name} ({editingUser.email})</p>
                </div>
              </div>

              <div className="space-y-4">
                {/* Role Selector */}
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {isVN ? 'Vai trò hệ thống (System Role)' : 'System Role'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Freelancer', 'Client', 'Admin', 'Moderator'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setEditedRole(r)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer ${
                          editedRole === r 
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status Toggle (Active vs Banned) */}
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {isVN ? 'Trạng thái tài khoản (Account Access)' : 'Account Access'}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditedStatus('active')}
                      className={`flex-1 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        editedStatus === 'active' 
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{isVN ? 'Hoạt động (Active)' : 'Active'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditedStatus('banned')}
                      className={`flex-1 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        editedStatus === 'banned' 
                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm' 
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isVN ? 'Khóa tài khoản (Ban)' : 'Ban User'}</span>
                    </button>
                  </div>
                </div>

                {/* Ban Reason input if banned */}
                {editedStatus === 'banned' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="space-y-1.5"
                  >
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-rose-500">
                      {isVN ? 'Lý do khóa tài khoản' : 'Ban Reason Notes'}
                    </label>
                    <input
                      type="text"
                      value={banReasonInput}
                      onChange={(e) => setBanReasonInput(e.target.value)}
                      className="w-full px-3 py-2 bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/60 rounded-xl text-xs font-bold text-rose-900 dark:text-rose-200 focus:outline-none"
                    />
                  </motion.div>
                )}

                <div className="pt-3 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    {isVN ? 'Hủy' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveUserChanges}
                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl shadow-md shadow-blue-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isVN ? 'Lưu thay đổi' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
