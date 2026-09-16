"use client";

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FileText, 
  ShieldCheck, 
  CheckCircle2, 
  Clock, 
  Search, 
  Lock,  
  Coins, 
  ExternalLink, 
  Copy, 
  Check, 
  Plus, 
  X, 
  Calendar, 
  Award, 
  Layers, 
  Send,
  Zap,
  Scale,
  RefreshCw,
  Eye,
  Briefcase,
  AlertTriangle
} from 'lucide-react';

export type ContractStage = 
  | 'draft'          // Step 1: Draft / Initiation (terms defined, awaiting signatures)
  | 'awaiting_funds' // Step 2: Signed by both parties, awaiting Escrow deposit
  | 'funded'         // Step 3: Escrow funded & timelock initialized
  | 'in_progress'    // Step 4: Active milestone development
  | 'under_review'   // Step 5: Deliverables submitted, pending client review/AI verification
  | 'completed'      // Step 6: All milestones accepted, escrow released, NFT Certificate minted
  | 'disputed';      // Step 7: Frozen under multisig dispute resolution

export interface ContractMilestone {
  id: string;
  title: string;
  percentage: number;
  amount: number; // in USDC
  status: 'pending' | 'in_progress' | 'submitted' | 'approved';
  deliverableUrl?: string;
  deliverableNotes?: string;
  submittedAt?: string;
  approvedAt?: string;
  txHash?: string;
}

export interface OnChainEvent {
  stage: ContractStage;
  label: string;
  timestamp: string;
  txHash: string;
  by: string;
}

export interface SmartContractItem {
  id: string;
  title: string;
  category: string;
  contractAddress: string;
  network: string;
  client: {
    name: string;
    address: string;
    avatarBg: string;
    isVerified: boolean;
  };
  freelancer: {
    name: string;
    address: string;
    avatarBg: string;
    isVerified: boolean;
  };
  myRole: 'client' | 'freelancer';
  totalBudget: number;
  currency: string;
  stage: ContractStage;
  createdAt: string;
  fundedAt?: string;
  deadline: string;
  completedAt?: string;
  disputeReason?: string;
  milestones: ContractMilestone[];
  nftCertificateId?: string;
  nftTokenUri?: string;
  onChainEvents: OnChainEvent[];
  termsSummary: string;
  disputePeriodDays: number;
}

