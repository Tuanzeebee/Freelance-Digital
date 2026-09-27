"use client";

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  X, 
  Sparkles, 
  CheckCircle, 
  Lightbulb, 
  ChevronDown, 
  DollarSign, 
  Briefcase, 
  ArrowLeft, 
  ArrowRight, 
  Sliders, 
  ShieldCheck, 
  FileText, 
  Paperclip, 
  CheckCircle2, 
  Brain, 
  UploadCloud, 
  Check, 
  Zap,
  Search,
  Tag,
  PackageCheck,
  FileSpreadsheet,
  FileImage,
  FileCode2,
  Trash2
} from 'lucide-react';

interface ClientPostJobViewProps {
  lang: 'VN' | 'EN';
  onContinueToMatching: (projectData?: ProjectData) => void;
  theme: 'light' | 'dark';
}

export interface ProjectData {
  title: string;
  category: string;
  budget: string;
  duration: string;
  skills: string[];
  description?: string;
  deliverables?: string[];
  level?: string;
}

interface SkillOption {
  name: string;
  category: 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'AI' | 'Marketing';
  popular?: boolean;
}

interface DeliverableOption {
  name: string;
  category: 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'Docs';
  popular?: boolean;
}

interface UploadedAttachment {
  id: string;
  name: string;
  size: string;
  type?: string;
}

const SKILL_CATALOG: SkillOption[] = [
  // Design & UI/UX
  { name: 'UI/UX Design', category: 'Design', popular: true },
  { name: 'Figma', category: 'Design', popular: true },
  { name: 'Landing Page', category: 'Design', popular: true },
  { name: 'Design System', category: 'Design', popular: true },
  { name: 'Prototyping', category: 'Design' },
  { name: 'Mobile App Design', category: 'Design' },
  { name: 'Wireframing', category: 'Design' },
  { name: 'Adobe Illustrator', category: 'Design' },
  { name: 'Adobe Photoshop', category: 'Design' },
  { name: '3D UI / Spline', category: 'Design' },
  
  // Frontend
  { name: 'React', category: 'Frontend', popular: true },
  { name: 'Next.js', category: 'Frontend', popular: true },
  { name: 'Tailwind CSS', category: 'Frontend', popular: true },
  { name: 'TypeScript', category: 'Frontend', popular: true },
  { name: 'JavaScript', category: 'Frontend' },
  { name: 'Vue.js', category: 'Frontend' },
  { name: 'HTML5/CSS3', category: 'Frontend' },
  { name: 'Three.js / WebGL', category: 'Frontend' },
  { name: 'Framer Motion', category: 'Frontend' },

  // Web3 & Blockchain
  { name: 'Web3', category: 'Web3', popular: true },
  { name: 'Smart Contract', category: 'Web3', popular: true },
  { name: 'Solidity', category: 'Web3', popular: true },
  { name: 'Arbitrum', category: 'Web3' },
  { name: 'Ethereum', category: 'Web3' },
  { name: 'Rust (Solana)', category: 'Web3' },
  { name: 'Ethers.js / Wagmi', category: 'Web3' },
  { name: 'DeFi Protocol', category: 'Web3' },
  { name: 'NFT Minting', category: 'Web3' },

  // Backend
  { name: 'Node.js', category: 'Backend', popular: true },
  { name: 'Python', category: 'Backend', popular: true },
  { name: 'Express.js', category: 'Backend' },
  { name: 'PostgreSQL', category: 'Backend' },
  { name: 'MongoDB', category: 'Backend' },
  { name: 'GraphQL', category: 'Backend' },
  { name: 'REST API', category: 'Backend' },
  { name: 'Docker', category: 'Backend' },

  // AI & Data
  { name: 'AI / Machine Learning', category: 'AI', popular: true },
  { name: 'Prompt Engineering', category: 'AI', popular: true },
  { name: 'OpenAI API', category: 'AI' },
  { name: 'Gemini API', category: 'AI' },
  { name: 'LangChain', category: 'AI' },
  { name: 'PyTorch / TensorFlow', category: 'AI' },

  // Marketing & Content
  { name: 'Content Writing', category: 'Marketing', popular: true },
  { name: 'Copywriting', category: 'Marketing', popular: true },
  { name: 'SEO Optimization', category: 'Marketing' },
  { name: 'Growth Marketing', category: 'Marketing' },
  { name: 'Community Management', category: 'Marketing' }
];

const DELIVERABLE_CATALOG: DeliverableOption[] = [
  // Design
  { name: 'Figma Prototype hoàn chỉnh (Desktop & Mobile)', category: 'Design', popular: true },
  { name: 'Design System & Bộ UI Components tiêu chuẩn', category: 'Design', popular: true },
  { name: 'Bộ Asset xuất SVG/PNG độ phân giải cao', category: 'Design', popular: true },
  { name: 'Wireframes & User Flow Diagrams', category: 'Design' },
  { name: 'Brand Guidelines Kit & Typography Spec', category: 'Design' },
  
  // Frontend
  { name: 'Mã nguồn sạch Clean Code trên GitHub Repo', category: 'Frontend', popular: true },
  { name: 'Tối ưu Responsive hoàn chỉnh (Mobile, Tablet, Desktop)', category: 'Frontend', popular: true },
  { name: 'Tối ưu SEO & Performance Lighthouse 95+', category: 'Frontend' },
  { name: 'Tích hợp Web3 Wallet (MetaMask, Rainbow, Phantom)', category: 'Frontend' },
  
  // Backend & Smart Contract
  { name: 'Smart Contract Verified trên Etherscan/Arbiscan', category: 'Web3', popular: true },
  { name: 'Bản báo cáo Unit Tests & Security Audit', category: 'Web3' },
  { name: 'REST API / GraphQL Endpoint kèm Swagger Docs', category: 'Backend' },
  { name: 'Cơ sở dữ liệu Database Schema & Migration scripts', category: 'Backend' },

  // Docs
  { name: 'Tài liệu hướng dẫn bàn giao (Handoff Documentation)', category: 'Docs', popular: true },
  { name: 'Video hướng dẫn vận hành & cài đặt', category: 'Docs' }
];

