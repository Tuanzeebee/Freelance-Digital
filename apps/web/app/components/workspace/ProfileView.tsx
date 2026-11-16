"use client";

import React, { useEffect, useState, useMemo, useRef } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutGrid, 
  MapPin, 
  Globe, 
  CheckCircle2, 
  Sparkles,
  ShieldCheck, 
  Tags, 
  User, 
  X,
  UserCheck,
  Award,
  Github,
  Twitter,
  Save,
  Star,
  Wallet,
  ChevronRight,
  ArrowLeft,
  Send,
  Edit3,
  Briefcase,
  Clock,
  LocateFixed,
} from 'lucide-react';
import ProfileSecurityPanel from './ProfileSecurityPanel';
import ProfileKycPanel from './ProfileKycPanel';
import ProfileSkillsEditor from './ProfileSkillsEditor';
import HeadlineSelect from './HeadlineSelect';
import ProfileLevelCard, { type ProfileLevelTarget, useProfileLevelUp } from './ProfileLevelCard';
import ProfileOverviewPanel from './ProfileOverviewPanel';
import ProfilePortfolioPanel from './ProfilePortfolioPanel';
import LinkedWalletsPanel from './LinkedWalletsPanel';
import { ApiError, errorMessage } from '../../../lib/api';
import { browserTimezone, countryChoices, countryName, formatUtcOffset, localTime, timezoneChoices, timezoneCity, utcOffsetMinutes, VN_PROVINCES } from '../../../lib/geo';
import { contactErrors, FIELD_FOR_CODE, fieldMessage, normalizeHandle, SOCIAL_PREFIX, socialUrl, type ProfileField, type SocialKind } from '../../../lib/profileFields';
import SearchSelect from '../shared/SearchSelect';
import type { ProfileOverview } from '../../../lib/profile';
import type { WalletKind } from '../../../lib/walletBrand';
import WalletBrandIcon from '../shared/WalletBrandIcon';

export interface FreelancerProjectItem {
  id: number | string;
  title: string;
  tags: string[];
  category?: 'completed' | 'nfts' | 'all';
  client: {
    name: string;
    avatar: string;
    verified: boolean;
  };
  date: string;
  value: string;
  valueRaw?: number;
  nftId: string;
  bgGradient: string;
  type: string;
  status?: string;
}

export interface FreelancerProfileData {
  id: string;
  name: string;
  handle: string;
  role: string;
  email?: string;
  /** City or province (free text; one of VN_PROVINCES when the country is VN). */
  location?: string;
  /** ISO 3166-1 alpha-2. */
  country?: string;
  timezone?: string;
  bio: string;
  github?: string;
  twitter?: string;
  telegram?: string;
  portfolioUrl?: string;
  walletAddress?: string;
  avatarUrl?: string;
  color?: string;
  avatarInitials?: string;
  rating?: string;
  reviewsCount?: number;
  hourlyRate?: number;
  completedProjects?: number;
  earnedAvax?: string;
  nftsOwned?: number;
  reputationScore?: number;
  matchScore?: number;
  /** Identity verified (kyc_verified on the public profile). */
  verified?: boolean;
  skills?: string[];
  portfolioProjects?: FreelancerProjectItem[];
}

export interface ProfileViewProps {
  lang: 'VN' | 'EN';
  onBack?: () => void;
  theme: 'light' | 'dark';
  profileData?: Partial<FreelancerProfileData>;
  isClientViewing?: boolean;
  onInvite?: (freelancer: FreelancerProfileData) => void;
  onClose?: () => void;
  initialTab?: ProfileMainTab;
  onSaveProfile?: (profile: Partial<FreelancerProfileData>) => Promise<void>;
  linkedWallets?: string[];
  onUploadAvatar?: (file: File) => Promise<void>;
  ownOverview?: ProfileOverview;
  kycStatus?: string;
  walletBrands?: Record<string, WalletKind>;
}

export type ProfileMainTab = 'overview' | 'portfolio' | 'edit' | 'wallets' | 'skills' | 'security' | 'kyc';
type EditModalTab = 'basic' | 'wallets' | 'skills' | 'security' | 'kyc';