const INITIAL_CONTRACTS: SmartContractItem[] = [
  {
    id: "SC-2025-8841",
    title: "DeFi Yield Aggregator Protocol & Frontend",
    category: "Web3 & Smart Contract",
    contractAddress: "0x3B97f394A18De271295cB63a94856E3d231F4102",
    network: "Arbitrum One",
    client: {
      name: "Trần Quang Huy",
      address: "0x7A3c...8F2c",
      avatarBg: "bg-blue-600",
      isVerified: true
    },
    freelancer: {
      name: "Nguyễn Minh Anh",
      address: "0x91F2...44De",
      avatarBg: "bg-emerald-600",
      isVerified: true
    },
    myRole: "freelancer",
    totalBudget: 4500,
    currency: "USDC",
    stage: "in_progress",
    createdAt: "12/04/2025 09:30",
    fundedAt: "13/04/2025 14:15",
    deadline: "30/05/2025",
    termsSummary: "Phát triển smart contract Vault ERC-4626 trên Arbitrum và giao diện dApp bằng React & Tailwind. Bảo đảm kiểm thử Slither 100% pass và tích hợp ký quỹ an toàn.",
    disputePeriodDays: 14,
    milestones: [
      {
        id: "m-1",
        title: "Kiến trúc hệ thống & Smart Contracts Core (ERC-4626)",
        percentage: 30,
        amount: 1350,
        status: "approved",
        deliverableUrl: "https://github.com/defi-vault/core-contracts",
        deliverableNotes: "Đã hoàn thành Solidity contracts, 28 unit tests pass và tài liệu kiến trúc.",
        submittedAt: "22/04/2025",
        approvedAt: "24/04/2025",
        txHash: "0x8fa12c9b4e13290ef45b6c7a8b9c0d1e2f3a4b5c6d7e8f9a"
      },
      {
        id: "m-2",
        title: "Frontend dApp & Tích hợp Web3 Wallet",
        percentage: 40,
        amount: 1800,
        status: "in_progress",
        deliverableUrl: "https://staging.defivault.network",
        deliverableNotes: "Đang kết nối RPC và tối ưu hóa gas trên Arbitrum."
      },
      {
        id: "m-3",
        title: "Kiểm thử bảo mật, Testnet Audit & Bàn giao Mainnet",
        percentage: 30,
        amount: 1350,
        status: "pending"
      }
    ],
    onChainEvents: [
      {
        stage: "draft",
        label: "Hợp đồng khởi tạo & Ký số đa bên (Multi-sig)",
        timestamp: "12/04/2025 09:30",
        txHash: "0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901a2b3c4d5e",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "funded",
        label: "Ký quỹ 4,500 USDC khóa vào Smart Escrow Vault",
        timestamp: "13/04/2025 14:15",
        txHash: "0x3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901a2b3c4d5e6f7a",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "in_progress",
        label: "Giải ngân Cột mốc 1 (1,350 USDC) thành công",
        timestamp: "24/04/2025 11:20",
        txHash: "0x8fa12c9b4e13290ef45b6c7a8b9c0d1e2f3a4b5c6d7e8f9a",
        by: "EscrowContract"
      }
    ]
  },
  {
    id: "SC-2025-8839",
    title: "AI Agent Prompt Interface & Design System",
    category: "UI/UX & AI Frontend",
    contractAddress: "0x9E43a85F771b2D183c5F9A83bC9281a02941bCdE",
    network: "Ethereum Sepolia",
    client: {
      name: "Trần Quang Huy",
      address: "0x7A3c...8F2c",
      avatarBg: "bg-blue-600",
      isVerified: true
    },
    freelancer: {
      name: "Lê Hoàng Phúc",
      address: "0x4C81...19aE",
      avatarBg: "bg-purple-600",
      isVerified: true
    },
    myRole: "client",
    totalBudget: 2800,
    currency: "USDC",
    stage: "under_review",
    createdAt: "01/05/2025 11:00",
    fundedAt: "02/05/2025 09:20",
    deadline: "25/05/2025",
    termsSummary: "Thiết kế bộ UI Kit Figma 120+ screens cho ứng dụng AI Copilot và chuyển giao code component React 19.",
    disputePeriodDays: 7,
    milestones: [
      {
        id: "m-1",
        title: "Figma UI Kit System & Design Tokens",
        percentage: 50,
        amount: 1400,
        status: "approved",
        deliverableUrl: "https://figma.com/file/ai-copilot-design",
        deliverableNotes: "Bàn giao đầy đủ design tokens, autolayout và prototype.",
        submittedAt: "08/05/2025",
        approvedAt: "10/05/2025",
        txHash: "0x5d4c3b2a1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f"
      },
      {
        id: "m-2",
        title: "Frontend Codebase React 19 & Tailwind CSS",
        percentage: 50,
        amount: 1400,
        status: "submitted",
        deliverableUrl: "https://github.com/ai-prompt-kit/react-components",
        deliverableNotes: "Đã commit code hoàn chỉnh, responsive mọi thiết bị và tối ưu tốc độ render.",
        submittedAt: "18/05/2025"
      }
    ],
    onChainEvents: [
      {
        stage: "draft",
        label: "Khởi tạo hợp đồng thông minh & Khóa điều khoản",
        timestamp: "01/05/2025 11:00",
        txHash: "0x2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "funded",
        label: "Khóa 2,800 USDC vào Smart Escrow Vault",
        timestamp: "02/05/2025 09:20",
        txHash: "0x4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "under_review",
        label: "Freelancer nộp sản phẩm Cột mốc 2 - Chờ Client nghiệm thu",
        timestamp: "18/05/2025 16:45",
        txHash: "0x7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f",
        by: "0x4C81...19aE"
      }
    ]
  },
  {
    id: "SC-2025-8824",
    title: "NFT Royalties & Fractional Licensing Contract",
    category: "Smart Contract & Copyright",
    contractAddress: "0x12F83b9C40a1b83d9F4e9a0C38217B194E730a21",
    network: "Polygon POS",
    client: {
      name: "Trần Quang Huy",
      address: "0x7A3c...8F2c",
      avatarBg: "bg-blue-600",
      isVerified: true
    },
    freelancer: {
      name: "Nguyễn Minh Anh",
      address: "0x91F2...44De",
      avatarBg: "bg-emerald-600",
      isVerified: true
    },
    myRole: "freelancer",
    totalBudget: 3200,
    currency: "USDC",
    stage: "completed",
    createdAt: "10/03/2025 15:20",
    fundedAt: "11/03/2025 08:45",
    deadline: "20/04/2025",
    completedAt: "19/04/2025 17:30",
    nftCertificateId: "GENESIS-CERT-0941",
    nftTokenUri: "ipfs://bafybeicg2k3l7n5x9m8w7v6u5t4s3r2q1p0o/metadata.json",
    termsSummary: "Xây dựng hệ thống chia sẻ phí bản quyền ERC-2981 và phân mảnh quyền sở hữu trí tuệ NFT âm nhạc số.",
    disputePeriodDays: 14,
    milestones: [
      {
        id: "m-1",
        title: "Smart Contracts ERC-2981 & Splitter Logic",
        percentage: 50,
        amount: 1600,
        status: "approved",
        deliverableUrl: "https://polygonscan.com/address/0x12F83b9C40a1b83d9F4e9a0C38217B194E730a21",
        deliverableNotes: "Đã verify trên Polygonscan và đạt test coverage 98%.",
        submittedAt: "28/03/2025",
        approvedAt: "30/03/2025",
        txHash: "0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f"
      },
      {
        id: "m-2",
        title: "Admin Dashboard & Tác quyền tự động",
        percentage: 50,
        amount: 1600,
        status: "approved",
        deliverableUrl: "https://royalties.smartescrow.io",
        deliverableNotes: "Bàn giao chìa khóa multisig và tài liệu hướng dẫn vận hành.",
        submittedAt: "16/04/2025",
        approvedAt: "19/04/2025",
        txHash: "0x1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b"
      }
    ],
    onChainEvents: [
      {
        stage: "draft",
        label: "Ký kết thỏa thuận hợp đồng số thông minh",
        timestamp: "10/03/2025 15:20",
        txHash: "0x0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "funded",
        label: "Ký quỹ 3,200 USDC bảo chứng hoàn tất",
        timestamp: "11/03/2025 08:45",
        txHash: "0x3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "completed",
        label: "Nghiệm thu toàn diện & Mint NFT Chứng nhận Proof-of-Work",
        timestamp: "19/04/2025 17:30",
        txHash: "0x7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d",
        by: "GenesisMinter"
      }
    ]
  },
  {
    id: "SC-2025-8850",
    title: "Mobile Web3 Crypto Wallet Extension (iOS/Android)",
    category: "Mobile & Security",
    contractAddress: "0x5C89d134B9A42F9081e76B08194cD912B94A7921",
    network: "Ethereum Mainnet",
    client: {
      name: "Global Tech Venture",
      address: "0x2B49...91Fa",
      avatarBg: "bg-indigo-600",
      isVerified: true
    },
    freelancer: {
      name: "Nguyễn Minh Anh",
      address: "0x91F2...44De",
      avatarBg: "bg-emerald-600",
      isVerified: true
    },
    myRole: "freelancer",
    totalBudget: 6200,
    currency: "USDC",
    stage: "awaiting_funds",
    createdAt: "15/05/2025 14:00",
    deadline: "15/07/2025",
    termsSummary: "Hợp đồng đã được cả 2 bên phê duyệt điều khoản và chữ ký mã hóa. Đang chờ Client chuyển tiền vào Escrow Vault để bắt đầu Milestone 1.",
    disputePeriodDays: 21,
    milestones: [
      {
        id: "m-1",
        title: "Seed Phrase & Biometric Security Engine (Rust)",
        percentage: 40,
        amount: 2480,
        status: "pending"
      },
      {
        id: "m-2",
        title: "React Native UI & Multi-Chain Bridge Support",
        percentage: 40,
        amount: 2480,
        status: "pending"
      },
      {
        id: "m-3",
        title: "App Store / Google Play Deploy & Certifications",
        percentage: 20,
        amount: 1240,
        status: "pending"
      }
    ],
    onChainEvents: [
      {
        stage: "draft",
        label: "Thỏa thuận đã ký kết bởi 2 bên - Chờ nạp quỹ Escrow",
        timestamp: "15/05/2025 14:00",
        txHash: "0x98f7e6d5c4b3a201f9e8d7c6b5a4039281726354a0b1c2d3",
        by: "0x2B49...91Fa"
      }
    ]
  },
  {
    id: "SC-2025-8812",
    title: "Cross-chain Bridge Security Audit & Formal Verification",
    category: "Security & Auditing",
    contractAddress: "0x8892cF84a1d94B3C910B84D29104A7B81239c8Fa",
    network: "Ethereum Mainnet",
    client: {
      name: "Trần Quang Huy",
      address: "0x7A3c...8F2c",
      avatarBg: "bg-blue-600",
      isVerified: true
    },
    freelancer: {
      name: "SecurEth Labs",
      address: "0x6E12...89Ab",
      avatarBg: "bg-rose-600",
      isVerified: true
    },
    myRole: "client",
    totalBudget: 3400,
    currency: "USDC",
    stage: "disputed",
    createdAt: "20/04/2025 10:00",
    fundedAt: "21/04/2025 11:30",
    deadline: "10/05/2025",
    disputeReason: "Báo cáo kiểm toán thiếu các bài kiểm tra Formal Verification của hàm reentrancy bridge theo thỏa thuận ban đầu.",
    termsSummary: "Hợp đồng bị tạm dừng do tranh chấp về phạm vi kiểm thử formal verification. Quỹ ký quỹ được đóng băng bởi Smart Arbiter để xem xét bằng chứng.",
    disputePeriodDays: 14,
    milestones: [
      {
        id: "m-1",
        title: "Automated Static Analysis & Fuzzing",
        percentage: 50,
        amount: 1700,
        status: "approved",
        submittedAt: "29/04/2025",
        approvedAt: "02/05/2025"
      },
      {
        id: "m-2",
        title: "Manual Inspection & Formal Math Proof",
        percentage: 50,
        amount: 1700,
        status: "in_progress",
        deliverableNotes: "Báo cáo nộp chưa đáp ứng đủ tiêu chí toán học Certora."
      }
    ],
    onChainEvents: [
      {
        stage: "funded",
        label: "Khóa 3,400 USDC vào Smart Escrow Vault",
        timestamp: "21/04/2025 11:30",
        txHash: "0x44332211aabbccddeeff00112233445566778899aabbccdd",
        by: "0x7A3c...8F2c"
      },
      {
        stage: "disputed",
        label: "Kích hoạt trọng tài tranh chấp - Đóng băng tài sản ký quỹ",
        timestamp: "12/05/2025 15:40",
        txHash: "0xbbccddeeff00112233445566778899aabbccddeeff001122",
        by: "0x7A3c...8F2c"
      }
    ]
  },
  {
    id: "SC-2025-8855",
    title: "Brand Identity System & 3D Interactive Mascot",
    category: "Design & 3D Animation",
    contractAddress: "0x7721A4B029f12cD8439b819A4B821c9029381cFa",
    network: "Polygon POS",
    client: {
      name: "Trần Quang Huy",
      address: "0x7A3c...8F2c",
      avatarBg: "bg-blue-600",
      isVerified: true
    },
    freelancer: {
      name: "Creative Studio VN",
      address: "0x1122...3344",
      avatarBg: "bg-amber-600",
      isVerified: false
    },
    myRole: "client",
    totalBudget: 1500,
    currency: "USDC",
    stage: "draft",
    createdAt: "18/05/2025 10:15",
    deadline: "10/06/2025",
    termsSummary: "Bản thảo hợp đồng đang chờ Freelancer ký chữ ký số Web3 trước khi tiến hành nạp quỹ bảo chứng.",
    disputePeriodDays: 7,
    milestones: [
      {
        id: "m-1",
        title: "Logo Concept & Typography",
        percentage: 50,
        amount: 750,
        status: "pending"
      },
      {
        id: "m-2",
        title: "3D Blender Rigged Model & WebGL",
        percentage: 50,
        amount: 750,
        status: "pending"
      }
    ],
    onChainEvents: [
      {
        stage: "draft",
        label: "Khởi tạo điều khoản hợp đồng thông minh",
        timestamp: "18/05/2025 10:15",
        txHash: "0x5566778899aabbccddeeff00112233445566778899aabbcc",
        by: "0x7A3c...8F2c"
      }
    ]
  }
];