export default function ClientPostJobView({ lang, onContinueToMatching }: ClientPostJobViewProps) {
  const isVN = lang === 'VN';

  // Wizard active step: 1 to 5
  const [activeStep, setActiveStep] = useState<number>(1);

  // Step 1: Thông tin cơ bản (Basic Info)
  const [jobTitle, setJobTitle] = useState(isVN ? 'Thiết kế landing page cho ứng dụng AI' : 'Design landing page for AI application');
  const [category, setCategory] = useState('Design');
  const [projectType, setProjectType] = useState<'once' | 'long'>('once');
  const [level, setLevel] = useState('Intermediate');
  const [skills, setSkills] = useState(['UI/UX Design', 'Figma', 'Landing Page', 'Web3']);
  const [newSkill, setNewSkill] = useState('');
  
  // Skills Combobox specific state
  const [isSkillsOpen, setIsSkillsOpen] = useState(false);
  const [selectedSkillCategory, setSelectedSkillCategory] = useState<'All' | 'Design' | 'Frontend' | 'Web3' | 'Backend' | 'AI' | 'Marketing'>('All');
  const skillsComboboxRef = useRef<HTMLDivElement>(null);

  // Step 2: Yêu cầu chi tiết (Detailed Requirements)
  const [description, setDescription] = useState(
    isVN 
      ? 'Cần thiết kế landing page hiện đại, tối ưu UX/UI cho sản phẩm AI SaaS quản lý quy trình. Phong cách tối giản, chuẩn Responsive, bàn giao đầy đủ file Figma và Design System.'
      : 'Seeking a modern landing page design optimized for UX/UI for an AI SaaS workflow tool. Minimalist style, fully responsive, delivering Figma prototype and design system.'
  );
  
  // Deliverables Combobox specific state
  const [deliverables, setDeliverables] = useState<string[]>([
    isVN ? 'Figma Prototype hoàn chỉnh (Desktop & Mobile)' : 'Complete Figma Prototype (Desktop & Mobile)',
    isVN ? 'Design System & Bộ UI Components tiêu chuẩn' : 'Design System & Standard UI Components',
    isVN ? 'Bộ Asset xuất SVG/PNG độ phân giải cao' : 'High-res SVG/PNG Asset Export Pack',
    isVN ? 'Tài liệu hướng dẫn bàn giao (Handoff Documentation)' : 'Handoff documentation & guidelines'
  ]);
  const [newDeliverable, setNewDeliverable] = useState('');
  const [isDeliverablesOpen, setIsDeliverablesOpen] = useState(false);
  const [selectedDeliverableCategory, setSelectedDeliverableCategory] = useState<'All' | 'Design' | 'Frontend' | 'Backend' | 'Web3' | 'Docs'>('All');
  const deliverablesComboboxRef = useRef<HTMLDivElement>(null);

  const [targetAudience, setTargetAudience] = useState(isVN ? 'Người dùng Web3, nhà phát triển AI và doanh nghiệp B2B SaaS' : 'Web3 users, AI developers, and B2B SaaS teams');
  
  // File Upload Attachments state
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([
    { id: '1', name: 'Brand_Guidelines_v2.pdf', size: '2.4 MB', type: 'pdf' },
    { id: '2', name: 'Wireframe_Draft.fig', size: '8.1 MB', type: 'fig' }
  ]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isOptimizing, setIsOptimizing] = useState(false);

  // Step 3: Ngân sách & Thời gian (Budget & Timeline)
  const [pricingType, setPricingType] = useState<'range' | 'fixed'>('range');
  const [budgetMin, setBudgetMin] = useState('450');
  const [budgetMax, setBudgetMax] = useState('650');
  const [fixedBudget, setFixedBudget] = useState('500');
  const [currency, setCurrency] = useState<'USDC' | 'USDT' | 'ETH'>('USDC');
  const [durationDays, setDurationDays] = useState('7');
  const [deadlineDate, setDeadlineDate] = useState('2025-06-15');
  const [escrowMilestones, setEscrowMilestones] = useState<'1' | '2' | '3'>('2');

  // Step 4: AI Suggest giá (AI Price Suggester)
  const [aiPriceTier, setAiPriceTier] = useState<'economy' | 'recommended' | 'premium'>('recommended');
  const [sliderPrice, setSliderPrice] = useState(550);
  const [appliedAISuggestion, setAppliedAISuggestion] = useState(false);

  // Step 5: Xem trước & Đăng
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Notification Toast
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Close comboboxes when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (skillsComboboxRef.current && !skillsComboboxRef.current.contains(event.target as Node)) {
        setIsSkillsOpen(false);
      }
      if (deliverablesComboboxRef.current && !deliverablesComboboxRef.current.contains(event.target as Node)) {
        setIsDeliverablesOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  const t = {
    VN: {
      title: "Đăng Job mới",
      subtitle: "Quy trình đăng dự án 5 bước thông minh kết hợp AI thẩm định giá thị trường.",
      step1: "1. Cơ bản",
      step2: "2. Yêu cầu",
      step3: "3. Ngân sách",
      step4: "4. AI Giá",
      step5: "5. Xem lại",
      
      btnBack: "Quay lại",
      btnContinue: "Tiếp tục",
      btnSaveDraft: "Lưu nháp",
      btnPublish: "🚀 Xác nhận & Đăng Job ngay",
      draftSuccess: "Đã lưu bản nháp công việc thành công!",
      appliedAISuccess: "Đã áp dụng mức giá AI gợi ý vào ngân sách dự án!",
      
      step1Title: "Thông tin cơ bản của Job",
      step1Desc: "Xác định rõ vai trò, lĩnh vực và các kỹ năng cốt lõi cần tuyển dụng.",
      jobTitleLabel: "Tiêu đề công việc",
      jobTitlePlaceholder: "VD: Thiết kế landing page cho ứng dụng AI",
      categoryLabel: "Danh mục dự án",
      projectTypeLabel: "Hình thức hợp tác",
      typeOnce: "Dự án một lần (Milestone-based)",
      typeLong: "Dài hạn (Retainer / Ongoing)",
      levelLabel: "Cấp độ kinh nghiệm",
      skillsLabel: "Kỹ năng chuyên môn chính (Skills)",
      skillsComboboxPlaceholder: "Tìm hoặc nhập kỹ năng mới...",
      selectedSkillsCount: "Đã chọn",
      skillsCatalogAll: "Tất cả",
      
      step2Title: "Yêu cầu chi tiết & Bàn giao",
      step2Desc: "Mô tả cụ thể mục tiêu, phạm vi và các tiêu chuẩn đầu ra của dự án.",
      descLabel: "Mô tả chi tiết công việc",
      descPlaceholder: "Nêu chi tiết bối cảnh dự án, các luồng chức năng, đối tượng mục tiêu...",
      aiOptimizeBtn: "Tối ưu bằng AI",
      aiOptimizing: "AI đang viết lại...",
      deliverablesLabel: "Danh sách sản phẩm bàn giao (Deliverables)",
      deliverablesComboboxPlaceholder: "Tìm hoặc nhập sản phẩm bàn giao...",
      deliverablesCount: "Đã thêm",
      targetAudienceLabel: "Đối tượng người dùng mục tiêu",
      attachmentsLabel: "Tài liệu / File đính kèm tham khảo",
      dropzoneText: "Kéo thả tài liệu đặc tả, brief hoặc file thiết kế vào đây (PDF, FIG, ZIP, PNG, DOCX)",
      dropzoneSub: "hoặc nhấp để chọn tệp từ máy tính (Tối đa 50MB)",
      uploadSuccess: "Đã tải lên tệp đính kèm thành công!",
      
      step3Title: "Thiết lập Ngân sách & Thời hạn",
      step3Desc: "Cấu hình ngân sách minh bạch với Smart Contract Escrow bảo chứng an toàn 100%.",
      pricingTypeLabel: "Hình thức báo giá",
      rangePricing: "Khoảng giá (Min - Max)",
      fixedPricing: "Giá cố định (Fixed)",
      currencyLabel: "Đơn vị thanh toán",
      durationLabel: "Thời gian hoàn thành",
      days: "ngày",
      deadlineLabel: "Hạn chót bàn giao",
      milestonesLabel: "Phân kỳ thanh toán Escrow",
      escrowGuarantee: "Bảo chứng Escrow thông minh",
      escrowDesc: "Ngân sách được khóa trong Smart Contract và chỉ giải ngân khi bạn nghiệm thu đạt yêu cầu.",
      
      step4Title: "AI Suggest giá cho Job (Client)",
      step4Desc: "Mô hình AI phân tích độ phức tạp công việc và đối soát dữ liệu thị trường Web3 thời gian thực.",
      aiMarketAnalysis: "Phân tích giá thị trường từ AI",
      aiComplexity: "Độ phức tạp",
      aiConfidence: "Độ tin cậy",
      tierEconomy: "Phổ thông",
      tierRecommended: "Khuyên dùng (Optimal)",
      tierPremium: "Chuyên gia cao cấp",
      btnApplyAI: "Áp dụng khoảng giá AI khuyên dùng",
      aiFactorsTitle: "Yếu tố cấu thành chi phí",
      
      step5Title: "Xem trước & Xác nhận Đăng Job",
      step5Desc: "Kiểm tra lại toàn bộ thông tin dự án trước khi phát hành lên sàn đấu thầu.",
      termsLabel: "Tôi cam kết thông tin chính xác và đồng ý với điều khoản Smart Escrow của Prova.",
      readyToMatch: "AI Matching Engine sẽ tìm kiếm freelancer phù hợp ngay sau khi đăng."
    },
    EN: {
      title: "Post a New Job",
      subtitle: "Smart 5-step project publishing workflow with AI price intelligence and talent matching.",
      step1: "1. Basic Info",
      step2: "2. Requirements",
      step3: "3. Budget",
      step4: "4. AI Pricing",
      step5: "5. Review",
      
      btnBack: "Back",
      btnContinue: "Continue",
      btnSaveDraft: "Save Draft",
      btnPublish: "🚀 Confirm & Publish Job",
      draftSuccess: "Job draft saved successfully!",
      appliedAISuccess: "Applied AI recommended price into your job budget!",
      
      step1Title: "Basic Job Information",
      step1Desc: "Specify the job role, category, and core competencies required.",
      jobTitleLabel: "Job Title",
      jobTitlePlaceholder: "e.g. Design landing page for AI application",
      categoryLabel: "Category",
      projectTypeLabel: "Engagement Model",
      typeOnce: "One-time Project (Milestone-based)",
      typeLong: "Ongoing / Retainer Collaboration",
      levelLabel: "Experience Level",
      skillsLabel: "Key Required Skills",
      skillsComboboxPlaceholder: "Search or type new skill...",
      selectedSkillsCount: "Selected",
      skillsCatalogAll: "All",
      
      step2Title: "Detailed Requirements & Deliverables",
      step2Desc: "Describe project scope, specifications, and exact expected deliverables.",
      descLabel: "Detailed Description",
      descPlaceholder: "Detail the project background, user flows, objectives...",
      aiOptimizeBtn: "Optimize with AI",
      aiOptimizing: "AI refining...",
      deliverablesLabel: "Expected Deliverables",
      deliverablesComboboxPlaceholder: "Search or add expected deliverable...",
      deliverablesCount: "Items",
      targetAudienceLabel: "Target Audience",
      attachmentsLabel: "Reference Files & Briefs",
      dropzoneText: "Drag & drop project specs, briefs, or design files here (PDF, FIG, ZIP, PNG, DOCX)",
      dropzoneSub: "or click to browse from computer (Max 50MB)",
      uploadSuccess: "File attachment uploaded successfully!",
      
      step3Title: "Budget & Timeline Setup",
      step3Desc: "Transparent pricing secured with 100% smart contract escrow protection.",
      pricingTypeLabel: "Pricing Model",
      rangePricing: "Price Range (Min - Max)",
      fixedPricing: "Fixed Price",
      currencyLabel: "Settlement Currency",
      durationLabel: "Expected Duration",
      days: "days",
      deadlineLabel: "Final Deadline",
      milestonesLabel: "Escrow Milestone Breakdown",
      escrowGuarantee: "Smart Escrow Security",
      escrowDesc: "Funds are locked safely in smart escrow and released only after your milestone approvals.",
      
      step4Title: "AI Job Pricing Suggester (Client)",
      step4Desc: "AI evaluates project complexity and matches real-time Web3 freelance market benchmarks.",
      aiMarketAnalysis: "AI Market Price Benchmark",
      aiComplexity: "Complexity",
      aiConfidence: "Confidence Score",
      tierEconomy: "Economy",
      tierRecommended: "Recommended (Top Talent)",
      tierPremium: "Premium Specialist",
      btnApplyAI: "Apply AI Recommended Price",
      aiFactorsTitle: "Key Cost Drivers",
      
      step5Title: "Preview & Confirm Publication",
      step5Desc: "Review all project specifications before broadcasting to the decentralized talent pool.",
      termsLabel: "I confirm the job details are accurate and agree to Prova Smart Escrow terms.",
      readyToMatch: "AI Matching Engine is primed to identify top matching candidates immediately."
    }
  }[lang];

  // Helper actions for Skills
  const toggleSkill = (skillName: string) => {
    if (skills.includes(skillName)) {
      setSkills(skills.filter(s => s !== skillName));
    } else {
      setSkills([...skills, skillName]);
    }
  };

  const handleAddCustomSkill = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newSkill.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills([...skills, trimmed]);
      setNewSkill('');
    }
  };

  const removeSkill = (tag: string) => {
    setSkills(skills.filter(s => s !== tag));
  };

  // Helper actions for Deliverables
  const toggleDeliverable = (item: string) => {
    if (deliverables.includes(item)) {
      setDeliverables(deliverables.filter(d => d !== item));
    } else {
      setDeliverables([...deliverables, item]);
    }
  };

  const handleAddCustomDeliverable = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newDeliverable.trim();
    if (trimmed && !deliverables.includes(trimmed)) {
      setDeliverables([...deliverables, trimmed]);
      setNewDeliverable('');
    }
  };

  const removeDeliverable = (index: number) => {
    setDeliverables(deliverables.filter((_, i) => i !== index));
  };

  // File Upload Handlers (Supports both Drag & Drop and Manual selection)
  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newItems: UploadedAttachment[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
      const ext = file.name.split('.').pop()?.toLowerCase() || 'doc';
      newItems.push({
        id: `${Date.now()}-${i}`,
        name: file.name,
        size: `${sizeMB} MB`,
        type: ext
      });
    }
    setAttachments(prev => [...prev, ...newItems]);
    triggerToast(t.uploadSuccess);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    handleFiles(e.dataTransfer.files);
  };

  // Filter skills for combobox
  const filteredSkillCatalog = SKILL_CATALOG.filter((item) => {
    const matchesCategory = selectedSkillCategory === 'All' || item.category === selectedSkillCategory;
    const matchesSearch = item.name.toLowerCase().includes(newSkill.toLowerCase().trim());
    return matchesCategory && matchesSearch;
  });

  const isExactSkillMatch = SKILL_CATALOG.some(
    item => item.name.toLowerCase() === newSkill.toLowerCase().trim()
  );

  // Filter deliverables for combobox
  const filteredDeliverableCatalog = DELIVERABLE_CATALOG.filter((item) => {
    const matchesCategory = selectedDeliverableCategory === 'All' || item.category === selectedDeliverableCategory;
    const matchesSearch = item.name.toLowerCase().includes(newDeliverable.toLowerCase().trim());
    return matchesCategory && matchesSearch;
  });

  const isExactDeliverableMatch = DELIVERABLE_CATALOG.some(
    item => item.name.toLowerCase() === newDeliverable.toLowerCase().trim()
  );

  const handleAIOptimize = () => {
    setIsOptimizing(true);
    setTimeout(() => {
      setIsOptimizing(false);
      const enhancedText = isVN
        ? "Cần tìm chuyên gia UI/UX thiết kế Landing Page chuyển đổi cao cho nền tảng AI SaaS & Web3. Yêu cầu phong cách hiện đại (Modern Dark Theme), cấu trúc Design System chặt chẽ với Auto Layout trong Figma, tối ưu hóa trải nghiệm trên Desktop và Mobile. Bàn giao đầy đủ file nguồn Figma, Prototype tương tác và bộ tài liệu Handoff cho đội ngũ Dev."
        : "Seeking a senior UI/UX specialist to craft a high-conversion Landing Page for an AI SaaS & Web3 platform. Modern sleek visual language (Dark mode aesthetic), standardized Figma Design System with auto-layout components, responsive for desktop and mobile. Deliverables include interactive prototypes, SVG assets, and developer handoff specs.";
      setDescription(enhancedText);
      triggerToast(isVN ? "AI đã tối ưu mô tả công việc sắc nét hơn!" : "AI has refined your job description!");
    }, 1000);
  };

  const handleApplyAISuggestion = () => {
    setPricingType('range');
    setBudgetMin('450');
    setBudgetMax('650');
    setSliderPrice(550);
    setAppliedAISuggestion(true);
    triggerToast(t.appliedAISuccess);
  };

  const handlePublishJob = () => {
    if (!agreedTerms) {
      alert(isVN ? "Vui lòng xác nhận điều khoản trước khi đăng job." : "Please agree to the terms before publishing.");
      return;
    }
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      const finalBudget = pricingType === 'range' 
        ? `${budgetMin} - ${budgetMax} ${currency}` 
        : `${fixedBudget} ${currency}`;

      onContinueToMatching({
        title: jobTitle,
        category: category,
        budget: finalBudget,
        duration: `${durationDays} ${t.days}`,
        skills: skills,
        description: description,
        deliverables: deliverables,
        level: level
      });
    }, 600);
  };

  // Validation before going to next step
  const handleNextStep = () => {
    if (activeStep === 1) {
      if (!jobTitle.trim()) {
        alert(isVN ? "Vui lòng nhập tiêu đề công việc." : "Please enter a job title.");
        return;
      }
      if (skills.length === 0) {
        alert(isVN ? "Vui lòng thêm ít nhất 1 kỹ năng yêu cầu." : "Please add at least 1 required skill.");
        return;
      }
    }
    if (activeStep === 2) {
      if (!description.trim()) {
        alert(isVN ? "Vui lòng nhập mô tả công việc." : "Please enter a job description.");
        return;
      }
      if (deliverables.length === 0) {
        alert(isVN ? "Vui lòng thêm ít nhất 1 sản phẩm bàn giao." : "Please add at least 1 deliverable.");
        return;
      }
    }
    if (activeStep < 5) {
      setActiveStep(activeStep + 1);
    }
  };

  const handlePrevStep = () => {
    if (activeStep > 1) {
      setActiveStep(activeStep - 1);
    }
  };

  return (
    <div id="client-post-job-view" className="space-y-4 max-w-5xl mx-auto pb-6">
      {/* Toast Notification */}
      <AnimatePresence>
        {showToast && (
          <motion.div 
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-5 right-5 z-[110] bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2.5 border border-emerald-500/30 text-sm font-bold"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* COMPACT HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-2xs">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl md:text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
                {t.title}
              </h1>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold uppercase tracking-wider bg-blue-600/10 text-blue-600 dark:text-blue-400">
                Step {activeStep}/5
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium line-clamp-1">
              {t.subtitle}
            </p>
          </div>
        </div>

        {/* Recruiter Balance Pill */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto px-3.5 py-1.5 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-xl shadow-2xs">
          <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-xs font-bold">
            <DollarSign className="w-3 h-3" />
          </div>
          <span className="text-xs font-bold text-slate-400 uppercase">Ví khả dụng:</span>
          <span className="text-sm font-extrabold text-slate-900 dark:text-white">3,250 USDC</span>
        </div>
      </div>

      {/* COMPACT 5-STEP INDICATOR PROGRESS BAR */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-2.5 md:p-3 shadow-2xs">
        <div className="grid grid-cols-5 gap-2 md:gap-2.5">
          {[
            { step: 1, label: t.step1, sub: isVN ? "Cơ bản" : "Basic" },
            { step: 2, label: t.step2, sub: isVN ? "Yêu cầu" : "Scope" },
            { step: 3, label: t.step3, sub: isVN ? "Ngân sách" : "Budget" },
            { step: 4, label: t.step4, sub: isVN ? "AI Giá" : "AI Pricing" },
            { step: 5, label: t.step5, sub: isVN ? "Xem lại" : "Publish" }
          ].map((item) => {
            const isActive = activeStep === item.step;
            const isCompleted = activeStep > item.step;
            return (
              <button 
                key={item.step} 
                onClick={() => {
                  if (item.step <= activeStep) {
                    setActiveStep(item.step);
                  }
                }}
                className={`flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                  isActive 
                    ? 'bg-blue-600 text-white shadow-xs font-extrabold' 
                    : isCompleted
                      ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100/60 font-bold'
                      : 'bg-slate-50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 opacity-60 cursor-not-allowed font-medium'
                }`}
              >
                <div 
                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                    isActive 
                      ? 'bg-white/20 text-white' 
                      : isCompleted
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : item.step}
                </div>
                <span className="text-xs md:text-sm truncate hidden sm:inline font-bold">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DYNAMIC STEP CONTENT */}
      <AnimatePresence mode="wait">
        
        {/* ==================== STEP 1: THÔNG TIN CƠ BẢN (ĐĂNG JOB MỚI) ==================== */}
        {activeStep === 1 && (
          <motion.div
            key="step-1-basic-info"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step1Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step1Desc}</span>
              </div>

              <div className="space-y-4">
                {/* Job Title */}
                <div className="space-y-1.5 text-left">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.jobTitleLabel} <span className="text-rose-500">*</span>
                  </label>
                  <input 
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder={t.jobTitlePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824] text-sm font-bold text-slate-900 dark:text-white transition-all outline-none"
                  />
                </div>

                {/* Category & Level */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-left">
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.categoryLabel}
                    </label>
                    <div className="relative">
                      <select 
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824]"
                      >
                        <option value="Design">{isVN ? 'Thiết kế & UI/UX' : 'UI/UX & Design'}</option>
                        <option value="Programming">{isVN ? 'Lập trình Frontend / Fullstack' : 'Frontend / Fullstack Dev'}</option>
                        <option value="Blockchain">{isVN ? 'Smart Contract & Web3 DApp' : 'Smart Contract & Web3'}</option>
                        <option value="Writing">{isVN ? 'Viết lách & Content Marketing' : 'Content & Copywriting'}</option>
                        <option value="Marketing">{isVN ? 'Growth Marketing & SEO' : 'Growth & Community'}</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.levelLabel}
                    </label>
                    <div className="relative">
                      <select 
                        value={level}
                        onChange={(e) => setLevel(e.target.value)}
                        className="w-full appearance-none px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none transition-all focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824]"
                      >
                        <option value="Beginner">{isVN ? 'Nhập môn (Junior: 1 - 2 năm)' : 'Junior (1-2 yrs)'}</option>
                        <option value="Intermediate">{isVN ? 'Trung cấp (Mid-level: 2 - 4 năm)' : 'Mid-Level (2-4 yrs)'}</option>
                        <option value="Expert">{isVN ? 'Chuyên gia cao cấp (Senior / Lead)' : 'Senior / Expert'}</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Project Type */}
                <div className="space-y-1.5 text-left">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.projectTypeLabel}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div 
                      onClick={() => setProjectType('once')}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                        projectType === 'once' 
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="projectType" 
                        checked={projectType === 'once'}
                        onChange={() => setProjectType('once')}
                        className="text-blue-600 focus:ring-blue-500 w-4 h-4" 
                      />
                      <div>
                        <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.typeOnce}</p>
                        <p className="text-xs text-slate-400">Theo mốc nghiệm thu</p>
                      </div>
                    </div>

                    <div 
                      onClick={() => setProjectType('long')}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                        projectType === 'long' 
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="projectType" 
                        checked={projectType === 'long'}
                        onChange={() => setProjectType('long')}
                        className="text-blue-600 focus:ring-blue-500 w-4 h-4" 
                      />
                      <div>
                        <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.typeLong}</p>
                        <p className="text-xs text-slate-400">Retainer theo tháng/tuần</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ================= SKILLS COMBOBOX SECTION ================= */}
                <div className="space-y-1.5 text-left relative" ref={skillsComboboxRef}>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t.skillsLabel} <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-xs font-bold text-slate-400">
                      {t.selectedSkillsCount}: <strong className="text-blue-600 dark:text-blue-400 font-extrabold">{skills.length}</strong>
                    </span>
                  </div>

                  {/* Combobox Main Input Box with Selected Chips */}
                  <div 
                    onClick={() => setIsSkillsOpen(true)}
                    className={`p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border transition-all cursor-text flex flex-wrap items-center gap-2 min-h-[46px] ${
                      isSkillsOpen 
                        ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-[#121824]' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    {/* Selected skill chips */}
                    {skills.map((skill) => (
                      <span 
                        key={skill} 
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 dark:bg-blue-900/25 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-lg border border-blue-200/60 dark:border-blue-800/60 transition-all hover:bg-blue-100/60"
                      >
                        <Tag className="w-3 h-3 opacity-70" />
                        <span>{skill}</span>
                        <button 
                          type="button" 
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSkill(skill);
                          }}
                          className="text-blue-400 hover:text-blue-700 dark:hover:text-blue-200 cursor-pointer p-0.5 rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}

                    {/* Integrated Search / Type Input */}
                    <div className="flex-1 min-w-[150px] flex items-center gap-2 px-1">
                      <Search className="w-4 h-4 text-slate-400 shrink-0" />
                      <input 
                        type="text"
                        value={newSkill}
                        onChange={(e) => {
                          setNewSkill(e.target.value);
                          if (!isSkillsOpen) setIsSkillsOpen(true);
                        }}
                        onFocus={() => setIsSkillsOpen(true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomSkill();
                          } else if (e.key === 'Escape') {
                            setIsSkillsOpen(false);
                          }
                        }}
                        placeholder={skills.length === 0 ? t.skillsComboboxPlaceholder : (isVN ? "Gõ thêm kỹ năng..." : "Add more skills...")}
                        className="w-full text-sm font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder-slate-400"
                      />
                    </div>

                    {/* Dropdown indicator button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSkillsOpen(!isSkillsOpen);
                      }}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md transition-transform"
                    >
                      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isSkillsOpen ? 'rotate-180 text-blue-600' : ''}`} />
                    </button>
                  </div>

                  {/* Combobox Dropdown Menu */}
                  <AnimatePresence>
                    {isSkillsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 right-0 top-[102%] z-50 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3.5 space-y-3"
                      >
                        {/* Category filter pills inside dropdown */}
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                          {[
                            { id: 'All', label: t.skillsCatalogAll },
                            { id: 'Design', label: 'UI/UX' },
                            { id: 'Frontend', label: 'Frontend' },
                            { id: 'Web3', label: 'Web3' },
                            { id: 'Backend', label: 'Backend' },
                            { id: 'AI', label: 'AI/ML' },
                            { id: 'Marketing', label: 'Content' }
                          ].map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setSelectedSkillCategory(cat.id as typeof selectedSkillCategory)}
                              className={`px-3 py-1 rounded-lg text-xs font-extrabold shrink-0 transition-all cursor-pointer ${
                                selectedSkillCategory === cat.id
                                  ? 'bg-blue-600 text-white shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>

                        {/* Custom Skill creation row if user typed non-existing */}
                        {newSkill.trim() && !isExactSkillMatch && (
                          <div 
                            onClick={() => handleAddCustomSkill()}
                            className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 flex items-center justify-between text-xs md:text-sm font-bold text-blue-600 dark:text-blue-400 cursor-pointer hover:bg-blue-100/70 transition-all"
                          >
                            <div className="flex items-center gap-2">
                              <Plus className="w-4 h-4" />
                              <span>{isVN ? `Thêm kỹ năng mới: "${newSkill.trim()}"` : `Add custom skill: "${newSkill.trim()}"`}</span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-600 text-white">
                              Enter ↵
                            </span>
                          </div>
                        )}

                        {/* Filtered skill choices grid */}
                        <div className="max-h-52 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1">
                          {filteredSkillCatalog.map((item) => {
                            const isSelected = skills.includes(item.name);
                            return (
                              <button
                                key={item.name}
                                type="button"
                                onClick={() => toggleSkill(item.name)}
                                className={`flex items-center justify-between p-2.5 rounded-xl text-left text-xs font-bold transition-all cursor-pointer border ${
                                  isSelected 
                                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 dark:border-blue-800 text-blue-600 dark:text-blue-400 font-extrabold' 
                                    : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-blue-300 hover:bg-white dark:hover:bg-[#1a2333]'
                                }`}
                              >
                                <div className="truncate pr-1">
                                  <p className="truncate text-xs font-bold">{item.name}</p>
                                  <span className="text-[10px] text-slate-400 font-normal">{item.category}</span>
                                </div>
                                <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                  isSelected 
                                    ? 'bg-blue-600 text-white' 
                                    : 'border border-slate-300 dark:border-slate-700'
                                }`}>
                                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                              </button>
                            );
                          })}

                          {filteredSkillCatalog.length === 0 && !newSkill.trim() && (
                            <div className="col-span-full py-4 text-center text-xs text-slate-400">
                              {isVN ? "Không tìm thấy kỹ năng phù hợp." : "No matching skills found."}
                            </div>
                          )}
                        </div>

                        {/* Dropdown footer quick hint */}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                          <span>{isVN ? "Bấm để chọn / bỏ chọn kỹ năng" : "Click to select / unselect skills"}</span>
                          <button
                            type="button"
                            onClick={() => setIsSkillsOpen(false)}
                            className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            {isVN ? "Xong (Đóng)" : "Done"}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Quick Preset suggestion pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[10px] text-slate-400 font-bold">{isVN ? "Gợi ý phổ biến:" : "Popular:"}</span>
                    {['Tailwind CSS', 'Next.js', 'React', 'Smart Contract', 'Solidity', 'Design System', 'AI / Machine Learning'].map((suggest) => {
                      const isSelected = skills.includes(suggest);
                      return (
                        <button
                          key={suggest}
                          type="button"
                          onClick={() => toggleSkill(suggest)}
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isSelected ? '✓ ' : '+ '}{suggest}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Step 1 Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={() => triggerToast(t.draftSuccess)}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handleNextStep}
                  className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                >
                  <span>{t.btnContinue}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right Column: AI Assistance */}
            <div className="space-y-3.5">
              <div className="bg-gradient-to-br from-blue-50/50 to-indigo-50/20 dark:from-blue-950/20 dark:to-transparent border border-blue-100 dark:border-blue-900/30 rounded-2xl p-5 space-y-3.5 text-left shadow-2xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold font-heading text-slate-900 dark:text-white">
                      Trợ lý AI Prova
                    </h3>
                    <p className="text-[10px] text-slate-400 font-bold uppercase">Smart Posting Helper</p>
                  </div>
                </div>

                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isVN 
                    ? "Sau khi hoàn thành mô tả và sản phẩm bàn giao, AI sẽ tự động phân tích thị trường ở Bước 4 để gợi ý khoảng giá tốt nhất cho bạn."
                    : "After completing your requirements and deliverables, AI will benchmark market rates in Step 4 to recommend optimal pricing."}
                </p>

                <div className="space-y-2.5 pt-2 border-t border-blue-100/60 dark:border-blue-900/30">
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Chuẩn hóa từ khóa kỹ năng & Deliverables</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Đối chiếu 10,000+ dự án Web3 thực tế</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Tích hợp Smart Escrow bảo chứng 100%</span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 2: YÊU CẦU CHI TIẾT (DETAILED REQUIREMENTS) ==================== */}
        {activeStep === 2 && (
          <motion.div
            key="step-2-requirements"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs text-left">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step2Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step2Desc}</span>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {t.descLabel} <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAIOptimize}
                    disabled={isOptimizing}
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${isOptimizing ? 'animate-spin' : ''}`} />
                    <span>{isOptimizing ? t.aiOptimizing : t.aiOptimizeBtn}</span>
                  </button>
                </div>
                <textarea 
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.descPlaceholder}
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824] text-xs md:text-sm font-medium text-slate-900 dark:text-white transition-all outline-none resize-none leading-relaxed"
                />
              </div>

              {/* ================= DELIVERABLES COMBOBOX SECTION ================= */}
              <div className="space-y-1.5 relative" ref={deliverablesComboboxRef}>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.deliverablesLabel} <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-xs font-bold text-slate-400">
                    {t.deliverablesCount}: <strong className="text-indigo-600 dark:text-indigo-400 font-extrabold">{deliverables.length}</strong>
                  </span>
                </div>

                {/* Combobox Main Input Box with Selected Deliverable Chips */}
                <div 
                  onClick={() => setIsDeliverablesOpen(true)}
                  className={`p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border transition-all cursor-text flex flex-wrap items-center gap-2 min-h-[46px] ${
                    isDeliverablesOpen 
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-white dark:bg-[#121824]' 
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  {/* Selected Deliverable chips */}
                  {deliverables.map((item, idx) => (
                    <span 
                      key={idx} 
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 dark:bg-indigo-900/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold rounded-lg border border-indigo-200/60 dark:border-indigo-800/60 transition-all hover:bg-indigo-100/60"
                    >
                      <PackageCheck className="w-3.5 h-3.5 opacity-80 text-indigo-600 dark:text-indigo-400" />
                      <span className="max-w-[280px] truncate">{item}</span>
                      <button 
                        type="button" 
                        onClick={(e) => {
                          e.stopPropagation();
                          removeDeliverable(idx);
                        }}
                        className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-200 cursor-pointer p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}

                  {/* Integrated Search / Type Input */}
                  <div className="flex-1 min-w-[160px] flex items-center gap-2 px-1">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input 
                      type="text"
                      value={newDeliverable}
                      onChange={(e) => {
                        setNewDeliverable(e.target.value);
                        if (!isDeliverablesOpen) setIsDeliverablesOpen(true);
                      }}
                      onFocus={() => setIsDeliverablesOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomDeliverable();
                        } else if (e.key === 'Escape') {
                          setIsDeliverablesOpen(false);
                        }
                      }}
                      placeholder={deliverables.length === 0 ? t.deliverablesComboboxPlaceholder : (isVN ? "Gõ thêm sản phẩm bàn giao..." : "Add more deliverables...")}
                      className="w-full text-sm font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder-slate-400"
                    />
                  </div>

                  {/* Dropdown indicator button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDeliverablesOpen(!isDeliverablesOpen);
                    }}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md transition-transform"
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isDeliverablesOpen ? 'rotate-180 text-indigo-600' : ''}`} />
                  </button>
                </div>

                {/* Combobox Dropdown Menu */}
                <AnimatePresence>
                  {isDeliverablesOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 right-0 top-[102%] z-50 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3.5 space-y-3"
                    >
                      {/* Category filter pills inside dropdown */}
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                        {[
                          { id: 'All', label: 'Tất cả' },
                          { id: 'Design', label: 'Design & UI' },
                          { id: 'Frontend', label: 'Frontend & Code' },
                          { id: 'Web3', label: 'Smart Contract' },
                          { id: 'Backend', label: 'Backend API' },
                          { id: 'Docs', label: 'Tài liệu' }
                        ].map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setSelectedDeliverableCategory(cat.id as typeof selectedDeliverableCategory)}
                            className={`px-3 py-1 rounded-lg text-xs font-extrabold shrink-0 transition-all cursor-pointer ${
                              selectedDeliverableCategory === cat.id
                                ? 'bg-indigo-600 text-white shadow-2xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      {/* Custom Deliverable creation row if user typed non-existing */}
                      {newDeliverable.trim() && !isExactDeliverableMatch && (
                        <div 
                          onClick={() => handleAddCustomDeliverable()}
                          className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50 flex items-center justify-between text-xs md:text-sm font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer hover:bg-indigo-100/70 transition-all"
                        >
                          <div className="flex items-center gap-2">
                            <Plus className="w-4 h-4" />
                            <span>{isVN ? `Thêm sản phẩm bàn giao mới: "${newDeliverable.trim()}"` : `Add custom deliverable: "${newDeliverable.trim()}"`}</span>
                          </div>
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                            Enter ↵
                          </span>
                        </div>
                      )}

                      {/* Filtered Deliverables choices list */}
                      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                        {filteredDeliverableCatalog.map((item) => {
                          const isSelected = deliverables.includes(item.name);
                          return (
                            <button
                              key={item.name}
                              type="button"
                              onClick={() => toggleDeliverable(item.name)}
                              className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs md:text-sm font-bold transition-all cursor-pointer border ${
                                isSelected 
                                  ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-extrabold' 
                                  : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:bg-white dark:hover:bg-[#1a2333]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 truncate pr-2">
                                <PackageCheck className={`w-4 h-4 shrink-0 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                                <span className="truncate">{item.name}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800 text-slate-500 font-medium">
                                  {item.category}
                                </span>
                                <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                  isSelected 
                                    ? 'bg-indigo-600 text-white' 
                                    : 'border border-slate-300 dark:border-slate-700'
                                }`}>
                                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                              </div>
                            </button>
                          );
                        })}

                        {filteredDeliverableCatalog.length === 0 && !newDeliverable.trim() && (
                          <div className="py-4 text-center text-xs text-slate-400">
                            {isVN ? "Không tìm thấy sản phẩm bàn giao phù hợp." : "No matching deliverables found."}
                          </div>
                        )}
                      </div>

                      {/* Dropdown footer quick hint */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                        <span>{isVN ? "Bấm để chọn / bỏ chọn mục bàn giao" : "Click to select / unselect deliverables"}</span>
                        <button
                          type="button"
                          onClick={() => setIsDeliverablesOpen(false)}
                          className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          {isVN ? "Xong (Đóng)" : "Done"}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Target Audience */}
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                  {t.targetAudienceLabel}
                </label>
                <input 
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs md:text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                />
              </div>

              {/* ================= FILE UPLOAD ZONE (DRAG & DROP + CLICK) ================= */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.attachmentsLabel}
                  </label>
                  <span className="text-xs font-bold text-slate-400">
                    {attachments.length} {isVN ? "tệp đã tải lên" : "files attached"}
                  </span>
                </div>

                {/* Hidden File Input */}
                <input 
                  type="file"
                  ref={fileInputRef}
                  multiple
                  onChange={(e) => handleFiles(e.target.files)}
                  className="hidden"
                  accept=".pdf,.fig,.zip,.rar,.png,.jpg,.jpeg,.doc,.docx,.sketch,.ai,.psd"
                />

                {/* Drag & Drop Box */}
                <div 
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center space-y-1.5 ${
                    isDraggingFile
                      ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 scale-[1.01]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30 hover:border-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs md:text-sm font-bold text-slate-800 dark:text-slate-200">
                      {t.dropzoneText}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t.dropzoneSub}
                    </p>
                  </div>
                </div>

                {/* Uploaded Files list */}
                {attachments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {attachments.map((file) => {
                      let FileIcon = FileText;
                      if (file.name.endsWith('.fig')) FileIcon = FileCode2;
                      else if (file.name.endsWith('.pdf')) FileIcon = FileText;
                      else if (file.name.endsWith('.zip') || file.name.endsWith('.rar')) FileIcon = FileSpreadsheet;
                      else if (file.name.match(/\.(png|jpg|jpeg|svg)$/i)) FileIcon = FileImage;

                      return (
                        <div 
                          key={file.id}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 text-xs font-bold"
                        >
                          <div className="flex items-center gap-2.5 truncate pr-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-100/70 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                              <FileIcon className="w-4 h-4" />
                            </div>
                            <div className="truncate">
                              <p className="truncate text-xs text-slate-800 dark:text-slate-200 font-bold">{file.name}</p>
                              <span className="text-[10px] text-slate-400">{file.size}</span>
                            </div>
                          </div>
                          <button 
                            type="button" 
                            onClick={(e) => {
                              e.stopPropagation();
                              setAttachments(attachments.filter(a => a.id !== file.id));
                            }}
                            className="text-slate-400 hover:text-rose-500 p-1 rounded cursor-pointer shrink-0 transition-colors"
                            title="Xóa tệp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={handlePrevStep}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.btnBack}</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button 
                    type="button"
                    onClick={() => triggerToast(t.draftSuccess)}
                    className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                  >
                    {t.btnSaveDraft}
                  </button>
                  <button 
                    type="button"
                    onClick={handleNextStep}
                    className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                  >
                    <span>{t.btnContinue}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Guide */}
            <div className="space-y-3.5 text-left">
              <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 space-y-3 shadow-2xs">
                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-500" />
                  <span>Mẹo viết yêu cầu rõ ràng</span>
                </h4>
                <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
                  <p>• Liệt kê định dạng tệp cần nhận khi nghiệm thu (Figma, GitHub repo...).</p>
                  <p>• Đính kèm link tham khảo website/app phong cách bạn thích.</p>
                  <p>• Xác định các mốc duyệt bản thảo (Wireframe ➔ UI ➔ Final).</p>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 3: NGÂN SÁCH & THỜI GIAN (BUDGET & TIMELINE) ==================== */}
        {activeStep === 3 && (
          <motion.div
            key="step-3-budget"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-3 gap-4"
          >
            {/* Left 2 Cols: Form */}
            <div className="lg:col-span-2 bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 md:p-6 space-y-4 shadow-2xs text-left">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <h2 className="text-base font-extrabold font-heading text-slate-900 dark:text-white">
                    {t.step3Title}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 font-bold">{t.step3Desc}</span>
              </div>

              {/* Pricing Type & Currency */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {t.pricingTypeLabel}
                  </label>
                  <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                    {(['USDC', 'USDT', 'ETH'] as const).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setCurrency(curr)}
                        className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                          currency === curr ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div 
                    onClick={() => setPricingType('range')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      pricingType === 'range' 
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.rangePricing}</p>
                    <p className="text-xs text-slate-400 mt-0.5">Freelancer chào giá linh hoạt trong khoảng</p>
                  </div>

                  <div 
                    onClick={() => setPricingType('fixed')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all ${
                      pricingType === 'fixed' 
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 ring-1 ring-blue-500/30' 
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white">{t.fixedPricing}</p>
                    <p className="text-xs text-slate-400 mt-0.5">Ngân sách cố định chính xác cho dự án</p>
                  </div>
                </div>

                {/* Inputs for budget */}
                {pricingType === 'range' ? (
                  <div className="grid grid-cols-2 gap-3.5 pt-1">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-500">Tối thiểu (Min)</span>
                      <div className="relative">
                        <input 
                          type="number"
                          value={budgetMin}
                          onChange={(e) => setBudgetMin(e.target.value)}
                          className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                        />
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{currency}</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-500">Tối đa (Max)</span>
                      <div className="relative">
                        <input 
                          type="number"
                          value={budgetMax}
                          onChange={(e) => setBudgetMax(e.target.value)}
                          className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                        />
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{currency}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-xs font-bold text-slate-500">Ngân sách cố định</span>
                    <div className="relative">
                      <input 
                        type="number"
                        value={fixedBudget}
                        onChange={(e) => setFixedBudget(e.target.value)}
                        className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{currency}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Timeline & Duration */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.durationLabel}
                  </label>
                  <div className="relative">
                    <input 
                      type="number"
                      value={durationDays}
                      onChange={(e) => setDurationDays(e.target.value)}
                      className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{t.days}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                    {t.deadlineLabel}
                  </label>
                  <div className="relative">
                    <input 
                      type="date"
                      value={deadlineDate}
                      onChange={(e) => setDeadlineDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Milestones count */}
              <div className="space-y-1.5 pt-1">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                  {t.milestonesLabel}
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: '1', title: '1 Mốc (100%)', desc: 'Sau hoàn thành' },
                    { id: '2', title: '2 Mốc (50/50)', desc: 'Bản thảo & Bàn giao' },
                    { id: '3', title: '3 Mốc (30/40/30)', desc: 'Dự án phức tạp' }
                  ].map((m) => (
                    <div 
                      key={m.id}
                      onClick={() => setEscrowMilestones(m.id as typeof escrowMilestones)}
                      className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                        escrowMilestones === m.id 
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-extrabold ring-1 ring-blue-500/20' 
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold'
                      }`}
                    >
                      <p className="text-xs md:text-sm font-extrabold leading-tight">{m.title}</p>
                      <p className="text-[10px] text-slate-400 font-normal mt-0.5">{m.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Escrow Guarantee Card */}
              <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/30 flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-extrabold text-emerald-800 dark:text-emerald-300 text-xs md:text-sm">{t.escrowGuarantee}</p>
                  <p className="text-emerald-700/80 dark:text-emerald-400/80 text-xs font-medium leading-relaxed mt-0.5">
                    {t.escrowDesc}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <button 
                  type="button"
                  onClick={handlePrevStep}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t.btnBack}</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button 
                    type="button"
                    onClick={() => triggerToast(t.draftSuccess)}
                    className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                  >
                    {t.btnSaveDraft}
                  </button>
                  <button 
                    type="button"
                    onClick={handleNextStep}
                    className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                  >
                    <span>{t.btnContinue} (Khảo sát AI)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Cost Summary Info */}
            <div className="space-y-3.5 text-left">
              <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800/80 rounded-2xl p-5 space-y-3.5 shadow-2xs">
                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Tóm tắt Ký quỹ (Escrow)
                </h4>
                <div className="space-y-2.5 text-xs md:text-sm">
                  <div className="flex justify-between text-slate-500 font-medium text-xs">
                    <span>Ngân sách dự kiến</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {pricingType === 'range' ? `${budgetMin} - ${budgetMax}` : fixedBudget} {currency}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500 font-medium text-xs">
                    <span>Phí sàn Prova</span>
                    <span className="font-bold text-emerald-500">0% (Free)</span>
                  </div>
                  <div className="flex justify-between text-slate-500 font-medium text-xs">
                    <span>Gas fee Arbitrum</span>
                    <span className="font-bold text-slate-900 dark:text-white">~0.05 USDC</span>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex justify-between font-extrabold text-slate-900 dark:text-white text-sm">
                    <span>Tổng ký quỹ cần nạp</span>
                    <span className="text-blue-600 dark:text-blue-400">
                      {pricingType === 'range' ? budgetMax : fixedBudget} {currency}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 4: AI SUGGEST GIÁ CHO JOB (CLIENT) ==================== */}
        {activeStep === 4 && (
          <motion.div
            key="step-4-ai-suggest"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4 text-left"
          >
            {/* Top Analysis Banner */}
            <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 rounded-2xl p-4 md:p-5 text-white shadow-md relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-3.5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-extrabold">
                  <Brain className="w-4 h-4 text-cyan-300" />
                  <span>AI Valuation Engine v3.2</span>
                </div>
                <h2 className="text-lg md:text-xl font-extrabold font-heading tracking-tight">
                  {t.step4Title}
                </h2>
                <p className="text-xs md:text-sm text-white/80 font-medium">
                  {t.step4Desc}
                </p>
              </div>

              <div className="flex items-center gap-3.5 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/20 self-start md:self-auto">
                <div className="text-center px-2">
                  <p className="text-[10px] text-white/70 font-bold uppercase">{t.aiComplexity}</p>
                  <p className="text-lg font-extrabold text-amber-300">82 / 100</p>
                </div>
                <div className="w-px h-7 bg-white/20" />
                <div className="text-center px-2">
                  <p className="text-[10px] text-white/70 font-bold uppercase">{t.aiConfidence}</p>
                  <p className="text-lg font-extrabold text-emerald-300">96.8%</p>
                </div>
              </div>
            </div>

            {/* Core 3 Tiers Comparison Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {/* Tier 1: Economy */}
              <div 
                onClick={() => setAiPriceTier('economy')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                  aiPriceTier === 'economy' 
                    ? 'border-blue-500 shadow-sm ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">{t.tierEconomy}</span>
                    {aiPriceTier === 'economy' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    300 - 420 <span className="text-sm font-bold text-slate-400">{currency}</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    Phù hợp cho freelancer Junior hoặc dự án yêu cầu UI cơ bản.
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <p>• Match: 1 - 2 ngày (15+ hồ sơ)</p>
                </div>
              </div>

              {/* Tier 2: Recommended (AI Optimal) */}
              <div 
                onClick={() => setAiPriceTier('recommended')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between relative ${
                  aiPriceTier === 'recommended' 
                    ? 'border-blue-600 shadow-md ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t.tierRecommended}</span>
                    </span>
                    {aiPriceTier === 'recommended' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    450 - 650 <span className="text-sm font-bold text-slate-400">{currency}</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    Mức giá vàng thu hút Senior UI/UX chất lượng cao, bàn giao nhanh.
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  <p>• Match tức thì trong 30 phút (85%+ chất lượng)</p>
                </div>
              </div>

              {/* Tier 3: Premium */}
              <div 
                onClick={() => setAiPriceTier('premium')}
                className={`bg-white dark:bg-[#121824] rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
                  aiPriceTier === 'premium' 
                    ? 'border-blue-500 shadow-sm ring-2 ring-blue-500/20' 
                    : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">{t.tierPremium}</span>
                    {aiPriceTier === 'premium' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white">
                    750 - 1,200 <span className="text-sm font-bold text-slate-400">{currency}</span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium leading-relaxed">
                    Dành cho Agency chuyên nghiệp hoặc Lead Designer cao cấp.
                  </p>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <p>• Kèm Design System mở rộng</p>
                </div>
              </div>
            </div>

            {/* Fine Tuning Slider & AI Cost Drivers Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Slider tuning */}
              <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-blue-600" />
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                      Tinh chỉnh ngân sách thực tế
                    </h3>
                  </div>
                  <span className="text-base font-extrabold text-blue-600 dark:text-blue-400">
                    {sliderPrice} {currency}
                  </span>
                </div>

                <input 
                  type="range"
                  min={300}
                  max={1200}
                  step={25}
                  value={sliderPrice}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSliderPrice(val);
                    setBudgetMin(String(Math.max(300, val - 75)));
                    setBudgetMax(String(val + 75));
                    setFixedBudget(String(val));
                  }}
                  className="w-full accent-blue-600 cursor-pointer h-2 bg-slate-100 dark:bg-slate-800 rounded-lg"
                />

                <div className="flex justify-between text-xs font-bold text-slate-400">
                  <span>300 (Tiết kiệm)</span>
                  <span>550 (Khuyên dùng)</span>
                  <span>1,200 (Cao cấp)</span>
                </div>

                <button
                  type="button"
                  onClick={handleApplyAISuggestion}
                  className={`w-full py-3 rounded-xl text-xs md:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-2xs ${
                    appliedAISuggestion 
                      ? 'bg-emerald-600 text-white' 
                      : 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{appliedAISuggestion ? "✓ Đã áp dụng giá khuyên dùng (450 - 650 USDC)" : t.btnApplyAI}</span>
                </button>
              </div>

              {/* Factors */}
              <div className="bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  {t.aiFactorsTitle}
                </h3>
                <div className="space-y-2">
                  {[
                    { name: 'Độ phức tạp UI/UX & Responsive', impact: '+35%', color: 'text-blue-600' },
                    { name: 'Yêu cầu kỹ năng Web3 & Crypto', impact: '+25%', color: 'text-indigo-600' },
                    { name: 'Thời hạn bàn giao nhanh (7 ngày)', impact: '+15%', color: 'text-amber-600' },
                    { name: 'Bộ sản phẩm bàn giao đầy đủ (4 items)', impact: '+10%', color: 'text-emerald-600' }
                  ].map((factor, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs md:text-sm font-bold">
                      <span className="text-slate-600 dark:text-slate-300">{factor.name}</span>
                      <span className={`font-extrabold ${factor.color}`}>{factor.impact}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-slate-800/60">
              <button 
                type="button"
                onClick={handlePrevStep}
                className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.btnBack}</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button 
                  type="button"
                  onClick={() => triggerToast(t.draftSuccess)}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handleNextStep}
                  className="px-7 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-md shadow-blue-600/10 cursor-pointer hover:shadow-blue-600/20 active:scale-98 transition-all flex items-center gap-2"
                >
                  <span>{t.btnContinue} (Sang bước Xem trước)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ==================== STEP 5: XEM TRƯỚC & ĐĂNG (PREVIEW & PUBLISH) ==================== */}
        {activeStep === 5 && (
          <motion.div
            key="step-5-preview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4 text-left max-w-4xl mx-auto"
          >
            {/* Published Job Preview Mockup Card */}
            <div className="bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-md relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5 pb-3.5 border-b border-slate-100 dark:border-slate-800">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold uppercase bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                      {category}
                    </span>
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold uppercase bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                      Escrow Protected
                    </span>
                    <span className="text-xs font-bold text-slate-400">• {projectType === 'once' ? t.typeOnce : t.typeLong}</span>
                  </div>
                  <h3 className="text-lg md:text-xl font-extrabold font-heading text-slate-900 dark:text-white leading-snug">
                    {jobTitle}
                  </h3>
                  <p className="text-xs md:text-sm font-bold text-slate-500">
                    Đăng bởi <span className="text-slate-900 dark:text-white font-extrabold">Trần Quang Huy (Client)</span> • Cấp độ: <span className="text-blue-600 dark:text-blue-400">{level}</span>
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800 shrink-0 text-left md:text-right">
                  <p className="text-xs font-bold text-slate-400 uppercase">Ngân sách dự án</p>
                  <p className="text-lg font-extrabold text-blue-600 dark:text-blue-400 font-heading">
                    {pricingType === 'range' ? `${budgetMin} - ${budgetMax}` : fixedBudget} {currency}
                  </p>
                  <p className="text-xs font-bold text-slate-500 mt-0.5">Thời hạn: {durationDays} {t.days}</p>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Mô tả công việc</h4>
                <p className="text-xs md:text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                  {description}
                </p>
              </div>

              {/* Skills */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Kỹ năng yêu cầu</h4>
                <div className="flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <span 
                      key={skill}
                      className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-bold"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {/* Deliverables */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Sản phẩm bàn giao</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {deliverables.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs md:text-sm font-bold text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="truncate">{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Attachments preview */}
              {attachments.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">Tài liệu đính kèm ({attachments.length})</h4>
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((file) => (
                      <span key={file.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300">
                        <Paperclip className="w-3.5 h-3.5 text-blue-500" />
                        <span>{file.name} ({file.size})</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Terms confirmation */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
              <input 
                type="checkbox"
                id="terms-check"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
              />
              <label htmlFor="terms-check" className="text-xs md:text-sm font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                {t.termsLabel}
              </label>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-slate-800/60">
              <button 
                type="button"
                onClick={handlePrevStep}
                className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.btnBack}</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button 
                  type="button"
                  onClick={() => triggerToast(t.draftSuccess)}
                  className="px-4 py-2.5 text-xs md:text-sm font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl cursor-pointer transition-all"
                >
                  {t.btnSaveDraft}
                </button>
                <button 
                  type="button"
                  onClick={handlePublishJob}
                  disabled={isSubmitting}
                  className="px-7 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs md:text-sm font-extrabold rounded-xl shadow-lg shadow-blue-600/20 cursor-pointer hover:shadow-blue-600/30 active:scale-98 transition-all flex items-center gap-2 disabled:opacity-75"
                >
                  <Zap className={`w-4 h-4 ${isSubmitting ? 'animate-bounce' : ''}`} />
                  <span>{isSubmitting ? "Đang phát hành..." : t.btnPublish}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
}