export default function ProfileView({ 
  lang, 
  onBack, 
  profileData, 
  isClientViewing = false, 
  onInvite,
  onClose,
  initialTab = 'overview',
  onSaveProfile,
  linkedWallets = [],
  onUploadAvatar,
  ownOverview,
  kycStatus,
  walletBrands = {},
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileMainTab>(initialTab);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editModalTab, setEditModalTab] = useState<EditModalTab>('basic');
  // The success toast's text; null hides it.
  const [saveSuccessToast, setSaveSuccessToast] = useState<string | null>(null);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteSentToast, setInviteSentToast] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const avatarInput = useRef<HTMLInputElement>(null);

  // The API/caller owns identity. Never substitute a sample person.
  const fromData = (data: Partial<FreelancerProfileData> | undefined): FreelancerProfileData => ({
    id: '', name: '', handle: '', role: '', bio: '', email: '', location: '', country: '',
    timezone: '', github: '', twitter: '', telegram: '', portfolioUrl: '', walletAddress: '',
    avatarUrl: '', avatarInitials: '?', ...data,
  });
  const [profile, setProfile] = useState<FreelancerProfileData>(() => fromData(profileData));

  const [editForm, setEditForm] = useState({ ...profile });

  // Fresh data from the caller (after a save, an avatar upload, a refetch) updates this view in
  // place, so the open tab and a pending toast survive. Unsaved edits are kept, except while
  // saving: then the new data is that save's result.
  const dataKey = JSON.stringify(profileData ?? {});
  const [syncedKey, setSyncedKey] = useState(dataKey);
  if (dataKey !== syncedKey) {
    setSyncedKey(dataKey);
    const next = fromData(profileData);
    if (saving || JSON.stringify(editForm) === JSON.stringify(profile)) setEditForm({ ...next });
    setProfile(next);
  }
  // Read after an awaited save: did the caller's fresh data already arrive?
  const latestDataKey = useRef(dataKey);
  useEffect(() => { latestDataKey.current = dataKey; }, [dataKey]);

  // Skill tags state synced across profile and skill tag setup
  const skills = profileData?.skills || [];
  const walletList = <LinkedWalletsPanel lang={lang} walletBrands={walletBrands} />;
  const skillList = <div className="p-4 flex flex-wrap gap-2">{skills.map(skill => <span key={skill} className="px-3 py-2 rounded-xl bg-bg-secondary">{skill}</span>)}</div>;

  const portfolioProjectsList = profileData?.portfolioProjects || [];
  const walletCount = ownOverview?.linked_wallets ?? linkedWallets.length;
  const portfolioCount = ownOverview?.assets_registered;

  // Hero facts: "Hà Nội, Việt Nam", "UTC+07:00 · 14:05", and the networks as links.
  const place = [profile.location, countryName(profile.country, lang)].filter(Boolean).join(', ');
  const zoneOffset = profile.timezone ? utcOffsetMinutes(profile.timezone) : undefined;
  const zone = profile.timezone && zoneOffset !== undefined
    ? `${formatUtcOffset(zoneOffset)} · ${localTime(profile.timezone, lang) ?? ''} ${lang === 'VN' ? 'giờ địa phương' : 'local time'}`.trim()
    : '';
  const socialBadges = [
    ...(['github', 'twitter', 'telegram'] as const).filter(kind => profile[kind]).map(kind => {
      const href = socialUrl(kind, profile[kind]);
      return { key: kind, Icon: { github: Github, twitter: Twitter, telegram: Send }[kind], text: href ? href.replace('https://', '') : profile[kind]!, href };
    }),
    ...(profile.portfolioUrl ? [{ key: 'portfolio', Icon: Globe, text: profile.portfolioUrl.replace(/^https?:\/\//, ''), href: /^https?:\/\//.test(profile.portfolioUrl) ? profile.portfolioUrl : undefined }] : []),
  ];

  // Errors under each field: from the submit check or the server's per-field code (ADR-023).
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<ProfileField, boolean>>>({});
  const liveErrors = contactErrors(editForm, profile, lang);
  const errorFor = (field: ProfileField) => fieldErrors[field] ?? (touched[field] ? liveErrors[field] : undefined);
  const setField = (patch: Partial<FreelancerProfileData>) => {
    setEditForm(form => ({ ...form, ...patch }));
    setFieldErrors(errors => { const next = { ...errors }; for (const k of Object.keys(patch)) delete next[k as ProfileField]; return next; });
    setSaveError('');
  };
  const touch = (field: ProfileField) => setTouched(t => ({ ...t, [field]: true }));
  const focusField = (scope: string, field: ProfileField) => document.getElementById(`${scope}-${field}`)?.focus();

  // Detect whether user has modified any fields in the edit form
  const hasProfileChanges = useMemo(() => {
    return JSON.stringify(editForm) !== JSON.stringify(profile);
  }, [editForm, profile]);

  const handleCancelEdit = () => {
    setEditForm({ ...profile });
    setFieldErrors({}); setTouched({}); setSaveError('');
  };

  const saveProfile = async (e: React.SyntheticEvent, closeModal: boolean) => {
    e.preventDefault();
    if (!onSaveProfile || saving) return;
    const scope = closeModal ? 'profile-modal' : 'profile-edit';
    // Check before sending, and point at the first wrong field.
    const invalid = Object.keys(liveErrors) as ProfileField[];
    if (invalid.length) {
      setFieldErrors(liveErrors);
      focusField(scope, invalid[0]);
      return;
    }
    setSaving(true); setSaveError('');
    try {
      const before = latestDataKey.current;
      await onSaveProfile(editForm);
      // The caller's saved data replaces the draft when it arrives; until then show the draft.
      if (latestDataKey.current === before) setProfile({ ...editForm });
      setFieldErrors({}); setTouched({});
      if (closeModal) setIsEditModalOpen(false);
      showToast();
    } catch (err) {
      const field = err instanceof ApiError ? FIELD_FOR_CODE[err.code] : undefined;
      if (field) {
        setFieldErrors({ [field]: fieldMessage(field, lang) });
        focusField(scope, field);
      } else {
        setSaveError(errorMessage(err, lang));
      }
    }
    finally { setSaving(false); }
  };
  const handleEditSubmit = (e: React.SyntheticEvent) => saveProfile(e, true);
  const handleDirectSave = (e: React.SyntheticEvent) => saveProfile(e, false);

  const showToast = (message: string = t.saveSuccess) => {
    setSaveSuccessToast(message);
    setTimeout(() => {
      setSaveSuccessToast(null);
    }, 3000);
  };
  // Profile level card: open the tab that holds the missing item and focus its field.
  const goToLevelItem = (item: ProfileLevelTarget) => {
    if (item === 'skills' || item === 'kyc') { setActiveTab(item); return; }
    setActiveTab('edit');
    const field = item === 'headline' ? 'profile-edit-role' : item === 'bio' ? 'profile-edit-bio' : '';
    if (field) setTimeout(() => document.getElementById(field)?.focus(), 0);
  };
  const levelUpToast = (level: 2 | 3, bonus: number | null) => {
    const extra = bonus ? (lang === 'VN' ? `, +${bonus} lượt đăng dự án/job` : `, +${bonus} project/job places`) : '';
    showToast(lang === 'VN' ? `Đã lên Level ${level}${extra}.` : `You reached Level ${level}${extra}.`);
  };
  // Own profile only: someone else's profile must not toast the viewer's own level-up.
  useProfileLevelUp((level, bonus) => { if (!isClientViewing) levelUpToast(level, bonus); });

  const handleSendInvite = () => {
    setInviteModalOpen(false);
    setInviteSentToast(true);
    if (onInvite) {
      onInvite({
        ...profile,
        skills,
        portfolioProjects: portfolioProjectsList
      });
    }
    setTimeout(() => {
      setInviteSentToast(false);
    }, 3500);
  };

  // Translations
  const t = {
    VN: {
      overviewTab: "Tổng quan hồ sơ",
      editProfileTab: "Chỉnh sửa thông tin",
      walletsTab: "Ví & Web3",
      skillsTab: "Skill Tags & Kỹ năng",
      securityTab: "Bảo mật & 2FA",
      kycTab: "Xác minh danh tính (KYC)",

      editProfile: "Chỉnh sửa hồ sơ",
      saveChanges: "Lưu thay đổi",
      cancel: "Hủy",
      rating: "Đánh giá",
      completedProjects: "Dự án hoàn thành",
      earned: "Đã kiếm được",
      nftsOwned: "NFT trong ví",
      featuredSkills: "Kỹ năng nổi bật & Skill Tags",
      configureSkills: "Quản lý Skill tags",
      addSkillQuick: "+ Thêm skill",
      portfolioOnChain: "Portfolio on-chain",
      reputationScore: "Điểm uy tín Escrow",
      recentActivities: "Hoạt động & Giao dịch gần đây",
      completedProjectItem: "Hoàn thành milestone dự án \"Landing Page Design\"",
      mintNftItem: "Mint NFT chứng nhận Freelancer on-chain",
      receivedReviewItem: "Nhận đánh giá 5 sao từ đối tác DAO",
      ago2Days: "2 ngày trước",
      ago5Days: "5 ngày trước",
      ago1Week: "1 tuần trước",
      viewDetails: "Xem chi tiết →",

      // Trust badges
      verifiedBadge: "Đã xác minh KYC Cấp 2",
      twoFactorBadge: "2FA Đang kích hoạt",
      escrowProtectedBadge: "Bảo chứng Escrow 100%",
      reputationLevel: "Top Rated Freelancer",
      walletsConnectedBadge: "4 Ví Web3 đã liên kết",

      // Edit form labels
      editName: "Họ và tên",
      editHandle: "Username / Handle",
      editHandleNote: "Tên và username giúp người khác tìm bạn trong Chat. Username chỉ được đổi một lần.",
      editRole: "Vị trí chuyên môn / Role",
      editEmail: "Email hiển thị công khai",
      editLocation: "Địa điểm / Thành phố",
      editTimezone: "Múi giờ làm việc",
      editCountry: "Quốc gia",
      placeSection: "Vị trí & múi giờ",
      pickCountry: "Chọn quốc gia",
      pickProvince: "Chọn tỉnh/thành phố",
      typeCity: "Nhập tỉnh/thành phố",
      pickTimezone: "Chọn múi giờ",
      useBrowserTz: "Dùng múi giờ của trình duyệt",
      clearValue: "Xoá lựa chọn",
      noResults: "Không có kết quả phù hợp.",
      editBio: "Tiểu sử & Giới thiệu",
      editGithub: "Tài khoản GitHub",
      editTwitter: "Tài khoản X (Twitter)",
      editTelegram: "Username Telegram",
      editPortfolio: "Website / Portfolio cá nhân",
      editWallet: "Địa chỉ ví nhận thanh toán (Avalanche)",
      avatarSectionTitle: "Ảnh đại diện & Avatar",
      avatarNote: "Ảnh đại diện công khai hiển thị trên các hợp đồng thông minh và danh mục freelancer.",
      changeAvatar: "Đổi ảnh ngẫu nhiên",
      saveSuccess: "Đã lưu thông tin hồ sơ thành công!",
      quickSetup: "Thiết lập nhanh",
      manageWallets: "Quản lý ví",
      securityCardTitle: "Bảo mật & Trạng thái tài khoản",
      securityCardDesc: "Các lớp bảo vệ tài sản và xác minh danh tính on-chain của bạn."
    },
    EN: {
      overviewTab: "Public Overview",
      editProfileTab: "Edit Profile",
      walletsTab: "Wallets & Multi-Chain",
      skillsTab: "Skill Tags & Expertise",
      securityTab: "Security & 2FA",
      kycTab: "Identity KYC",

      editProfile: "Edit Profile",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      rating: "Rating",
      completedProjects: "Completed Projects",
      earned: "Earned",
      nftsOwned: "NFTs in wallets",
      featuredSkills: "Featured Skills & Skill Tags",
      configureSkills: "Manage Skill Tags",
      addSkillQuick: "+ Add Skill",
      portfolioOnChain: "On-chain Portfolio",
      reputationScore: "Escrow Reputation Score",
      recentActivities: "Recent Escrow & Chain Activity",
      completedProjectItem: "Completed milestone for \"Landing Page Design\"",
      mintNftItem: "Minted Freelancer certificate NFT on-chain",
      receivedReviewItem: "Received 5-star review from DAO partner",
      ago2Days: "2 days ago",
      ago5Days: "5 days ago",
      ago1Week: "1 week ago",
      viewDetails: "View details →",

      // Trust badges
      verifiedBadge: "KYC Level 2 Verified",
      twoFactorBadge: "2FA Active",
      escrowProtectedBadge: "100% Escrow Secured",
      reputationLevel: "Top Rated Freelancer",
      walletsConnectedBadge: "4 Linked Web3 Wallets",

      // Edit form labels
      editName: "Full Name",
      editHandle: "Username / Handle",
      editHandleNote: "People can find you in Chat by name or username. Your username can be changed once.",
      editRole: "Professional Title / Role",
      editEmail: "Public Contact Email",
      editLocation: "Location / City",
      editTimezone: "Working Timezone",
      editCountry: "Country",
      placeSection: "Location & timezone",
      pickCountry: "Choose a country",
      pickProvince: "Choose a province or city",
      typeCity: "Enter your city",
      pickTimezone: "Choose a timezone",
      useBrowserTz: "Use this browser's timezone",
      clearValue: "Clear selection",
      noResults: "No matching results.",
      editBio: "Biography / Summary",
      editGithub: "GitHub Username",
      editTwitter: "X (Twitter) Handle",
      editTelegram: "Telegram Username",
      editPortfolio: "Personal Portfolio URL",
      editWallet: "Payout Wallet (Avalanche)",
      avatarSectionTitle: "Avatar & Profile Image",
      avatarNote: "Your public avatar displayed on smart contracts and freelance listings.",
      changeAvatar: "Upload avatar",
      saveSuccess: "Profile updated successfully!",
      quickSetup: "Quick Setup",
      manageWallets: "Manage Wallets",
      securityCardTitle: "Security & Verification Status",
      securityCardDesc: "Your on-chain identity credentials and multi-factor protection layers."
    }
  }[lang];

  // Form pieces shared by the edit tab ("profile-edit") and the quick-edit modal ("profile-modal").
  const countryOptions = useMemo(() => countryChoices(lang), [lang]);
  const provinceOptions = useMemo(() => VN_PROVINCES.map(p => ({ value: p, label: p })), []);
  const timezoneOptions = useMemo(() => timezoneChoices(editForm.timezone || undefined), [editForm.timezone]);
  const detectedTimezone = useMemo(() => browserTimezone(), []);
  const inputCls = (invalid: boolean) => `w-full px-4 py-2.5 rounded-xl border bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none ${invalid ? 'border-rose-500' : 'border-border-primary focus:border-brand-cobalt/50'}`;
  const labelCls = 'block text-xs font-bold text-text-muted mb-1.5';
  const errorText = (scope: string, field: ProfileField) => {
    const message = errorFor(field);
    return message ? <p id={`${scope}-${field}-error`} className="mt-1.5 text-[11px] font-bold text-rose-600">{message}</p> : null;
  };
  const a11y = (scope: string, field: ProfileField) => ({
    id: `${scope}-${field}`,
    'aria-invalid': errorFor(field) ? true : undefined,
    'aria-describedby': errorFor(field) ? `${scope}-${field}-error` : undefined,
  });
  const placeFields = (scope: string, withTimezone: boolean) => <>
    <div>
      <label htmlFor={`${scope}-country`} className={labelCls}>{t.editCountry}</label>
      <SearchSelect id={`${scope}-country`} value={editForm.country || ''} options={countryOptions} placeholder={t.pickCountry} clearLabel={t.clearValue} noResults={t.noResults}
        invalid={!!errorFor('country')} describedBy={errorFor('country') ? `${scope}-country-error` : undefined}
        // A Vietnamese province means nothing once another country is chosen.
        onChange={country => setField({ country, ...(country !== 'VN' && (VN_PROVINCES as readonly string[]).includes(editForm.location || '') ? { location: '' } : {}) })} />
      {errorText(scope, 'country')}
    </div>
    <div>
      <label htmlFor={`${scope}-location`} className={labelCls}>{t.editLocation}</label>
      {editForm.country === 'VN'
        ? <SearchSelect id={`${scope}-location`} value={editForm.location || ''} options={provinceOptions} placeholder={t.pickProvince} clearLabel={t.clearValue} noResults={t.noResults}
            invalid={!!errorFor('location')} onChange={location => setField({ location })} />
        : <input type="text" {...a11y(scope, 'location')} value={editForm.location || ''} maxLength={120} placeholder={t.typeCity}
            onChange={e => setField({ location: e.target.value })} onBlur={() => touch('location')} className={inputCls(!!errorFor('location'))} />}
      {errorText(scope, 'location')}
    </div>
    {withTimezone && <div>
      <label htmlFor={`${scope}-timezone`} className={labelCls}>{t.editTimezone}</label>
      <SearchSelect id={`${scope}-timezone`} value={editForm.timezone || ''} options={timezoneOptions} placeholder={t.pickTimezone} clearLabel={t.clearValue} noResults={t.noResults}
        invalid={!!errorFor('timezone')} describedBy={errorFor('timezone') ? `${scope}-timezone-error` : undefined} onChange={timezone => setField({ timezone })} />
      {detectedTimezone && detectedTimezone !== editForm.timezone && utcOffsetMinutes(detectedTimezone) !== undefined && (
        <button type="button" onClick={() => setField({ timezone: detectedTimezone })} className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand-cobalt hover:underline cursor-pointer">
          <LocateFixed className="w-3.5 h-3.5" />{t.useBrowserTz}: ({formatUtcOffset(utcOffsetMinutes(detectedTimezone)!)}) {timezoneCity(detectedTimezone)}
        </button>
      )}
      {errorText(scope, 'timezone')}
    </div>}
  </>;
  const socialField = (scope: string, kind: SocialKind, Icon: typeof Github, label: string) => <div>
    <label htmlFor={`${scope}-${kind}`} className={`${labelCls} flex items-center gap-1.5`}><Icon className="w-3.5 h-3.5" /> {label}</label>
    <div className={`flex items-center rounded-xl border bg-bg-secondary ${errorFor(kind) ? 'border-rose-500' : 'border-border-primary focus-within:border-brand-cobalt/50'}`}>
      <span aria-hidden className="pl-4 text-xs font-semibold text-text-muted select-none">{SOCIAL_PREFIX[kind]}</span>
      <input type="text" {...a11y(scope, kind)} value={editForm[kind] || ''} placeholder="username" autoComplete="off"
        // A pasted profile link or "@name" keeps only the username.
        onChange={e => setField({ [kind]: normalizeHandle(kind, e.target.value) })} onBlur={() => touch(kind)}
        className="flex-1 min-w-0 pr-4 py-2.5 bg-transparent text-xs font-bold text-text-primary focus:outline-none" />
    </div>
    {errorText(scope, kind)}
  </div>;
  const formError = saveError && <p role="alert" className="text-xs font-bold text-rose-600">{saveError}</p>;

  const uploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file=e.target.files?.[0];if(!file||!onUploadAvatar)return;
    setSaving(true);setSaveError('');try{await onUploadAvatar(file);}catch(err){setSaveError(errorMessage(err,lang));}finally{setSaving(false);e.target.value='';}
  };

  return (
    <div className="w-full min-h-[90dvh] bg-bg-primary text-text-primary flex flex-col font-sans transition-colors duration-300">

      {/* The edit tab and the modal show their own error next to Save. */}
      {saveError && activeTab !== 'edit' && !isEditModalOpen && <p role="alert" className="p-4 text-rose-600">{saveError}</p>}
      <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Upload avatar" onChange={uploadAvatar} />
      {/* Toast notification: Save Profile */}
      <AnimatePresence>
        {saveSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-extrabold"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saveSuccessToast}</span>
          </motion.div>
        )}

        {/* Toast notification: Invite Sent */}
        {inviteSentToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 right-6 z-50 bg-brand-cobalt text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-extrabold"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>{lang === 'VN' ? `Đã gửi lời mời hợp tác thành công tới ${profile.name}!` : `Collaboration invite sent to ${profile.name}!`}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-[1340px] w-full mx-auto px-4 sm:px-6 md:px-8 py-6 flex-1 flex flex-col gap-6">

        {/* ================= CLIENT VIEWING HEADER BAR (IF OPENED FROM CLIENT MATCHING) ================= */}
        {isClientViewing && (
          <div className="w-full bg-white dark:bg-[#121824] border border-border-primary rounded-3xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {(onClose || onBack) && (
                <button
                  onClick={onClose || onBack}
                  className="px-4 py-2 rounded-xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{lang === 'VN' ? 'Quay lại AI Matching' : 'Back to Matching'}</span>
                </button>
              )}

              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold">
                <Sparkles className="w-4 h-4 text-emerald-500 animate-pulse" />
                <span>{profile.matchScore}% {lang === 'VN' ? 'Phù hợp với yêu cầu dự án' : 'AI Match Score'}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                onClick={() => setIsFavorite(!isFavorite)}
                className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  isFavorite 
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-500' 
                    : 'bg-bg-secondary border-border-primary text-text-muted hover:text-text-primary'
                }`}
                title={lang === 'VN' ? 'Lưu ứng viên' : 'Bookmark candidate'}
              >
                <Star className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span className="hidden sm:inline">{isFavorite ? (lang === 'VN' ? 'Đã lưu' : 'Saved') : (lang === 'VN' ? 'Lưu ứng viên' : 'Save')}</span>
              </button>

            </div>
          </div>
        )}

        {/* ================= GITHUB / STEAM STYLE HERO PROFILE HEADER ================= */}
        <div className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.02)] relative overflow-hidden flex flex-col gap-6">
          {/* Subtle ambient gradient mesh */}
          <div className="absolute top-0 right-0 w-96 h-48 bg-gradient-to-bl from-brand-cobalt/10 via-purple-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />

          <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between gap-6 relative z-10">
            {/* User Identity Column */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left flex-1 min-w-0">
              {/* Avatar with live status ring */}
              <div className="relative group">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl border-4 border-bg-secondary overflow-hidden shadow-lg flex items-center justify-center bg-brand-cobalt/5 transition-transform duration-300 group-hover:scale-105">
                  {profile.avatarUrl ? (
                    <Image
                      src={profile.avatarUrl}
                      alt={profile.name}
                      width={112}
                      height={112}
                      unoptimized
                      className="w-full h-full object-cover scale-105"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-3xl font-extrabold text-brand-cobalt">{profile.avatarInitials}</span>
                  )}
                </div>
                {!isClientViewing && (profile.verified || walletCount > 0) && (
                  <div
                    className="absolute -bottom-1 -right-1 px-2 py-0.5 bg-emerald-500 border-2 border-bg-card rounded-full text-[9px] font-extrabold text-white shadow-sm flex items-center gap-1"
                    title={profile.verified ? (lang === 'VN' ? 'Đã xác minh danh tính' : 'Identity verified') : (lang === 'VN' ? 'Tài khoản đã liên kết ví' : 'Account linked to a wallet')}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    <span>{profile.verified ? 'KYC VERIFIED' : 'WEB3'}</span>
                  </div>
                )}
              </div>

              {/* Text Info */}
              <div className="flex flex-col gap-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight font-heading flex items-center gap-2">
                    <span>{profile.name}</span>
                    {profile.verified && (
                      <CheckCircle2 className="w-5.5 h-5.5 text-blue-500 fill-blue-500/10 shrink-0" />
                    )}
                  </h1>

                  {profile.reputationScore != null && (
                    <span className="px-3 py-1 rounded-full bg-brand-cobalt/10 text-brand-cobalt text-[11px] font-extrabold border border-brand-cobalt/20">
                      {profile.reputationScore}/100
                    </span>
                  )}

                  {profile.rating && (
                    <span className="px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-bold border border-amber-500/20 inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {profile.rating}{profile.reviewsCount ? ` (${profile.reviewsCount})` : ''}
                    </span>
                  )}

                  {isClientViewing && profile.hourlyRate && (
                    <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-500/20 font-mono">
                      {profile.hourlyRate} USDC/h
                    </span>
                  )}
                </div>

                {/* Handle, then one item per fact, each with its own icon so none reads as another's when the row wraps */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-xs text-text-muted font-semibold">
                  <span className="text-text-primary font-bold">{profile.handle}</span>
                  {profile.role && (
                    <span className="inline-flex items-center gap-1.5 text-brand-cobalt font-medium" title={t.editRole}>
                      <Briefcase className="w-3.5 h-3.5 shrink-0" />
                      {profile.role}
                    </span>
                  )}
                  {place && (
                    <span className="inline-flex items-center gap-1.5" title={t.editLocation}>
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-text-muted/70" />
                      {place}
                    </span>
                  )}
                  {zone && (
                    <span className="inline-flex items-center gap-1.5" title={profile.timezone}>
                      <Clock className="w-3.5 h-3.5 shrink-0 text-text-muted/70" />
                      {zone}
                    </span>
                  )}
                </div>

                {profile.bio && (
                  <p className="text-xs sm:text-sm text-text-muted leading-relaxed max-w-[68ch] font-medium mt-1">
                    {profile.bio}
                  </p>
                )}

                {/* Social & Web3 badges row */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                  {socialBadges.map(({ key, Icon, text, href }) => {
                    const cls = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-bg-secondary border border-border-primary text-[11px] font-bold text-text-muted hover:text-text-primary transition-colors';
                    return href
                      ? <a key={key} href={href} target="_blank" rel="noopener noreferrer" className={`${cls} hover:border-brand-cobalt/40`}><Icon className="w-3.5 h-3.5" /><span>{text}</span></a>
                      : <span key={key} className={cls}><Icon className="w-3.5 h-3.5" /><span>{text}</span></span>;
                  })}
                  {!isClientViewing && profile.walletAddress && (
                    <button
                      onClick={() => setActiveTab('wallets')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                      title={profile.walletAddress}
                    >
                      <WalletBrandIcon brand={walletBrands[profile.walletAddress.toLowerCase()]} className="w-3.5 h-3.5" />
                      <span>{profile.walletAddress.length > 16 ? `${profile.walletAddress.slice(0, 6)}…${profile.walletAddress.slice(-4)}` : profile.walletAddress}</span>
                      <ChevronRight className="w-3 h-3 text-emerald-500/70" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Action Buttons (Steam/GitHub Style) */}
            <div className="flex flex-wrap lg:flex-col items-stretch justify-center gap-2.5 shrink-0 self-center lg:self-start">
              {!isClientViewing && (
                <button
                  onClick={() => setIsEditModalOpen(true)}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white font-bold text-xs shadow-md shadow-brand-cobalt/20 cursor-pointer transition-all active:scale-95"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t.editProfile}</span>
                </button>
              )}

              {!isClientViewing && (
                <>
                  <button
                    onClick={() => setActiveTab('portfolio')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={lang === 'VN' ? "Xem các sản phẩm trong Portfolio" : "View Portfolio projects"}
                  >
                    <Award className="w-3.5 h-3.5 text-amber-500" />
                    <span>{portfolioCount === undefined ? t.portfolioOnChain : `${portfolioCount} ${lang === 'VN' ? 'tài sản đã chứng nhận' : 'certified assets'}`}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('wallets')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={t.walletsTab}
                  >
                    <Wallet className="w-3.5 h-3.5 text-brand-cobalt" />
                    <span>{walletCount} {lang === 'VN' ? 'Ví Web3 đã liên kết' : 'Linked Web3 Wallets'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('security')}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-bg-secondary hover:bg-border-primary/30 border border-border-primary text-text-primary font-bold text-xs shadow-sm cursor-pointer transition-all active:scale-95"
                    title={t.securityTab}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{ownOverview ? (ownOverview.totp_enabled ? (lang === 'VN' ? '2FA Đang kích hoạt' : '2FA Active') : (lang === 'VN' ? '2FA Chưa kích hoạt' : '2FA Not enabled')) : t.securityTab}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ================= GITHUB / STEAM STYLE TAB NAVIGATION ================= */}
        {!isClientViewing && (
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-bg-card border border-border-primary shadow-sm">
          {/* Tab 1: Overview */}
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>{t.overviewTab}</span>
          </button>

          {/* Tab 2: Portfolio On-Chain (Highlight for User!) */}
          <button
            onClick={() => setActiveTab('portfolio')}
            className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'portfolio'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>{t.portfolioOnChain}</span>
            {portfolioCount !== undefined && <span className={`min-w-5 rounded-md px-1 py-0.5 text-[9px] ${activeTab === 'portfolio' ? 'bg-white/20' : 'bg-bg-secondary border border-border-primary'}`}>{portfolioCount}</span>}
          </button>

          {/* Tab 3: Edit Profile (Only shown when not client viewing) */}
          {!isClientViewing && (
            <button
              onClick={() => setActiveTab('edit')}
              className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'edit'
                  ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
              }`}
            >
              <User className="w-4 h-4" />
              <span>{t.editProfileTab}</span>
            </button>
          )}

          {/* Tab 4: Wallets */}
          <button
            onClick={() => setActiveTab('wallets')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'wallets'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{t.walletsTab}</span>
          </button>

          {/* Tab 5: Skills */}
          <button
            onClick={() => setActiveTab('skills')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'skills'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <Tags className="w-4 h-4" />
            <span>{t.skillsTab}</span>
          </button>

          {/* Tab 6: Security */}
          <button
            onClick={() => setActiveTab('security')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'security'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.securityTab}</span>
          </button>

          {/* Tab 7: KYC */}
          <button
            onClick={() => setActiveTab('kyc')}
            className={`flex-1 min-w-[120px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'kyc'
                ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>{t.kycTab}</span>
          </button>
        </div>
        )}

        {/* ================= TAB 1: OVERVIEW (STEAM / GITHUB SHOWCASE) ================= */}
        {activeTab === 'overview' && <div className="space-y-6">
          {!isClientViewing && <ProfileLevelCard lang={lang} onGo={goToLevelItem} />}
          {!isClientViewing && <ProfileOverviewPanel account={profile.id} lang={lang} onOpen={setActiveTab} skills={skills} kycStatus={kycStatus} walletBrands={walletBrands} />}
          {isClientViewing && <section className="p-6 rounded-3xl border border-border-primary bg-bg-card"><h2 className="font-bold flex items-center gap-2"><Sparkles className="w-5 h-5 text-brand-cobalt" />{t.featuredSkills}</h2>{skillList}</section>}
        </div>}
        {activeTab === 'portfolio' && <ProfilePortfolioPanel account={profile.id} username={profile.handle.replace(/^@/,'')} lang={lang} isOwn={!isClientViewing} rating={profile.rating} reviewCount={profile.reviewsCount} />}

        {/* ================= TAB 2: EDIT PROFILE (GITHUB SETTINGS STYLE) ================= */}
        {activeTab === 'edit' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="w-full bg-bg-card border border-border-primary rounded-3xl p-6 sm:p-8 shadow-sm text-left"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-border-primary/60">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-text-primary font-heading">
                  {t.editProfileTab}
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  {lang === 'VN' 
                    ? 'Thông tin công khai này sẽ xuất hiện trên hồ sơ freelancer, danh mục Web3 và hợp đồng ký quỹ.' 
                    : 'This public profile information is visible across your freelancer portfolio and smart contracts.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={!hasProfileChanges || saving || !onSaveProfile}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    hasProfileChanges
                      ? 'bg-bg-secondary text-text-primary hover:bg-border-primary/30 border-border-primary cursor-pointer'
                      : 'bg-bg-secondary/40 text-text-muted/60 border-border-primary/40 cursor-not-allowed opacity-50'
                  }`}
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleDirectSave}
                  disabled={!hasProfileChanges || saving || !onSaveProfile}
                  className={`px-6 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    hasProfileChanges
                      ? 'bg-brand-cobalt text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/20 active:scale-95'
                      : 'bg-bg-secondary/70 text-text-muted border border-border-primary/60 cursor-not-allowed opacity-50'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  <span>{t.saveChanges}</span>
                </button>
              </div>
            </div>
            {formError && <div className="-mt-3 mb-5">{formError}</div>}

            <form onSubmit={handleDirectSave} className="space-y-6">
              {/* Avatar Changer Section */}
              <div className="p-4 rounded-2xl bg-bg-secondary/50 border border-border-primary flex flex-col sm:flex-row items-center gap-5">
                <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-border-primary bg-bg-secondary shrink-0 shadow-sm">
                  <img src={editForm.avatarUrl} alt="Avatar Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
                <div className="flex-1 text-center sm:text-left">
                  <h4 className="text-xs font-bold text-text-primary">{t.avatarSectionTitle}</h4>
                  <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">{t.avatarNote}</p>
                </div>
                <button
                  type="button"
                  onClick={() => avatarInput.current?.click()}
                  disabled={saving || !onUploadAvatar}
                  className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-xs font-bold text-text-primary border border-border-primary cursor-pointer transition-colors shrink-0"
                >
                  {t.changeAvatar}
                </button>
              </div>

              {/* General information */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="profile-edit-name" className={labelCls}>{t.editName}</label>
                  <input id="profile-edit-name" type="text" value={editForm.name} maxLength={100} required
                    onChange={e => setField({ name: e.target.value })} className={inputCls(false)} />
                </div>

                <div>
                  <label htmlFor="profile-edit-handle" className={labelCls}>{t.editHandle}</label>
                  <input id="profile-edit-handle" type="text" value={editForm.handle} maxLength={31} required
                    onChange={e => setField({ handle: e.target.value })} className={inputCls(false)} />
                  <p className="mt-1.5 text-[11px] text-text-muted leading-relaxed">{t.editHandleNote}</p>
                </div>

                <div>
                  <label htmlFor="profile-edit-role" className={`${labelCls} flex items-center gap-1.5`}><Briefcase className="w-3.5 h-3.5" /> {t.editRole}</label>
                  <HeadlineSelect id="profile-edit-role" lang={lang} value={editForm.role} onChange={role => setField({ role })} className={inputCls(false)} />
                </div>

                <div>
                  <label htmlFor="profile-edit-email" className={labelCls}>{t.editEmail}</label>
                  <input type="text" inputMode="email" autoComplete="email" {...a11y('profile-edit', 'email')} value={editForm.email || ''}
                    onChange={e => setField({ email: e.target.value })} onBlur={() => touch('email')} className={inputCls(!!errorFor('email'))} />
                  {errorText('profile-edit', 'email')}
                </div>
              </div>

              {/* Location & timezone */}
              <div className="pt-4 border-t border-border-primary/60">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-primary mb-4 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-brand-cobalt" />{t.placeSection}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {placeFields('profile-edit', true)}
                </div>
              </div>

              <div>
                <label htmlFor="profile-edit-bio" className={labelCls}>{t.editBio}</label>
                <textarea id="profile-edit-bio" value={editForm.bio}
                  onChange={e => setField({ bio: e.target.value })}
                  className={`${inputCls(false)} h-28 resize-none leading-relaxed`} />
              </div>

              {/* Social & Web3 Links */}
              <div className="pt-4 border-t border-border-primary/60">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-primary mb-4">
                  {lang === 'VN' ? 'Liên kết mạng xã hội & Ví Web3' : 'Social Profiles & Web3 Wallets'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {socialField('profile-edit', 'github', Github, t.editGithub)}
                  {socialField('profile-edit', 'twitter', Twitter, t.editTwitter)}
                  {socialField('profile-edit', 'telegram', Send, t.editTelegram)}

                  <div>
                    <label htmlFor="profile-edit-portfolioUrl" className={`${labelCls} flex items-center gap-1.5`}><Globe className="w-3.5 h-3.5" /> {t.editPortfolio}</label>
                    <input type="text" inputMode="url" {...a11y('profile-edit', 'portfolioUrl')} value={editForm.portfolioUrl || ''} placeholder="https://"
                      onChange={e => setField({ portfolioUrl: e.target.value.trim() })} onBlur={() => touch('portfolioUrl')} className={inputCls(!!errorFor('portfolioUrl'))} />
                    {errorText('profile-edit', 'portfolioUrl')}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="profile-edit-wallet" className={`${labelCls} flex items-center gap-1.5`}><Wallet className="w-3.5 h-3.5" /> {t.editWallet}</label>
                    <input id="profile-edit-wallet" type="text" value={editForm.walletAddress || ''} readOnly aria-readonly="true"
                      className={`${inputCls(false)} font-mono text-text-muted cursor-default`} />
                  </div>
                </div>
              </div>
            </form>
          </motion.div>
        )}

        {/* ================= TAB 3: WALLETS & MULTI-CHAIN (EMBEDDED VIEW) ================= */}
        {activeTab === 'wallets' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            {walletList}
          </motion.div>
        )}

        {/* ================= TAB 4: SKILL TAGS (EMBEDDED VIEW) ================= */}
        {activeTab === 'skills' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <ProfileSkillsEditor lang={lang} onSaved={showToast} />
          </motion.div>
        )}

        {/* ================= TAB 5: 2FA SECURITY (EMBEDDED VIEW) ================= */}
        {activeTab === 'security' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <ProfileSecurityPanel lang={lang} onToast={showToast} onOpenWallets={() => setActiveTab('wallets')} />
          </motion.div>
        )}

        {/* ================= TAB 6: KYC VERIFICATION (EMBEDDED VIEW) ================= */}
        {activeTab === 'kyc' && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <ProfileKycPanel lang={lang} />
          </motion.div>
        )}

      </div>

      {/* ================= EDIT PROFILE MODAL (QUICK POPUP ACCESS) ================= */}
      <AnimatePresence>
        {isEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto">
            {/* Overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#0A2540]/60 backdrop-blur-md"
              onClick={() => setIsEditModalOpen(false)}
            />

            {/* Modal Container */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 15 }}
              className={`bg-bg-card border border-border-primary rounded-[2rem] p-5 sm:p-7 w-full ${
                editModalTab === 'skills' || editModalTab === 'kyc' || editModalTab === 'security' || editModalTab === 'wallets' ? 'max-w-4xl' : 'max-w-xl'
              } relative z-10 shadow-2xl transition-all duration-300 my-auto text-left max-h-[90vh] overflow-y-auto`}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-border-primary/60">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                    {editModalTab === 'basic' && <User className="w-5 h-5" />}
                    {editModalTab === 'wallets' && <Wallet className="w-5 h-5" />}
                    {editModalTab === 'skills' && <Tags className="w-5 h-5" />}
                    {editModalTab === 'security' && <ShieldCheck className="w-5 h-5" />}
                    {editModalTab === 'kyc' && <UserCheck className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-text-primary font-heading">
                      {t.editProfile}
                    </h3>
                    <p className="text-xs text-text-muted">
                      {lang === 'VN' 
                        ? 'Cập nhật thông tin cá nhân, liên kết ví Web3, kỹ năng, bảo mật 2FA và KYC' 
                        : 'Manage personal details, linked wallets, skill tags, 2FA security, and identity KYC'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setIsEditModalOpen(false)}
                  className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary/30 flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tab Navigation Buttons inside Modal */}
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-bg-secondary border border-border-primary/50 mb-6">
                <button
                  type="button"
                  onClick={() => setEditModalTab('basic')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'basic'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? 'Cơ bản' : 'Basic'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('wallets')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'wallets'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? 'Ví Web3' : 'Wallets'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('skills')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'skills'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <Tags className="w-3.5 h-3.5" />
                  <span>Skill Tags</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('security')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'security'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>2FA</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditModalTab('kyc')}
                  className={`flex-1 min-w-[85px] py-2 px-2.5 rounded-xl text-xs font-extrabold tracking-tight flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    editModalTab === 'kyc'
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-card/60'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>KYC</span>
                </button>
              </div>

              {/* MODAL TAB 1: BASIC INFORMATION */}
              {editModalTab === 'basic' && (
                <form onSubmit={handleEditSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editName}</label>
                      <input 
                        type="text" 
                        value={editForm.name} maxLength={100}
                        onChange={e => setEditForm({...editForm, name: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editHandle}</label>
                      <input 
                        type="text" 
                        value={editForm.handle} maxLength={31}
                        onChange={e => setEditForm({...editForm, handle: e.target.value})}
                        className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                        required
                      />
                      <p className="mt-1.5 text-[11px] text-text-muted leading-relaxed">{t.editHandleNote}</p>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="profile-modal-role" className={`${labelCls} flex items-center gap-1.5`}><Briefcase className="w-3.5 h-3.5" /> {t.editRole}</label>
                    <HeadlineSelect id="profile-modal-role" lang={lang} value={editForm.role} onChange={role => setField({ role })} className={inputCls(false)} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {placeFields('profile-modal', false)}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1.5">{t.editBio}</label>
                    <textarea 
                      value={editForm.bio}
                      onChange={e => setEditForm({...editForm, bio: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 h-24 resize-none leading-relaxed"
                    />
                  </div>

                  {formError}
                  <div className="flex gap-3 justify-end pt-4 border-t border-border-primary/50">
                    <button
                      type="button"
                      onClick={() => setIsEditModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button 
                      type="submit" 
                      disabled={saving || !onSaveProfile}
                      className="px-6 py-2.5 rounded-xl bg-brand-cobalt text-xs font-bold text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/10"
                    >
                      {t.saveChanges}
                    </button>
                  </div>
                </form>
              )}

              {/* MODAL TAB 2: MULTI-WALLET */}
              {editModalTab === 'wallets' && (
                <div className="space-y-4">
                  {walletList}
                </div>
              )}

              {/* MODAL TAB 3: SKILL TAGS */}
              {editModalTab === 'skills' && (
                <div className="space-y-4">
                  <ProfileSkillsEditor lang={lang} onSaved={showToast} />
                </div>
              )}

              {/* MODAL TAB 4: 2FA SECURITY */}
              {editModalTab === 'security' && (
                <div className="space-y-4">
                  <ProfileSecurityPanel lang={lang} onToast={showToast} onOpenWallets={() => setEditModalTab('wallets')} />
                </div>
              )}

              {/* MODAL TAB 5: KYC VERIFICATION */}
              {editModalTab === 'kyc' && (
                <div className="space-y-4">
                  <ProfileKycPanel lang={lang} />
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= CLIENT INVITATION MODAL ================= */}
      <AnimatePresence>
        {inviteModalOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-bg-card border border-border-primary rounded-[2.5rem] p-6 sm:p-8 max-w-lg w-full shadow-2xl relative"
            >
              <button
                onClick={() => setInviteModalOpen(false)}
                className="absolute top-6 right-6 p-2 rounded-full bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5 mb-6">
                <div className="w-12 h-12 rounded-2xl overflow-hidden border border-border-primary shrink-0">
                  <img src={profile.avatarUrl} alt={profile.name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary">
                    {lang === 'VN' ? `Mời hợp tác: ${profile.name}` : `Invite ${profile.name}`}
                  </h3>
                  <p className="text-xs font-semibold text-text-muted">{profile.role}</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                    {lang === 'VN' ? "Dự án đề xuất" : "Select Job / Project"}
                  </label>
                  <input
                    type="text"
                    defaultValue={lang === 'VN' ? "Thiết kế Website & DApp Landing Page" : "Web & DApp Landing Page Design"}
                    className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                      {lang === 'VN' ? "Ngân sách Escrow" : "Escrow Budget"}
                    </label>
                    <input
                      type="text"
                      defaultValue="1,200 USDC"
                      className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                      {lang === 'VN' ? "Hạn bàn giao" : "Deadline"}
                    </label>
                    <input
                      type="text"
                      defaultValue={lang === 'VN' ? "14 ngày" : "14 days"}
                      className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-text-muted mb-1.5">
                    {lang === 'VN' ? "Lời nhắn cho Freelancer" : "Custom Message"}
                  </label>
                  <textarea
                    rows={3}
                    defaultValue={
                      lang === 'VN'
                        ? `Chào ${profile.name}, chúng tôi rất ấn tượng với portfolio và các dự án on-chain của bạn. Chúng tôi muốn mời bạn tham gia thiết kế cho dự án mới của chúng tôi qua hợp đồng thông minh Escrow.`
                        : `Hi ${profile.name}, we reviewed your on-chain portfolio and would like to invite you to collaborate on our upcoming project protected by smart escrow.`
                    }
                    className="w-full px-4 py-3 rounded-xl border border-border-primary bg-bg-secondary text-xs font-medium text-text-primary focus:outline-none focus:border-brand-cobalt/50 resize-none leading-relaxed"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-brand-cobalt/5 border border-brand-cobalt/15 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-brand-cobalt shrink-0" />
                  <p className="text-[11px] text-text-muted font-medium leading-tight">
                    {lang === 'VN'
                      ? "Khoản thanh toán được ký quỹ an toàn bằng Smart Contract trên Avalanche Fuji. Tiền chỉ giải ngân khi bạn phê duyệt sản phẩm."
                      : "Payments are held securely in Avalanche Smart Contracts and released upon milestone approval."}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 justify-end mt-6 pt-4 border-t border-border-primary/50">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                >
                  {lang === 'VN' ? "Hủy" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleSendInvite}
                  className="px-6 py-2.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-xs font-extrabold text-white cursor-pointer shadow-lg shadow-brand-cobalt/20 transition-all active:scale-95 flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? "Gửi lời mời ngay" : "Send Invitation"}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