interface ContractsManagementViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToEscrow?: () => void;
  onNavigateToDisputes?: () => void;
}

export default function ContractsManagementView({
  lang,
  onNavigateToEscrow,
  onNavigateToDisputes
}: ContractsManagementViewProps) {
  const [contracts, setContracts] = useState<SmartContractItem[]>(INITIAL_CONTRACTS);
  const [selectedContractId, setSelectedContractId] = useState<string>("SC-2025-8841");
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'client' | 'freelancer'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Interactive Simulation States
  const [isDeployModalOpen, setIsDeployModalOpen] = useState<boolean>(false);
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [actionSuccessToast, setActionSuccessToast] = useState<string | null>(null);
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);

  // Deliverable Submission Form inside Drawer
  const [submissionMilestoneId, setSubmissionMilestoneId] = useState<string | null>(null);
  const [submissionUrl, setSubmissionUrl] = useState<string>('');
  const [submissionNotes, setSubmissionNotes] = useState<string>('');

  // New Contract Creation Form State
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Web3 & Smart Contract');
  const [newCounterparty, setNewCounterparty] = useState('0x91F244De87C...41');
  const [newBudget, setNewBudget] = useState('2500');
  const [newNetwork, setNewNetwork] = useState('Arbitrum One');
  const [newDeadline, setNewDeadline] = useState('30/06/2025');
  const [newTerms, setNewTerms] = useState('Xây dựng dApp với smart escrow bảo đảm an toàn 100%.');

  const selectedContract = useMemo(() => {
    return contracts.find(c => c.id === selectedContractId) || contracts[0];
  }, [contracts, selectedContractId]);

  // Filtered Contracts
  const filteredContracts = useMemo(() => {
    return contracts.filter(c => {
      // Stage filter
      if (stageFilter === 'initiation' && !['draft', 'awaiting_funds'].includes(c.stage)) return false;
      if (stageFilter === 'active' && !['funded', 'in_progress'].includes(c.stage)) return false;
      if (stageFilter === 'review' && c.stage !== 'under_review') return false;
      if (stageFilter === 'completed' && c.stage !== 'completed') return false;
      if (stageFilter === 'disputed' && c.stage !== 'disputed') return false;

      // Role filter
      if (roleFilter !== 'all' && c.myRole !== roleFilter) return false;

      // Search query
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          c.title.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.contractAddress.toLowerCase().includes(q) ||
          c.client.name.toLowerCase().includes(q) ||
          c.freelancer.name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [contracts, stageFilter, roleFilter, searchQuery]);

  // High-level Metrics
  const metrics = useMemo(() => {
    const totalCount = contracts.length;
    const tvl = contracts
      .filter(c => ['funded', 'in_progress', 'under_review', 'disputed'].includes(c.stage))
      .reduce((sum, c) => sum + c.totalBudget, 0);
    const completedCount = contracts.filter(c => c.stage === 'completed').length;
    const activeCount = contracts.filter(c => ['funded', 'in_progress', 'under_review'].includes(c.stage)).length;
    const pendingActionCount = contracts.filter(c => c.stage === 'under_review' || c.stage === 'awaiting_funds').length;

    return { totalCount, tvl, completedCount, activeCount, pendingActionCount };
  }, [contracts]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedAddress(text);
    setTimeout(() => setCopiedAddress(null), 2000);
  };

  const showToast = (msg: string) => {
    setActionSuccessToast(msg);
    setTimeout(() => setActionSuccessToast(null), 3500);
  };

  // Simulated Lifecycle Actions:
  // 1. Fund Contract (for awaiting_funds)
  const handleFundContract = (contractId: string) => {
    setIsProcessingAction(true);
    setTimeout(() => {
      setContracts(prev => prev.map(c => {
        if (c.id === contractId) {
          const newEvent: OnChainEvent = {
            stage: 'funded',
            label: lang === 'VN' 
              ? `Ký quỹ ${c.totalBudget.toLocaleString()} USDC khóa vào Escrow Vault` 
              : `Deposited ${c.totalBudget.toLocaleString()} USDC into Escrow Vault`,
            timestamp: new Date().toLocaleString(),
            txHash: '0x' + Array.from({length: 48}, () => Math.floor(Math.random()*16).toString(16)).join(''),
            by: c.client.address
          };
          return {
            ...c,
            stage: 'in_progress',
            fundedAt: new Date().toLocaleString(),
            onChainEvents: [newEvent, ...c.onChainEvents]
          };
        }
        return c;
      }));
      setIsProcessingAction(false);
      showToast(lang === 'VN' ? 'Ký quỹ thành công! Hợp đồng đã kích hoạt tiến độ thực hiện.' : 'Escrow funded! Smart contract is now in progress.');
    }, 1200);
  };

  // 2. Submit Milestone Deliverable
  const handleSubmitMilestone = (contractId: string, milestoneId: string) => {
    if (!submissionUrl.trim()) return;
    setIsProcessingAction(true);
    setTimeout(() => {
      setContracts(prev => prev.map(c => {
        if (c.id === contractId) {
          const updatedMilestones = c.milestones.map(m => {
            if (m.id === milestoneId) {
              return {
                ...m,
                status: 'submitted' as const,
                deliverableUrl: submissionUrl,
                deliverableNotes: submissionNotes || (lang === 'VN' ? 'Đã hoàn thành sản phẩm theo yêu cầu.' : 'Deliverable submitted as specified.'),
                submittedAt: new Date().toLocaleDateString()
              };
            }
            return m;
          });

          const newEvent: OnChainEvent = {
            stage: 'under_review',
            label: lang === 'VN' 
              ? `Freelancer nộp sản phẩm cột mốc: ${c.milestones.find(m => m.id === milestoneId)?.title}` 
              : `Milestone submitted for review: ${c.milestones.find(m => m.id === milestoneId)?.title}`,
            timestamp: new Date().toLocaleString(),
            txHash: '0x' + Array.from({length: 48}, () => Math.floor(Math.random()*16).toString(16)).join(''),
            by: c.freelancer.address
          };

          return {
            ...c,
            stage: 'under_review',
            milestones: updatedMilestones,
            onChainEvents: [newEvent, ...c.onChainEvents]
          };
        }
        return c;
      }));
      setSubmissionMilestoneId(null);
      setSubmissionUrl('');
      setSubmissionNotes('');
      setIsProcessingAction(false);
      showToast(lang === 'VN' ? 'Đã gửi sản phẩm nghiệm thu! Client đã nhận thông báo.' : 'Milestone submitted for client review.');
    }, 1000);
  };

  // 3. Approve Milestone & Release Escrow
  const handleApproveMilestone = (contractId: string, milestoneId: string) => {
    setIsProcessingAction(true);
    setTimeout(() => {
      setContracts(prev => prev.map(c => {
        if (c.id === contractId) {
          const updatedMilestones = c.milestones.map(m => {
            if (m.id === milestoneId) {
              return {
                ...m,
                status: 'approved' as const,
                approvedAt: new Date().toLocaleDateString(),
                txHash: '0x' + Array.from({length: 48}, () => Math.floor(Math.random()*16).toString(16)).join('')
              };
            }
            return m;
          });

          const allApproved = updatedMilestones.every(m => m.status === 'approved');
          const approvedM = c.milestones.find(m => m.id === milestoneId);

          const newEvent: OnChainEvent = {
            stage: allApproved ? 'completed' : 'in_progress',
            label: lang === 'VN' 
              ? `Giải ngân ${approvedM?.amount.toLocaleString()} USDC cho cột mốc ${approvedM?.title}` 
              : `Released ${approvedM?.amount.toLocaleString()} USDC for ${approvedM?.title}`,
            timestamp: new Date().toLocaleString(),
            txHash: '0x' + Array.from({length: 48}, () => Math.floor(Math.random()*16).toString(16)).join(''),
            by: 'EscrowContract'
          };

          return {
            ...c,
            stage: allApproved ? 'completed' : 'in_progress',
            completedAt: allApproved ? new Date().toLocaleString() : undefined,
            nftCertificateId: allApproved ? `GENESIS-CERT-${Math.floor(1000 + Math.random() * 9000)}` : c.nftCertificateId,
            milestones: updatedMilestones,
            onChainEvents: [newEvent, ...c.onChainEvents]
          };
        }
        return c;
      }));
      setIsProcessingAction(false);
      showToast(lang === 'VN' ? 'Đã nghiệm thu cột mốc và giải ngân tiền bảo chứng!' : 'Milestone approved and funds successfully disbursed!');
    }, 1200);
  };

  // 4. Create New Smart Contract
  const handleCreateContract = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const budgetNum = parseFloat(newBudget) || 2000;
    const newId = `SC-2025-${Math.floor(8860 + Math.random() * 100)}`;
    const randomContractAddr = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');

    const newContract: SmartContractItem = {
      id: newId,
      title: newTitle,
      category: newCategory,
      contractAddress: randomContractAddr,
      network: newNetwork,
      client: {
        name: "Trần Quang Huy",
        address: "0x7A3c...8F2c",
        avatarBg: "bg-blue-600",
        isVerified: true
      },
      freelancer: {
        name: newCounterparty.length > 10 ? newCounterparty.slice(0, 6) + '...' + newCounterparty.slice(-4) : "Đối tác Freelancer",
        address: newCounterparty,
        avatarBg: "bg-indigo-600",
        isVerified: false
      },
      myRole: "client",
      totalBudget: budgetNum,
      currency: "USDC",
      stage: "awaiting_funds",
      createdAt: new Date().toLocaleString(),
      deadline: newDeadline,
      termsSummary: newTerms,
      disputePeriodDays: 14,
      milestones: [
        {
          id: "m-1",
          title: lang === 'VN' ? "Cột mốc 1: Phác thảo kiến trúc & Giao diện" : "Milestone 1: Architecture & UI Setup",
          percentage: 40,
          amount: Math.round(budgetNum * 0.4),
          status: "pending"
        },
        {
          id: "m-2",
          title: lang === 'VN' ? "Cột mốc 2: Triển khai hoàn thiện & Kiểm thử" : "Milestone 2: Final Implementation & Testing",
          percentage: 60,
          amount: Math.round(budgetNum * 0.6),
          status: "pending"
        }
      ],
      onChainEvents: [
        {
          stage: "draft",
          label: lang === 'VN' ? "Khởi tạo hợp đồng thông minh & Thiết lập điều khoản" : "Smart Contract created & terms initialized",
          timestamp: new Date().toLocaleString(),
          txHash: '0x' + Array.from({length: 48}, () => Math.floor(Math.random()*16).toString(16)).join(''),
          by: "0x7A3c...8F2c"
        }
      ]
    };

    setContracts([newContract, ...contracts]);
    setSelectedContractId(newContract.id);
    setIsDeployModalOpen(false);
    showToast(lang === 'VN' ? `Đã khởi tạo hợp đồng ${newId} thành công!` : `Smart contract ${newId} created!`);

    // reset
    setNewTitle('');
    setNewBudget('2500');
  };

  // Helper function to render stage badge
  const getStageBadge = (stage: ContractStage) => {
    switch (stage) {
      case 'draft':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <FileText className="w-3 h-3 text-slate-500" />
            {lang === 'VN' ? '1. Khởi tạo' : '1. Initiation'}
          </span>
        );
      case 'awaiting_funds':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
            <Lock className="w-3 h-3 text-amber-500 animate-pulse" />
            {lang === 'VN' ? '2. Chờ ký quỹ' : '2. Awaiting Funds'}
          </span>
        );
      case 'funded':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
            <ShieldCheck className="w-3 h-3 text-blue-500" />
            {lang === 'VN' ? '3. Đã ký quỹ' : '3. Escrow Funded'}
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
            <Zap className="w-3 h-3 text-indigo-500 animate-pulse" />
            {lang === 'VN' ? '4. Đang thực hiện' : '4. In Progress'}
          </span>
        );
      case 'under_review':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800">
            <Eye className="w-3 h-3 text-purple-500 animate-pulse" />
            {lang === 'VN' ? '5. Chờ nghiệm thu' : '5. Under Review'}
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            {lang === 'VN' ? '6. Đã hoàn tất' : '6. Completed'}
          </span>
        );
      case 'disputed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
            <AlertTriangle className="w-3 h-3 text-rose-500" />
            {lang === 'VN' ? 'Tranh chấp' : 'Disputed'}
          </span>
        );
    }
  };

  // Lifecycle progress steps
  const LIFECYCLE_STEPS = [
    { key: 'initiation', label: lang === 'VN' ? 'Khởi tạo' : 'Initiation', desc: lang === 'VN' ? 'Điều khoản & Ký số' : 'Terms & Signatures' },
    { key: 'escrow', label: lang === 'VN' ? 'Ký quỹ' : 'Escrow Deposit', desc: lang === 'VN' ? 'Khóa bảo chứng 100%' : '100% Locked' },
    { key: 'milestones', label: lang === 'VN' ? 'Thực hiện' : 'Milestones', desc: lang === 'VN' ? 'Tiến độ & Giao nộp' : 'Build & Deliver' },
    { key: 'review', label: lang === 'VN' ? 'Nghiệm thu' : 'Verification', desc: lang === 'VN' ? 'Kiểm duyệt & Phê duyệt' : 'Review & Audit' },
    { key: 'settlement', label: lang === 'VN' ? 'Hoàn tất' : 'Settlement', desc: lang === 'VN' ? 'Giải ngân & Mint NFT' : 'Payout & NFT Cert' },
  ];

  const getStepProgressIndex = (stage: ContractStage) => {
    switch (stage) {
      case 'draft': return 0;
      case 'awaiting_funds': return 1;
      case 'funded': return 2;
      case 'in_progress': return 2;
      case 'under_review': return 3;
      case 'completed': return 4;
      case 'disputed': return 2;
      default: return 0;
    }
  };

  return (
    <div className="w-full space-y-6 text-left">
      {/* ---------------- TOAST NOTIFICATION ---------------- */}
      <AnimatePresence>
        {actionSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700/60 backdrop-blur-md"
          >
            <div className="w-7 h-7 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold">{actionSuccessToast}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- HEADER BAR & ACTIONS ---------------- */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-primary/50 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20">
              Web3 Smart Contract Lifecycle
            </span>
            <span className="text-xs text-text-muted">
              {lang === 'VN' ? 'ERC-4337 & Multisig Escrow' : 'ERC-4337 & Multisig Escrow'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading tracking-tight text-text-primary">
            {lang === 'VN' ? 'Quản lý Hợp đồng Smart Contract' : 'Smart Contracts Management'}
          </h1>
          <p className="text-xs text-text-muted mt-1 max-w-2xl">
            {lang === 'VN' 
              ? 'Theo dõi vòng đời hợp đồng thông minh từ khởi tạo, ký quỹ bảo chứng, thực hiện cột mốc đến nghiệm thu và mint chứng chỉ hoàn tất NFT.' 
              : 'Track the full lifecycle of freelance smart contracts: initiation, decentralized escrow funding, milestone reviews, and final NFT certification.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {onNavigateToEscrow && (
            <button
              onClick={onNavigateToEscrow}
              className="px-3.5 py-2.5 rounded-xl border border-border-primary hover:border-brand-cobalt/40 bg-white dark:bg-[#121824] text-xs font-bold text-text-primary hover:text-brand-cobalt transition-all cursor-pointer flex items-center gap-2 shadow-sm"
            >
              <ShieldCheck className="w-4 h-4 text-brand-cobalt" />
              <span>{lang === 'VN' ? 'Ví Ký quỹ Escrow' : 'Escrow Vault'}</span>
            </button>
          )}

          <button
            onClick={() => setIsDeployModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white text-xs font-bold transition-all shadow-md shadow-brand-cobalt/20 cursor-pointer flex items-center gap-2 active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'VN' ? 'Tạo Hợp đồng Mới' : 'Initiate Smart Contract'}</span>
          </button>
        </div>
      </div>

      {/* ---------------- METRICS OVERVIEW (Anti-slop clean cards) ---------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {lang === 'VN' ? 'Tổng Hợp đồng' : 'Total Contracts'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-extrabold font-heading text-text-primary">{metrics.totalCount}</span>
            <span className="text-[11px] text-text-muted ml-2">
              ({metrics.activeCount} {lang === 'VN' ? 'đang chạy' : 'active'})
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {lang === 'VN' ? 'Giá trị Ký quỹ (TVL)' : 'Value Locked (TVL)'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-extrabold font-heading text-emerald-600 dark:text-emerald-400">
              ${metrics.tvl.toLocaleString()}
            </span>
            <span className="text-[11px] text-text-muted ml-2">USDC Escrow</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {lang === 'VN' ? 'Đã hoàn tất & Mint NFT' : 'Completed & Minted'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-extrabold font-heading text-text-primary">{metrics.completedCount}</span>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 ml-2 font-bold">100% Payout</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-text-muted">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {lang === 'VN' ? 'Chờ Nghiệm thu / Ký quỹ' : 'Pending Actions'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-extrabold font-heading text-amber-600 dark:text-amber-400">
              {metrics.pendingActionCount}
            </span>
            <span className="text-[11px] text-text-muted ml-2">
              {lang === 'VN' ? 'cần xử lý' : 'requires action'}
            </span>
          </div>
        </div>
      </div>

      {/* ---------------- FILTER & SEARCH BAR ---------------- */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-2 bg-white dark:bg-[#121824] rounded-2xl border border-border-primary/60 shadow-sm">
        {/* Stage Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none p-1">
          {[
            { id: 'all', label: lang === 'VN' ? 'Tất cả' : 'All' },
            { id: 'initiation', label: lang === 'VN' ? 'Khởi tạo / Chờ quỹ' : 'Initiation' },
            { id: 'active', label: lang === 'VN' ? 'Đang thực hiện' : 'In Progress' },
            { id: 'review', label: lang === 'VN' ? 'Chờ nghiệm thu' : 'Review' },
            { id: 'completed', label: lang === 'VN' ? 'Hoàn tất' : 'Completed' },
            { id: 'disputed', label: lang === 'VN' ? 'Tranh chấp' : 'Disputed' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStageFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                stageFilter === tab.id
                  ? 'bg-brand-cobalt text-white shadow-sm'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Role Filter */}
        <div className="flex items-center gap-2 px-2">
          {/* Role select */}
          <div className="relative">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
              aria-label={lang === 'VN' ? 'Lọc theo vai trò của tôi' : 'Filter by role'}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-bg-secondary border border-border-primary text-text-primary cursor-pointer focus:outline-none focus:ring-1 focus:ring-brand-cobalt"
            >
              <option value="all">{lang === 'VN' ? 'Mọi vai trò' : 'All Roles'}</option>
              <option value="client">{lang === 'VN' ? 'Vai trò Client' : 'As Client'}</option>
              <option value="freelancer">{lang === 'VN' ? 'Vai trò Freelancer' : 'As Freelancer'}</option>
            </select>
          </div>

          {/* Search input */}
          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'VN' ? 'Tìm theo ID, tên, địa chỉ...' : 'Search contracts...'}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-cobalt"
            />
          </div>
        </div>
      </div>

      {/* ---------------- MAIN SPLIT LAYOUT: CONTRACT LIST & LIFECYCLE INSPECTOR ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: CONTRACT LIST (5 Cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
              {lang === 'VN' ? `Danh sách Hợp đồng (${filteredContracts.length})` : `Contracts List (${filteredContracts.length})`}
            </span>
            <span className="text-[11px] text-text-muted">
              {lang === 'VN' ? 'Nhấp để xem chi tiết' : 'Click to inspect lifecycle'}
            </span>
          </div>

          {filteredContracts.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 text-center">
              <FileText className="w-8 h-8 text-text-muted mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold text-text-primary">
                {lang === 'VN' ? 'Không tìm thấy hợp đồng phù hợp' : 'No contracts match your criteria'}
              </p>
              <p className="text-[11px] text-text-muted mt-1">
                {lang === 'VN' ? 'Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.' : 'Try adjusting the search filters.'}
              </p>
            </div>
          ) : (
            filteredContracts.map(contract => {
              const isSelected = contract.id === selectedContractId;
              const completedMilestones = contract.milestones.filter(m => m.status === 'approved').length;
              const totalMilestones = contract.milestones.length;

              return (
                <div
                  key={contract.id}
                  onClick={() => setSelectedContractId(contract.id)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer text-left ${
                    isSelected
                      ? 'bg-blue-50/50 dark:bg-blue-950/20 border-brand-cobalt shadow-md shadow-brand-cobalt/5 ring-1 ring-brand-cobalt'
                      : 'bg-white dark:bg-[#121824] border-border-primary/60 hover:border-brand-cobalt/40 shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold font-mono text-brand-cobalt">
                        {contract.id}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-text-muted font-bold">
                        {contract.network}
                      </span>
                    </div>
                    {getStageBadge(contract.stage)}
                  </div>

                  <h3 className="text-sm font-bold text-text-primary line-clamp-1 mb-2">
                    {contract.title}
                  </h3>

                  {/* Parties & Escrow Amount */}
                  <div className="flex items-center justify-between text-xs text-text-muted border-t border-border-primary/40 pt-2.5 mt-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-5 h-5 rounded-full ${contract.myRole === 'client' ? 'bg-blue-600' : 'bg-emerald-600'} text-white text-[9px] font-extrabold flex items-center justify-center`}>
                        {contract.myRole === 'client' ? 'C' : 'F'}
                      </div>
                      <span className="text-[11px]">
                        {contract.myRole === 'client' 
                          ? (lang === 'VN' ? `Free: ${contract.freelancer.name}` : `Free: ${contract.freelancer.name}`)
                          : (lang === 'VN' ? `Client: ${contract.client.name}` : `Client: ${contract.client.name}`)}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-xs font-bold text-text-primary font-mono">
                        ${contract.totalBudget.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-text-muted ml-1">USDC</span>
                    </div>
                  </div>

                  {/* Mini Milestone Progress Bar */}
                  <div className="mt-3 pt-2 border-t border-border-primary/30 flex items-center justify-between gap-3">
                    <div className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                      <div 
                        className="bg-brand-cobalt h-full rounded-full transition-all duration-500"
                        style={{ width: `${(completedMilestones / totalMilestones) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-text-muted whitespace-nowrap">
                      {completedMilestones}/{totalMilestones} {lang === 'VN' ? 'Cột mốc' : 'Milestones'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* RIGHT COLUMN: LIFECYCLE DETAILS INSPECTOR (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          {selectedContract ? (
            <div className="p-6 rounded-3xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm text-left space-y-6">
              {/* Header with ID and Quick Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-primary/40 pb-5">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-mono font-bold text-brand-cobalt">
                      {selectedContract.id}
                    </span>
                    <span className="text-xs text-text-muted">•</span>
                    <span className="text-xs text-text-muted">{selectedContract.category}</span>
                    <span className="text-xs text-text-muted">•</span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{selectedContract.network}</span>
                  </div>
                  <h2 className="text-xl font-extrabold font-heading text-text-primary">
                    {selectedContract.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {getStageBadge(selectedContract.stage)}
                </div>
              </div>

              {/* ---------------- INTERACTIVE LIFECYCLE STEPPER ---------------- */}
              <div className="p-4 rounded-2xl bg-bg-secondary/60 border border-border-primary/40">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-brand-cobalt" />
                    {lang === 'VN' ? 'Tiến trình Vòng đời Hợp đồng' : 'Lifecycle Progress Tracker'}
                  </span>
                  <span className="text-[11px] font-bold text-brand-cobalt">
                    {lang === 'VN' 
                      ? `Giai đoạn ${getStepProgressIndex(selectedContract.stage) + 1}/5` 
                      : `Stage ${getStepProgressIndex(selectedContract.stage) + 1}/5`}
                  </span>
                </div>

                {/* Progress Visual Stepper */}
                <div className="relative flex items-center justify-between">
                  {/* Connecting Line */}
                  <div className="absolute left-4 right-4 top-3.5 h-0.5 bg-slate-200 dark:bg-slate-800 -z-0" />
                  <div 
                    className="absolute left-4 top-3.5 h-0.5 bg-brand-cobalt transition-all duration-500 -z-0"
                    style={{ width: `${(getStepProgressIndex(selectedContract.stage) / 4) * 85}%` }}
                  />

                  {LIFECYCLE_STEPS.map((step, idx) => {
                    const currentIdx = getStepProgressIndex(selectedContract.stage);
                    const isDone = idx < currentIdx || selectedContract.stage === 'completed';
                    const isCurrent = idx === currentIdx && selectedContract.stage !== 'completed';

                    return (
                      <div key={step.key} className="flex flex-col items-center relative z-10">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold transition-all ${
                          isDone 
                            ? 'bg-emerald-500 text-white shadow-md' 
                            : isCurrent 
                            ? 'bg-brand-cobalt text-white ring-4 ring-brand-cobalt/20 shadow-md animate-pulse' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-300 dark:border-slate-700'
                        }`}>
                          {isDone ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : idx + 1}
                        </div>
                        <span className={`text-[11px] font-extrabold mt-1.5 ${isCurrent ? 'text-brand-cobalt' : isDone ? 'text-text-primary' : 'text-text-muted'}`}>
                          {step.label}
                        </span>
                        <span className="text-[9px] text-text-muted hidden sm:inline-block">
                          {step.desc}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ---------------- LIFECYCLE ACTION TRIGGER BOX (Dynamic depending on current stage) ---------------- */}
              {selectedContract.stage === 'awaiting_funds' && selectedContract.myRole === 'client' && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-amber-500" />
                      {lang === 'VN' ? 'Hành động yêu cầu: Nạp quỹ Escrow' : 'Action Required: Deposit Escrow Funds'}
                    </h4>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {lang === 'VN' 
                        ? `Khóa ${selectedContract.totalBudget.toLocaleString()} USDC vào Smart Escrow Vault để kích hoạt bắt đầu dự án.` 
                        : `Lock ${selectedContract.totalBudget.toLocaleString()} USDC in escrow to activate work on Milestone 1.`}
                    </p>
                  </div>
                  <button
                    onClick={() => handleFundContract(selectedContract.id)}
                    disabled={isProcessingAction}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                  >
                    {isProcessingAction ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{lang === 'VN' ? 'Ký quỹ ngay (USDC)' : 'Fund Escrow Now'}</span>
                  </button>
                </div>
              )}

              {selectedContract.stage === 'under_review' && selectedContract.myRole === 'client' && (
                <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-purple-500" />
                      {lang === 'VN' ? 'Sản phẩm cột mốc đã nộp - Chờ nghiệm thu' : 'Milestone submitted for review'}
                    </h4>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {lang === 'VN' 
                        ? 'Vui lòng kiểm tra mã nguồn hoặc file thiết kế đã nộp trước khi giải ngân.' 
                        : 'Review deliverable repository and approve milestone payout.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        const submittedM = selectedContract.milestones.find(m => m.status === 'submitted');
                        if (submittedM) handleApproveMilestone(selectedContract.id, submittedM.id);
                      }}
                      disabled={isProcessingAction}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                    >
                      {isProcessingAction ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{lang === 'VN' ? 'Nghiệm thu & Giải ngân' : 'Approve & Release Funds'}</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedContract.stage === 'completed' && (
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Award className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                        {lang === 'VN' ? 'Hợp đồng thông minh đã hoàn tất 100%' : 'Smart Contract Completed & Settled'}
                      </h4>
                      <p className="text-[11px] text-text-muted">
                        {lang === 'VN' 
                          ? `Chứng chỉ hoàn tất NFT: ${selectedContract.nftCertificateId || 'GENESIS-CERT-0941'}` 
                          : `NFT Proof-of-Work Certificate: ${selectedContract.nftCertificateId || 'GENESIS-CERT-0941'}`}
                      </p>
                    </div>
                  </div>

                  <span className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{lang === 'VN' ? 'Đã Mint On-Chain' : 'Minted On-Chain'}</span>
                  </span>
                </div>
              )}

              {selectedContract.stage === 'disputed' && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                      <Scale className="w-4 h-4 text-rose-500" />
                      {lang === 'VN' ? 'Trạng thái: Tranh chấp đang phân xử' : 'Status: Dispute in Arbitration'}
                    </h4>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      {selectedContract.disputeReason || (lang === 'VN' ? 'Đang được xem xét bởi hội đồng trọng tài Smart Escrow.' : 'Under review by arbitration panel.')}
                    </p>
                  </div>
                  {onNavigateToDisputes && (
                    <button
                      onClick={onNavigateToDisputes}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'VN' ? 'Xem Hồ sơ Tranh chấp' : 'View Dispute Case'}
                    </button>
                  )}
                </div>
              )}

              {/* ---------------- CONTRACT ESSENTIAL METADATA GRID ---------------- */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-bg-secondary/40 border border-border-primary/40 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-text-muted block mb-0.5">
                    {lang === 'VN' ? 'Tổng Ngân sách' : 'Total Budget'}
                  </span>
                  <span className="font-mono font-bold text-sm text-text-primary">
                    ${selectedContract.totalBudget.toLocaleString()} USDC
                  </span>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-text-muted block mb-0.5">
                    {lang === 'VN' ? 'Thời hạn hoàn thành' : 'Target Deadline'}
                  </span>
                  <span className="font-bold text-sm text-text-primary flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-text-muted" />
                    {selectedContract.deadline}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-text-muted block mb-0.5">
                    {lang === 'VN' ? 'Thời gian khiếu nại' : 'Dispute Timelock'}
                  </span>
                  <span className="font-bold text-sm text-text-primary">
                    {selectedContract.disputePeriodDays} {lang === 'VN' ? 'ngày bảo chứng' : 'days timelock'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-text-muted block mb-0.5">
                    {lang === 'VN' ? 'Địa chỉ Hợp đồng' : 'Contract Address'}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-xs text-brand-cobalt truncate max-w-[90px]">
                      {selectedContract.contractAddress}
                    </span>
                    <button
                      onClick={() => handleCopy(selectedContract.contractAddress)}
                      className="text-text-muted hover:text-brand-cobalt cursor-pointer p-0.5"
                      title="Copy Address"
                    >
                      {copiedAddress === selectedContract.contractAddress ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* ---------------- MILESTONE BREAKDOWN & SUBMISSION ---------------- */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-muted flex items-center gap-2">
                    <Briefcase className="w-3.5 h-3.5 text-brand-cobalt" />
                    {lang === 'VN' ? 'Phân rã Cột mốc & Giải ngân Escrow' : 'Milestone Schedule & Fund Release'}
                  </h3>
                  <span className="text-[11px] text-text-muted">
                    {lang === 'VN' ? 'Thanh toán tự động khi duyệt' : 'Automatic on-chain release'}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {selectedContract.milestones.map((milestone, idx) => (
                    <div
                      key={milestone.id}
                      className="p-3.5 rounded-2xl bg-bg-secondary/30 border border-border-primary/50 text-left space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                            milestone.status === 'approved'
                              ? 'bg-emerald-500 text-white'
                              : milestone.status === 'submitted'
                              ? 'bg-purple-500 text-white'
                              : milestone.status === 'in_progress'
                              ? 'bg-blue-500 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                          }`}>
                            {milestone.status === 'approved' ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                          </div>
                          <span className="text-xs font-bold text-text-primary">
                            {milestone.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-text-primary">
                            ${milestone.amount.toLocaleString()} USDC
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-100 dark:bg-slate-800 text-text-muted">
                            {milestone.percentage}%
                          </span>
                        </div>
                      </div>

                      {/* Milestone Notes or Deliverables if any */}
                      {milestone.deliverableUrl && (
                        <div className="p-2 rounded-xl bg-white dark:bg-[#121824] border border-border-primary/40 text-[11px] flex items-center justify-between gap-2">
                          <div className="truncate">
                            <span className="text-text-muted mr-1">{lang === 'VN' ? 'Link nộp:' : 'Deliverable:'}</span>
                            <a 
                              href={milestone.deliverableUrl} 
                              target="_blank" 
                              rel="noreferrer"
                              className="text-brand-cobalt hover:underline font-mono"
                            >
                              {milestone.deliverableUrl}
                            </a>
                            {milestone.deliverableNotes && (
                              <p className="text-text-muted mt-0.5 italic">&quot;{milestone.deliverableNotes}&quot;</p>
                            )}
                          </div>

                          <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase whitespace-nowrap ${
                            milestone.status === 'approved' 
                              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400' 
                              : 'bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400'
                          }`}>
                            {milestone.status === 'approved' 
                              ? (lang === 'VN' ? 'Đã duyệt' : 'Approved') 
                              : (lang === 'VN' ? 'Đã nộp' : 'Submitted')}
                          </span>
                        </div>
                      )}

                      {/* Freelancer Action: Submit this milestone */}
                      {milestone.status === 'in_progress' && selectedContract.myRole === 'freelancer' && (
                        <div className="pt-1">
                          {submissionMilestoneId === milestone.id ? (
                            <div className="p-3 rounded-xl bg-white dark:bg-[#121824] border border-brand-cobalt/40 space-y-2 mt-2">
                              <span className="text-xs font-bold text-text-primary block">
                                {lang === 'VN' ? 'Gửi sản phẩm Cột mốc' : 'Submit Milestone Deliverable'}
                              </span>
                              <input
                                type="url"
                                value={submissionUrl}
                                onChange={(e) => setSubmissionUrl(e.target.value)}
                                placeholder={lang === 'VN' ? 'Nhập link GitHub / Figma / IPFS...' : 'Enter GitHub repo, Figma, or IPFS link...'}
                                className="w-full px-3 py-1.5 rounded-lg text-xs bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-cobalt"
                              />
                              <textarea
                                value={submissionNotes}
                                onChange={(e) => setSubmissionNotes(e.target.value)}
                                rows={2}
                                placeholder={lang === 'VN' ? 'Ghi chú bàn giao nghiệm thu...' : 'Deliverable description or notes...'}
                                className="w-full px-3 py-1.5 rounded-lg text-xs bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-cobalt"
                              />
                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setSubmissionMilestoneId(null)}
                                  className="px-3 py-1 text-xs font-bold text-text-muted hover:text-text-primary"
                                >
                                  {lang === 'VN' ? 'Hủy' : 'Cancel'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSubmitMilestone(selectedContract.id, milestone.id)}
                                  disabled={!submissionUrl.trim() || isProcessingAction}
                                  className="px-3.5 py-1 rounded-lg bg-brand-cobalt text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{lang === 'VN' ? 'Gửi duyệt' : 'Submit for Review'}</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              onClick={() => setSubmissionMilestoneId(milestone.id)}
                              className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-brand-cobalt text-xs font-bold hover:bg-blue-100 transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <Send className="w-3 h-3" />
                              <span>{lang === 'VN' ? 'Nộp sản phẩm cột mốc này' : 'Submit Deliverable for this Milestone'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* ---------------- ON-CHAIN AUDIT TRAIL / EVENTS TIMELINE ---------------- */}
              <div className="space-y-3 pt-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-muted flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-cobalt" />
                  {lang === 'VN' ? 'Nhật ký On-Chain & Lịch sử Giao dịch' : 'On-Chain Audit Trail & Events'}
                </h3>

                <div className="space-y-2 border-l-2 border-slate-200 dark:border-slate-800 ml-2 pl-4 py-1">
                  {selectedContract.onChainEvents.map((evt, i) => (
                    <div key={i} className="relative text-xs space-y-0.5">
                      {/* Node circle */}
                      <div className="w-2.5 h-2.5 rounded-full bg-brand-cobalt absolute -left-[21px] top-1 ring-4 ring-white dark:ring-[#121824]" />
                      
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-text-primary">{evt.label}</span>
                        <span className="text-[10px] text-text-muted font-mono">{evt.timestamp}</span>
                      </div>

                      <div className="flex items-center gap-3 text-[10px] text-text-muted font-mono">
                        <span className="truncate max-w-[180px]">Tx: {evt.txHash}</span>
                        <span>By: {evt.by}</span>
                        <a
                          href={`https://etherscan.io/tx/${evt.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-brand-cobalt hover:underline flex items-center gap-0.5"
                        >
                          <span>Etherscan</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-text-muted">
              {lang === 'VN' ? 'Vui lòng chọn một hợp đồng để kiểm tra' : 'Please select a contract to inspect'}
            </div>
          )}
        </div>
      </div>

      {/* ---------------- CREATE / INITIATE NEW SMART CONTRACT MODAL ---------------- */}
      <AnimatePresence>
        {isDeployModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-white dark:bg-[#121824] rounded-3xl border border-border-primary shadow-2xl p-6 sm:p-8 text-left space-y-5 overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between border-b border-border-primary/40 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold font-heading text-text-primary">
                      {lang === 'VN' ? 'Khởi tạo Hợp đồng Smart Contract Mới' : 'Initiate New Smart Contract'}
                    </h3>
                    <p className="text-xs text-text-muted">
                      {lang === 'VN' ? 'Tự động tạo mã Solidity & cơ chế Escrow bảo chứng 100%' : 'Automatic Solidity generation with 100% Escrow security'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsDeployModalOpen(false)}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateContract} className="space-y-4 text-xs">
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {lang === 'VN' ? 'Tiêu đề Hợp đồng / Dự án' : 'Contract Title / Scope'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={lang === 'VN' ? 'VD: Phát triển Smart Contract NFT Staking...' : 'e.g. NFT Staking Smart Contract Development...'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-text-primary block mb-1">
                      {lang === 'VN' ? 'Lĩnh vực Chuyên môn' : 'Category'}
                    </label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                    >
                      <option value="Web3 & Smart Contract">Web3 & Smart Contract</option>
                      <option value="UI/UX & AI Frontend">UI/UX & AI Frontend</option>
                      <option value="Mobile & Security">Mobile & Security</option>
                      <option value="Design & 3D Animation">Design & 3D Animation</option>
                      <option value="Security & Auditing">Security & Auditing</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-text-primary block mb-1">
                      {lang === 'VN' ? 'Mạng Blockchain triển khai' : 'Blockchain Network'}
                    </label>
                    <select
                      value={newNetwork}
                      onChange={(e) => setNewNetwork(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                    >
                      <option value="Arbitrum One">Arbitrum One (Phí gas cực thấp)</option>
                      <option value="Polygon POS">Polygon POS</option>
                      <option value="Ethereum Mainnet">Ethereum Mainnet</option>
                      <option value="Ethereum Sepolia">Ethereum Sepolia (Testnet)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-text-primary block mb-1">
                      {lang === 'VN' ? 'Ngân sách Ký quỹ (USDC)' : 'Escrow Budget (USDC)'}
                    </label>
                    <input
                      type="number"
                      required
                      value={newBudget}
                      onChange={(e) => setNewBudget(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary font-mono font-bold focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-text-primary block mb-1">
                      {lang === 'VN' ? 'Hạn hoàn thành (Deadline)' : 'Target Deadline'}
                    </label>
                    <input
                      type="text"
                      value={newDeadline}
                      onChange={(e) => setNewDeadline(e.target.value)}
                      placeholder="30/06/2025"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {lang === 'VN' ? 'Địa chỉ Ví Đối tác (Freelancer / Client)' : 'Counterparty Wallet Address'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newCounterparty}
                    onChange={(e) => setNewCounterparty(e.target.value)}
                    placeholder="0x..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary font-mono focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                  />
                </div>

                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {lang === 'VN' ? 'Điều khoản & Tiêu chí Nghiệm thu' : 'Terms & Acceptance Criteria'}
                  </label>
                  <textarea
                    rows={3}
                    value={newTerms}
                    onChange={(e) => setNewTerms(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-cobalt/30"
                  />
                </div>

                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-700 dark:text-blue-300 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'VN' 
                      ? 'Hợp đồng thông minh sẽ tự động khóa ngân sách vào hợp đồng bảo chứng Escrow khi ký kết. Tiền chỉ được giải ngân khi bạn phê duyệt cột mốc.' 
                      : 'Funds will be securely locked in on-chain multi-sig escrow upon deployment. Payouts occur only after your milestone approval.'}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsDeployModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-text-muted hover:text-text-primary"
                  >
                    {lang === 'VN' ? 'Hủy bỏ' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white text-xs font-bold shadow-md shadow-brand-cobalt/20 cursor-pointer active:scale-95"
                  >
                    {lang === 'VN' ? 'Tạo & Khởi tạo On-Chain' : 'Deploy & Initiate On-Chain'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
