"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  BookOpen, 
  Terminal, 
  Key, 
  GitMerge, 
  ShieldAlert, 
  FileText, 
  Code, 
  Copy, 
  Check, 
  ChevronDown, 
  Search, 
  ArrowLeft, 
  HelpCircle, 
  Users, 
  Lock, 
  Award,
  Book,
  Activity,
  Globe,
  Settings,
  Flame,
  ExternalLink,
  Moon,
  Sun,
  X
} from 'lucide-react';
import { LogoSVG } from '../shared/LogoSVG';

interface DocsViewProps {
  lang: 'VN' | 'EN';
  setLang: (lang: 'VN' | 'EN') => void;
  onBack: () => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
}

interface DocArticle {
  id: string;
  category: string;
  titleVN: string;
  titleEN: string;
  subVN: string;
  subEN: string;
  icon: React.ComponentType<{ className?: string }>;
  content: {
    sectionTitleVN: string;
    sectionTitleEN: string;
    paragraphsVN: string[];
    paragraphsEN: string[];
    codeBlock?: {
      language: string;
      code: string;
    };
    bulletPointsVN?: string[];
    bulletPointsEN?: string[];
  }[];
}

export default function DocsView({ lang, setLang, onBack, theme, setTheme }: DocsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeArticleId, setActiveArticleId] = useState('overview');
  const [activeCategoryId, setActiveCategoryId] = useState('intro');
  const [copiedText, setCopiedText] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isDocsSearchFocused, setIsDocsSearchFocused] = useState(false);
  const docsSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileDocsSearchInputRef = useRef<HTMLInputElement>(null);
  const docsSearchContainerRef = useRef<HTMLDivElement>(null);
  const mobileDocsSearchContainerRef = useRef<HTMLDivElement>(null);
  const mobileDocsSearchBtnRef = useRef<HTMLButtonElement>(null);

  // Global shortcut (Cmd+K / Ctrl+K & ESC) for docs search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsDocsSearchFocused((prev) => {
          if (!prev) {
            setTimeout(() => {
              if (window.innerWidth >= 768) {
                docsSearchInputRef.current?.focus();
              } else {
                mobileDocsSearchInputRef.current?.focus();
              }
            }, 50);
          }
          return !prev;
        });
      }
      if (e.key === 'Escape') {
        setIsDocsSearchFocused(false);
        docsSearchInputRef.current?.blur();
        mobileDocsSearchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close search when clicking outside search container or on backdrop
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      // If user tapped the mobile toggle button in the header, let button's onClick handle the toggle
      if (mobileDocsSearchBtnRef.current && mobileDocsSearchBtnRef.current.contains(target)) {
        return;
      }
      const insideDesktop = docsSearchContainerRef.current && docsSearchContainerRef.current.contains(target);
      const insideMobile = mobileDocsSearchContainerRef.current && mobileDocsSearchContainerRef.current.contains(target);

      if (!insideDesktop && !insideMobile) {
        setIsDocsSearchFocused(false);
      }
    };

    if (isDocsSearchFocused) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isDocsSearchFocused]);

  // Expanded categories state
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    intro: true,
    getting_started: true,
    ai_matching: false,
    escrow: false,
    guides: false,
    dev: false,
    faq: false,
  });

  const toggleCategory = (catId: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const handleSelectDocArticle = (artId: string, categoryId?: string) => {
    setActiveArticleId(artId);
    if (categoryId) {
      setActiveCategoryId(categoryId);
      setExpandedCategories(prev => ({ ...prev, [categoryId]: true }));
    }
    setIsDocsSearchFocused(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const docStructure = [
    {
      id: 'intro',
      titleVN: 'Giới thiệu chung',
      titleEN: 'Introduction',
      icon: BookOpen,
      articles: [
        { id: 'overview', titleVN: 'Tổng quan Prova', titleEN: 'Prova Overview' },
        { id: 'philosophy', titleVN: 'Triết lý sản phẩm', titleEN: 'Product Philosophy' },
        { id: 'why_web3', titleVN: 'Tại sao chọn Web3 Freelance?', titleEN: 'Why Web3 Freelance?' }
      ]
    },
    {
      id: 'getting_started',
      titleVN: 'Bắt đầu sử dụng',
      titleEN: 'Getting Started',
      icon: Flame,
      articles: [
        { id: 'access', titleVN: 'Cách truy cập và điều hướng', titleEN: 'Access & Navigation' },
        { id: 'account_setup', titleVN: 'Thiết lập tài khoản', titleEN: 'Account Setup' },
        { id: 'connect_wallet', titleVN: 'Liên kết ví điện tử', titleEN: 'Connecting Wallet' },
        { id: 'app_flow', titleVN: 'Quy trình giao dịch mẫu', titleEN: 'Core Transaction Flow' }
      ]
    },
    {
      id: 'ai_matching',
      titleVN: 'Hệ thống đối sánh dự án',
      titleEN: 'Matching Engine',
      icon: GitMerge,
      articles: [
        { id: 'matching_logic', titleVN: 'Thuật toán đối sánh ngữ nghĩa', titleEN: 'Semantic Matching Logic' },
        { id: 'fairness', titleVN: 'Đảm bảo sự minh bạch', titleEN: 'Unbiased Fairness & SLA' }
      ]
    },
    {
      id: 'escrow',
      titleVN: 'Ký quỹ Smart Contract',
      titleEN: 'Escrow Smart Contract',
      icon: Lock,
      articles: [
        { id: 'lifecycle', titleVN: 'Chu kỳ ký quỹ Escrow', titleEN: 'Escrow Lifecycle States' },
        { id: 'security', titleVN: 'Độ an toàn mật mã học', titleEN: 'Cryptographic Security & Audits' },
        { id: 'dispute', titleVN: 'Xử lý kháng nghị & Trọng tài', titleEN: 'Disputes & Arbitrations' },
        { id: 'nft_ownership', titleVN: 'Đúc NFT bản quyền số', titleEN: 'Ownership NFT Minting' }
      ]
    },
    {
      id: 'guides',
      titleVN: 'Cẩm nang người dùng',
      titleEN: 'User Handbooks',
      icon: Users,
      articles: [
        { id: 'freelancer_guide', titleVN: 'Hướng dẫn cho Freelancer', titleEN: 'Freelancer Playbook' },
        { id: 'buyer_guide', titleVN: 'Hướng dẫn cho Startup/Buyer', titleEN: 'Buyer & Startup Playbook' },
        { id: 'dao_seats', titleVN: 'Sử dụng cho Workspace và DAO', titleEN: 'Workspace & Corporate DAOs' }
      ]
    },
    {
      id: 'dev',
      titleVN: 'Tài liệu cho Nhà phát triển',
      titleEN: 'Developer Portal',
      icon: Code,
      articles: [
        { id: 'api_overview', titleVN: 'Tổng quan API kết nối', titleEN: 'API Integration Overview' },
        { id: 'eip712_auth', titleVN: 'Chữ ký EIP-712 & Xác thực', titleEN: 'EIP-712 Auth & Signatures' },
        { id: 'addresses', titleVN: 'Địa chỉ Smart Contract', titleEN: 'Smart Contract Registries' },
        { id: 'code_examples', titleVN: 'Ví dụ lập trình mẫu', titleEN: 'Programmatic Code Examples' }
      ]
    },
    {
      id: 'faq',
      titleVN: 'Hỏi đáp & Xử lý sự cố',
      titleEN: 'FAQ & Troubleshooting',
      icon: HelpCircle,
      articles: [
        { id: 'troubleshoot', titleVN: 'Các vấn đề phổ biến nhất', titleEN: 'Frequently Answered Questions' }
      ]
    }
  ];

  const docArticles: DocArticle[] = useMemo(() => [
    {
      id: 'overview',
      category: 'intro',
      titleVN: 'Tổng quan về nền tảng Prova',
      titleEN: 'Prova Platform Overview',
      subVN: 'Tìm hiểu về hạ tầng kết nối tài năng kỹ thuật số hàng đầu thông qua Smart Contract và AI Matching.',
      subEN: 'Discover the advanced non-custodial software designed for secure web3 freelancing.',
      icon: BookOpen,
      content: [
        {
          sectionTitleVN: 'Khởi nguyên và Tầm nhìn',
          sectionTitleEN: 'Origin & Core Vision',
          paragraphsVN: [
            'Prova là giải pháp trung gian giao dịch tài sản số và dịch vụ freelance thế hệ mới. Nền tảng được thiết kế với mục tiêu kiến tạo một môi trường không cần niềm tin trước (trustless), nơi mà quyền lợi của cả Lập trình viên (Freelancer) và Doanh nghiệp (Buyer) được bảo chứng tuyệt đối bằng mật mã học và hợp đồng thông minh thay vì những lời hứa hẹn suông.',
            'Bằng cách kết hợp giữa Ký quỹ phi tập trung (Escrow Smart Contract), Đánh giá năng lực mã nguồn bằng AI (Semantic Candidate Scoring) và Đúc chứng chỉ quyền sở hữu vĩnh viễn (ERC-721 NFT), Prova loại bỏ 100% rủi ro lừa đảo thanh toán hoặc không bàn giao đúng cam kết.'
          ],
          paragraphsEN: [
            'Prova is a next-generation decentralized marketplace and escrow layer for freelance digital goods and software development. Built with a focus on trustless transparency, the platform safeguards both creators and employers using cryptographic state-machines rather than standard legal promises.',
            'By linking decentralized smart contracts, AI-powered developer code vector matching, and non-fungible proof of copyright ownership (ERC-721 tokenization), Prova removes payment default risks and intellectual property leaks.'
          ]
        },
        {
          sectionTitleVN: 'Các thành phần cốt lõi của hệ sinh thái',
          sectionTitleEN: 'Core Ecosystem Coordinates',
          paragraphsVN: [
            'Hệ sinh thái Prova vận hành dựa trên ba trụ cột kỹ thuật chính, hoạt động đồng bộ:',
          ],
          paragraphsEN: [
            'The Prova system is constructed around three highly robust engineering facets:',
          ],
          bulletPointsVN: [
            'Hợp đồng Ký quỹ Độc lập (Non-custodial Escrow): Tiền chuyển khoản (bằng stablecoin USDC, USDT hoặc VNĐ quy đổi) được khóa an toàn bên trong hợp đồng thông minh cho đến khi mọi tiêu chuẩn bàn giao được thông qua.',
            'Hệ thống AI Đánh giá: Đối khớp tự động dựa trên độ tương đồng ngữ nghĩa (Semantic Similarity Index), đánh giá khách quan hồ sơ năng lực thực tế của lập trình viên thay vì điểm số ảo.',
            'Chứng nhận Quyền Sở hữu NFT: Mỗi khi dự án hoàn thành, toàn bộ mã nguồn hoặc thiết kế được đóng gói băm SHA-256 đưa lên IPFS và đúc thành một NFT bản quyền cấp thẳng cho người mua.'
          ],
          bulletPointsEN: [
            'Autonomous Smart Escrow: Payment assets (USDC, USDT, or localized fiat values) are locked securely inside non-custodial smart contracts, un-releasable without digital delivery acceptance.',
            'Semantic AI Broker: Intelligent indexing that parses high-resolution developer profiles, matching requirements with past code structures, preventing candidate fraud.',
            'Decentralized NFT Certification: Deliverables are hashed via SHA-256, permanently published to IPFS, and represented by an ERC-721 proof of possession sent directly to the employer.'
          ]
        }
      ]
    },
    {
      id: 'philosophy',
      category: 'intro',
      titleVN: 'Triết lý sản phẩm Prova',
      titleEN: 'Prova Product Philosophy',
      subVN: 'Lấy mật mã làm niềm tin, lấy AI làm thước đo chất lượng khách quan.',
      subEN: 'Relying on code as truth, and leveraging semantic intelligence as an objective filter.',
      icon: Book,
      content: [
        {
          sectionTitleVN: 'Quy tắc Không Tin Tưởng (Zero-Trust Logic)',
          sectionTitleEN: 'Zero-Trust Operations Architecture',
          paragraphsVN: [
            'Trong thị trường phát triển phần mềm truyền thống, rủi ro luôn thuộc về bên yếu thế: freelancer sợ bị bùng tiền sau khi gửi file, còn buyer sợ chuyển tiền cọc xong lập trình viên biến mất hoặc bàn giao code lỗi, kém chất lượng.',
            'Triết lý của chúng tôi rất đơn giản: Không tin tưởng bất kỳ ai - Hãy tin tưởng vào Smart Contract (Trust the Code). Mọi tiến trình từ thanh toán, bàn giao đến phân xử tranh chấp đều được viết sẵn trên blockchain Arbitrum hoặc Avalanche và tự động thực thi tùy theo các điều kiện được mã hóa rõ ràng.'
          ],
          paragraphsEN: [
            'Traditional freelance platforms are plagued with asymmetric risks: freelancers fear contract defaults after sending source bundles, while startup buyers worry developers will vanish with downpayments or provide broken layouts.',
            'Our fundamental design principle is: Trust the Code. Every single action—from locking budget, submitting metadata packets, resolving milestone splits, to initiating refunds—is predetermined in smart contracts, compiled, and executed automatically under public validator oversight.'
          ]
        },
        {
          sectionTitleVN: 'Bảo vệ giá trị lao động chất lượng cao',
          sectionTitleEN: 'Empowering Quality Deliverables',
          paragraphsVN: [
            'Chúng tôi không hướng tới việc xây dựng một chợ giá rẻ, phá giá sức lao động. AI Matching của Prova trân trọng kỹ năng thật sự, định giá tài sản số đúng với giá trị trí tuệ của người Việt Nam trên thị trường quốc tế.'
          ],
          paragraphsEN: [
            'We do not aim to build a race-to-the-bottom freelancing directory. Prova AI models prioritize true engineering skill and fair pay, ensuring developers are rewarded proportionately for specialized web3 development.'
          ]
        }
      ]
    },
    {
      id: 'why_web3',
      category: 'intro',
      titleVN: 'Tại sao lại là Web3 Digital Assets?',
      titleEN: 'Why Web3 Digital Assets Platform?',
      subVN: 'So sánh lợi thế vượt trội của giải pháp phi tập trung so với các nền tảng Web2 truyền thống.',
      subEN: 'Comparing the superior efficiency of non-custodial networks compared to legacy Web2 systems.',
      icon: Globe,
      content: [
        {
          sectionTitleVN: 'Rào cản của nền tảng Web2 truyền thống',
          sectionTitleEN: 'The Friction points of Web2 Platforms',
          paragraphsVN: [
            'Các nền tảng trung gia Web2 (Upwork, Fiverr) đang thu phí cắt cổ (lên đến 10% - 20% mỗi giao dịch), giữ tiền của lập trình viên hàng tuần liền, và quy trình phân giải tranh chấp cực kỳ quan liêu, thường ưu tiên dòng tiền lớn của doanh nghiệp một cách thiếu công bằng.',
            'Với Prova, phí vận hành tối đa chỉ ở mức cực thấp (chỉ từ 1% - 2%) để tài trợ phí duy trì mạng lưới. Tiền của bạn không nằm trong ví của một công ty mẹ, mà lưu trữ cô lập ở smart contract độc lập.'
          ],
          paragraphsEN: [
            'Traditional freelance websites extract immense commissions (up to 20%), enforce arbitrary multi-week holding periods on withdrawal, and run opaque dispute resolution systems that favor legacy corporate capital.',
            'On Prova, transaction overhead is compressed to a mere 1% - 2% necessary to power gas consumption. Funds are held in isolated vaults, fully automated and transparent.'
          ]
        },
        {
          sectionTitleVN: 'Bảng so sánh chi tiết quyền lợi',
          sectionTitleEN: 'Feature Comparison Matrix',
          paragraphsVN: [
            'Dưới đây là so sánh trực quan:',
          ],
          paragraphsEN: [
            'Here is a direct head-to-head comparison:'
          ],
          bulletPointsVN: [
            'Phí trung gian: Web2 Platform (10% - 20%) vs Prova Web3 (1% - 2%)',
            'Tốc độ thanh toán: Web2 (Khóa ví 7-14 ngày) vs Prova (Tức thời on-chain khi buyer duyệt)',
            'Quyền sở hữu file: Web2 (Tranh chấp bản quyền mập mờ) vs Prova (NFT bảo chứng tác giả vĩnh viễn trên IPFS)',
            'Tính chất sở hữu tài chính: Web2 (Giam tiền tập trung) vs Prova (Ví Non-custodial bảo mật tuyệt đối)'
          ],
          bulletPointsEN: [
            'Platform Overhead: Legacy Web2 (10% - 20%) vs Prova Smart Contract (1% - 2%)',
            'Payout Velocity: Legacy Web2 (7 to 14 days delay) vs Prova (Instant network clearance)',
            'Copyright Safety: Legacy Web2 (Vague legal templates) vs Prova (Verifiable on-chain IPFS + ERC-721 proof)',
            'Liquidity Protection: Legacy Web2 (Custodial bank holding) vs Prova (Autonomous smart contract vault)'
          ]
        }
      ]
    },
    {
      id: 'access',
      category: 'getting_started',
      titleVN: 'Cách Truy Cập và Điều Hướng Trang Tài Liệu',
      titleEN: 'Access & Documentation Navigation',
      subVN: 'Hướng dẫn liên kết độc lập, lưu giữ định danh thương hiệu và quay về trang chủ nhanh chóng.',
      subEN: 'Understand how the documentation layer is mapped and linked from the core landing application.',
      icon: ExternalLink,
      content: [
        {
          sectionTitleVN: 'Truy cập thông qua liên kết chuyển hướng độc lập',
          sectionTitleEN: 'Routing to the Independent Docs Path',
          paragraphsVN: [
            'Trang Tài liệu (Docs) được phân bổ hoạt động hoàn toàn độc lập với luồng thao tác dự án hằng ngày của Dashboard tài khoản, giúp nhà phát triển dễ dàng tra cứu mà không cần đăng nhập ví hầm hố hay thao tác bất kỳ giao dịch ký quỹ nào.',
            'Bạn có thể truy cập trực tiếp từ nút "Tài liệu" hoặc "Docs" đặt tại thanh tiêu đề (Header) của website chính. Docs bảo toàn hoàn chỉnh nhận diện thương hiệu với phông chữ cao cấp và bảng phối màu Slate-Cobalt đặc quyền.'
          ],
          paragraphsEN: [
            'The Docs layer is completely independent of the logged-in dashboard workflow, letting developers lookup APIs and integration patterns with no upfront smart contract locks or gas spending.',
            'You can access it directly via the "Tài liệu" or "Docs" button on the main website Header. The Docs page preserves the brand identity with high-end typography and Slate-Cobalt color schemes.'
          ]
        }
      ]
    },
    {
      id: 'profile',
      category: 'getting_started',
      titleVN: 'Thiết Lập Hồ Sơ Độc Lập (Profile Setup)',
      titleEN: 'User Profile Setup',
      subVN: 'Cách đăng ký hồ sơ Freelancer chuyên nghiệp hoặc đăng tải yêu cầu dự án/công việc.',
      subEN: 'Learn how to generate and verify your identity as either a software Creator or a Client.',
      icon: Settings,
      content: [
        {
          sectionTitleVN: 'Quy trình cho nhà phát triển (Freelancer / Creator)',
          sectionTitleEN: 'Creator Profiles Configuration',
          paragraphsVN: [
            'Để bắt đầu hiển thị trên bảng xếp hạng và tham gia thuật toán ghép cặp AI của Prova, lập trình viên cần:',
            '1. Tạo hồ sơ cá nhân bằng cách khai báo kỹ năng cốt lõi (Solidity, TypeScript, Web3 UI, Rust, Figma).',
            '2. Đồng bộ hóa với GitHub cá nhân gần nhất hoặc tải lên tệp zip chứa các đoạn code chất lượng (Proof of Work) để AI tiến hành lập chỉ mục dữ liệu ngữ nghĩa.'
          ],
          paragraphsEN: [
            'To achieve high rankings and qualify for smart contract matches, developers need to:',
            '1. Register a profile specifying key programming competencies (Solidity, Next.js, Rust, Auditing).',
            '2. Authenticate their GitHub repository footprints or upload select zip packages representing their actual "Proofs of Work" for our vector indexing model.'
          ]
        },
        {
          sectionTitleVN: 'Yêu cầu dự án / công việc từ phía khách hàng (Client / Buyer)',
          sectionTitleEN: 'Client Job & Project Configuration',
          paragraphsVN: [
            'Khách hàng (Client/Buyer) cần chuẩn bị đầy đủ mô tả công việc/dự án bao gồm: Phạm vi bàn giao (Scope), Ngân sách ký quỹ ước tính bằng coin, và các ràng buộc về lịch sử hoạt động để AI tự lọc hồ sơ.'
          ],
          paragraphsEN: [
            'Client buyers must prepare comprehensive job milestone criteria outlining deliverables, maximum stablecoin allocations, and preferred candidate trust limits.'
          ]
        }
      ]
    },
    {
      id: 'connect_wallet',
      category: 'getting_started',
      titleVN: 'Liên kết ví điện tử (Web3 Wallet Connect)',
      titleEN: 'Web3 Wallet Connectivity',
      subVN: 'Hướng dẫn cài đặt, kết nối và quản lý ví an toàn với các mạng blockchain được hỗ trợ.',
      subEN: 'Complete guide to security setup, gas requirements, and linking decentralized non-custodial wallets.',
      icon: Key,
      content: [
        {
          sectionTitleVN: 'Các ví điện tử được hỗ trợ chính thức',
          sectionTitleEN: 'Supported Non-Custodial Wallets',
          paragraphsVN: [
            'Prova hoàn toàn tương thích với chuẩn ví EVM phổ biến thông qua bộ thư viện hợp nhất. Bạn có thể sử dụng:',
            '- MetaMask: Tiêu chuẩn vàng cho người dùng máy tính.',
            '- Rabby Wallet: Đề xuất khuyên dùng vì khả năng mô phỏng giao dịch (Transaction Preview) cực tốt và an toàn.',
            '- Coinbase Wallet & WalletConnect: Giải pháp tuyệt đối cho người dùng di động.'
          ],
          paragraphsEN: [
            'Prova maps directly into industry-standard EVM wallets using unified providers. Supported clients include:',
            '- MetaMask: The gold standard browser extension.',
            '- Rabby Wallet: Highly recommended due to integrated Transaction Simulations and visual warning structures.',
            '- Coinbase Wallet & WalletConnect: Complete compatibility for secure phone logins.'
          ]
        },
        {
          sectionTitleVN: 'Phí mạng lưới (Gas Fee) và các chain được tích hợp',
          sectionTitleEN: 'Network Feeds & Active Blockchains',
          paragraphsVN: [
            'Để tiết kiệm chi phí cho cộng đồng lập trình viên Việt Nam, Prova ưu tiên tích hợp trên các lớp mạng có tốc độ cao và phí gas cực rẻ:',
            '1. Arbitrum One: Phí giao dịch chỉ ~0.01$ một lệnh khóa quỹ.',
            '2. Avalanche C-Chain: Đảm bảo đúc chứng chỉ NFT bản quyền tức thì, độ tin cậy tuyệt đối.',
            '3. Polygon PoS & Kroma L2: Mở rộng thanh khoản dồi dào.'
          ],
          paragraphsEN: [
            'To minimize overhead for developers, Prova integrates clean, low-latency blockchains with negligible transaction fees:',
            '1. Arbitrum One: Sub-cent execution costs (~$0.01 per lock request).',
            '2. Avalanche C-Chain: Ideal for immediate and secure NFT copyright tokenization.',
            '3. Polygon PoS: Deep stablecoin liquidity.'
          ]
        }
      ]
    },
    {
      id: 'app_flow',
      category: 'getting_started',
      titleVN: 'Quy trình Giao dịch & Ký quỹ mẫu',
      titleEN: 'Core Milestone Transaction Flow',
      subVN: 'Mô hình 4 bước từ khi đăng dự án cho đến khi tiền được chuyển và NFT được trao tay.',
      subEN: 'Step-by-step transaction walkthrough mapping deposits, AI audit checks, and final settlement.',
      icon: Activity,
      content: [
        {
          sectionTitleVN: 'Kịch bản giao dịch lý tưởng (Happy Path)',
          sectionTitleEN: 'Standard Milestone Framework',
          paragraphsVN: [
            'Vận hành chuẩn của một giao dịch trên Prova diễn ra như sau:',
            'Bước 1: Hai bên thống nhất công việc. Người mua tiến hành Khoá tiền (Escrow Lock) vào Smart Contract. Tiền được lưu trữ độc lập trên blockchain, không bên nào tự ý rút ra được nếu chưa đạt điều kiện rẽ nhánh.',
            'Bước 2: Lập trình viên thiết kế, code sản phẩm và thực hiện lệnh "Bàn giao" (Deliver). Code được lưu dưới dạng băm SHA-256 an toàn trên mạng IPFS phi tập trung.',
            'Bước 3: AI Matching kiểm tra cơ bản chất lượng code và trùng khớp thông số bàn giao, phát tín hiệu đạt yêu cầu cho người mua.',
            'Bước 4: Người mua đồng ý phê duyệt -> Hợp đồng tự động giải ngân USDC sang ví Freelancer, đồng thời đúc một NFT quyền sở hữu chuyển tiếp thẳng vào ví của Buyer.'
          ],
          paragraphsEN: [
            'A standard transaction flow utilizes pre-agreed smart-contract phases:',
            'Phase 1 - Escrow Lock: Candidate accepts task details, and the Buyer lock-deposits the stablecoin milestones or VND equivalent rate directly into the neutral smart contract.',
            'Phase 2 - Deliver Proposal: Freelancer builds the asset, compiles, and registers a cryptographically signed file bundle via decentralized IPFS servers.',
            'Phase 3 - AI Verification: AI models verify source code footprint matching contractual specifications to validate basic code performance.',
            'Phase 4 - Automatic Release: Buyer confirms work delivery. Funds release instantly from the smart authority to the freelancer wallet while a perpetual copyright NFT is minted for the employer.'
          ]
        }
      ]
    },
    {
      id: 'matching_logic',
      category: 'ai_matching',
      titleVN: 'Thuật toán tìm kiếm & Ghép cặp ngữ nghĩa',
      titleEN: 'Semantic Vector Matching System',
      subVN: 'Hiểu chiều sâu khoa học giúp kết nối chính xác yêu cầu dự án / công việc với mã nguồn thực tế.',
      subEN: 'Technical overview of how semantic models map employers directly to verified skill sets.',
      icon: GitMerge,
      content: [
        {
          sectionTitleVN: 'Vượt xa phương pháp tìm kiếm từ khóa thông thường',
          sectionTitleEN: 'Beyond basic keyword string matches',
          paragraphsVN: [
            'Các nền tảng cũ thường khớp nối freelancer qua việc lạm dụng nhồi nhét từ khóa (SEO spam). Prova sử dụng cơ chế nhúng mã nguồn sâu (Semantic Source Embedding using Transformer Models).',
            'Mô hình xử lý ngôn ngữ tự nhiên phân tích cấu trúc mã nguồn thực tế, tệp tin thiết kế, cấu trúc logic hợp đồng thông minh mà freelancer từng viết để so sánh trực tiếp với mô tả công việc (Job Spec) của người thuê.'
          ],
          paragraphsEN: [
            'Legacy directories connect profiles by simple, easily-manipulated text labels. Prova implements an advanced AI pipeline utilizing semantic source and documentation embeddings.',
            'These LLMs evaluate the syntactic structures, coding habits, Solidity architectures, or Figma configurations in verified portfolio archives to calculate factual overlap with the project spec.'
          ]
        },
        {
          sectionTitleVN: 'Chỉ số tương đồng Vector (Cosine Similarity Score)',
          sectionTitleEN: 'Calculating the Cosine Similarity Metric',
          paragraphsVN: [
            'Hệ thống chuyển đổi dữ liệu thành các vector toán học đa chiều. Khi điểm số Cosine Similarity vượt ngưỡng 0.78, AI sẽ đưa hồ sơ đó vào luồng Ưu tiên Ghép cặp (VIP Recommended Suite), tiết kiệm hàng chục giờ phỏng vấn và trao đổi công việc.'
          ],
          paragraphsEN: [
            'Task specifications are converted to multi-dimensional vector inputs. When the Cosine Similarity exceeds a mathematical threshold of 0.78, candidates are instantly highlighted for VIP selection.'
          ]
        }
      ]
    },
    {
      id: 'fairness',
      category: 'ai_matching',
      titleVN: 'Đảm bảo sự khách quan và SLA',
      titleEN: 'Unbiased Algorithms & SLA Metrics',
      subVN: 'Tính trung thực của AI và cam kết đáp ứng tốc độ phản hồi tối ưu cho mọi người dùng.',
      subEN: 'Ensuring fair, decentralized review streams free from artificial platform biases.',
      icon: ShieldAlert,
      content: [
        {
          sectionTitleVN: 'Cam kết Chống Gian Lận (Anti-Slop & Anti-Bias)',
          sectionTitleEN: 'Eliminating Algorithmic Biases',
          paragraphsVN: [
            'Để bảo vệ các bạn sinh viên tài năng và lập trình viên Việt Nam mới khởi nghiệp, hệ thống ghép cặp AI hoàn toàn loại bỏ các yếu tố can thiệp thương mại. Không có vị trí "Mua quảng cáo" hay tài trợ tài chính để đẩy hồ sơ lên đầu.',
            'Mọi điểm số đều dựa trên dữ liệu thật, gồm: Số dự án Đã bàn giao thành công, phản hồi đánh giá on-chain từ người mua trước, và đánh giá code trực tiếp.'
          ],
          paragraphsEN: [
            'To protect student builders and junior devs, commercial rankings are forbidden. There are no paid placements or sponsored listings to float unqualified developers to top-tier feeds.',
            'Recommender indexes are purely performance-based—determined by historic delivery rates, signed cryptographic client reviews, and direct source code validation.'
          ]
        }
      ]
    },
    {
      id: 'lifecycle',
      category: 'escrow',
      titleVN: 'Chu kỳ năm trạng thái của Smart Contract ký quỹ',
      titleEN: 'The 5 States of Smart Escrow Locks',
      subVN: 'Tìm hiểu cặn kẽ về cơ chế mã hóa trạng thái bảo vệ ngân sách giao dịch.',
      subEN: 'An in-depth look at state-machine design keeping project assets secure at all times.',
      icon: Lock,
      content: [
        {
          sectionTitleVN: 'Biểu đồ chuyển đổi trạng thái (State-Machine Diagram)',
          sectionTitleEN: 'FSM Transition Logistics',
          paragraphsVN: [
            'Hợp đồng ký quỹ `prova.escrow.sol` được xây dựng dưới dạng máy trạng thái hữu hạn (Finite State Machine) nghiêm ngặt gồm 5 mức:',
            '1. `AWAITING_DEPOSIT` (Chờ nạp quỹ): Thỏa thuận được lập, chờ Buyer chuyển tài sản khóa vào ví hợp đồng.',
            '2. `FUNDS_LOCKED` (Trong trạng thái khóa): Tiền đã yên vị bên trong tủ két blockchain, sẵn sàng bảo vệ an toàn cho cả hai bên.',
            '3. `DELIVERABLE_SUBMITTED` (Đã lưu trữ file bàn giao): Freelancer đẩy mã băm file nguồn (IPFS Hash) lên Hợp đồng.',
            '4. `REVIEW_AND_VERIFICATION` (Khớp lệnh AI và Duyệt): Buyer kiểm thử, AI hỗ trợ quét bảo mật và cấu trúc code.',
            '5. `SETTLED` (Hoàn thành & Giải ngân) hoặc `REFUNDED` (Kháng nghị hoàn tiền thành công).'
          ],
          paragraphsEN: [
            'The compiled `prova.escrow.sol` smart contract operates as a secure finite state machine preventing arbitrary withdrawals:',
            '1. `AWAITING_DEPOSIT`: Agreement initialized, await stablecoin deployment coordinates.',
            '2. `FUNDS_LOCKED`: Capital successfully deposited and locked within the vault bytecodes.',
            '3. `DELIVERABLE_SUBMITTED`: Creator registers cryptographic proof hashes of deliverables.',
            '4. `REVIEW_AND_VERIFICATION`: Interactive testing window aided by AI structure analysis.',
            '5. `SETTLED` & `REFUNDED`: The terminal states—assets flow to developer or revert to buyer.'
          ]
        }
      ]
    },
    {
      id: 'security',
      category: 'escrow',
      titleVN: 'Bảo mật Mật mã học & Kiểm định hợp đồng thông minh',
      titleEN: 'Cryptographic Security & System Audits',
      subVN: 'Nền tảng vững chắc cam kết ngăn chặn các cuộc tấn công chiếm đoạt hoặc rò rỉ mã nguồn.',
      subEN: 'Rigorous engineering benchmarks engineered to insulate contract assets from external threats.',
      icon: Key,
      content: [
        {
          sectionTitleVN: 'Kiểm toán Hợp đồng thông minh (Smart Contract Audit)',
          sectionTitleEN: 'Audited & Verified Safe',
          paragraphsVN: [
            'Chúng tôi hiểu rằng tính an toàn của tài sản là tối thượng. Hợp đồng ký quỹ prova-escrow đã vượt qua các bài kiểm định bảo mật gắt gao tránh các lỗi Re-entrancy, Overflow, hay Logic rò rỉ quỹ từ các nhà kiểm toán bảo mật hàng đầu Việt Nam và quốc tế.',
            'Bản thân nền tảng hoạt động phi lưu ký (Non-custodial). Đội ngũ sáng lập không giữ Private Key, không có quyền rút tiền hay can thiệp đơn phương vào ngân mã của bạn.'
          ],
          paragraphsEN: [
            'Asset protection is non-negotiable. The compiled prova-escrow codebase undergoes continuous fuzzing and formal verification with top auditors to defend against re-entrancy exploits, oracle manipulation, or access bypasses.',
            'Because we operate as a strictly non-custodial gateway, no private keys or administrative backdoors reside on our servers. The platform team cannot seize or touch locked assets.'
          ]
        }
      ]
    },
    {
      id: 'dispute',
      category: 'escrow',
      titleVN: 'Cơ chế giải quyết tranh chấp & Trọng tài phi tập trung',
      titleEN: 'Dispute Handling & Decentralized Arbitration',
      subVN: 'Phương pháp bảo vệ hai đầu khi xảy ra sự cố trễ kỳ hạn bàn giao hoặc sản phẩm không đạt chuẩn.',
      subEN: 'Transparent conflict resolution mechanisms mediated by code and neutral DAO consensus.',
      icon: ShieldAlert,
      content: [
        {
          sectionTitleVN: 'Bảo chứng thời gian và Hoàn tiền (Time-locked Refund)',
          sectionTitleEN: 'Time-locked Refund Safety Nets',
          paragraphsVN: [
            'Mỗi hợp đồng ký quỹ luôn có cấu hình `deadline` (ngày bàn giao khóa). Nếu đến hạn mà Freelancer không thể nộp file và không đưa ra lý do chính đáng, hệ thống cho phép Buyer tự động kích hoạt tiến trình Hoàn trả quỹ (Auto-Refund) mà không mất bất kỳ khoản phí phạt nào.',
            'Điều này triệt tiêu hoàn toàn rủi ro bị "ngâm tiền" vô thời hạn bởi các đối tác thiếu chuyên nghiệp.'
          ],
          paragraphsEN: [
            'Every block project has an immutable timestamped `deadline`. If a freelancer misses this deadline without presenting logical delays, buyers can execute an automatic one-click rollback refund, restoring 100% of the locked assets.',
            'This guarantees buyers are never kept waiting indefinitely for delayed assets.'
          ]
        },
        {
          sectionTitleVN: 'Trọng tài DAO trung lập (Consensus Arbitration)',
          sectionTitleEN: 'Decentralized DAO Mediation',
          paragraphsVN: [
            'Trong trường hợp hai bên xảy ra tranh chấp về mặt chất lượng kỹ thuật, vụ việc được kết nối với Arbitrator panel - là các chuyên gia nhiều năm kinh nghiệm được bầu chọn từ cộng đồng DAO. Họ sẽ xem xét log bàn giao, IPFS file và đưa ra quyết định đa chữ ký (Multi-sig consensus) khách quan nhất.'
          ],
          paragraphsEN: [
            'If qualitative disagreements manifest, disputes are escalated to a decentralized arbitration panel. These trusted DAO community representatives evaluate IPFS files to execute secure multi-sig voting decisions.'
          ]
        }
      ]
    },
    {
      id: 'nft_ownership',
      category: 'escrow',
      titleVN: 'Đúc NFT Chứng minh Quyền sở hữu Tài sản số',
      titleEN: 'Copyright NFT Licensing Mechanics',
      subVN: 'Phương pháp lưu trữ file phi tập trung và chuyển nhượng sở hữu vĩnh viễn không thể sao chép.',
      subEN: 'Learn how decentralized storage transforms deliveries into non-fungible on-chain metadata.',
      icon: Award,
      content: [
        {
          sectionTitleVN: 'Cách đính kèm metadata tệp tin lên Blockchain',
          sectionTitleEN: 'IPFS Decoupling & Metadata Mapping',
          paragraphsVN: [
            'Khi buyer bấm phê duyệt dự án, nền tảng sẽ tự động kích hoạt hợp đồng đúc NFT bản quyền: ',
            '1. Tệp tin bàn giao (Mã nguồn zip, Thiết kế figma, tệp nén audio) được nén và băm thành mã SHA-256 mã hóa.',
            '2. Tệp được đẩy thẳng lên mạng lưu trữ dữ liệu vĩnh cửu Web3 IPFS.',
            '3. Một token ERC-721 với đường dẫn metadata trỏ tới mã băm IPFS được đúc ra, tự động chuyển vào ví của buyer. NFT này đóng vai trò Chứng chỉ Quyền sở hữu bất biến, có giá trị pháp lý số tuyệt đối.'
          ],
          paragraphsEN: [
            'Upon project clearance, the platform automatically triggers our digital copyright NFT minting sequences:',
            '1. Deliverables (source archives, Figma layouts, master tracks) are hashed into a cryptographic fingerprint.',
            '2. The package is preserved permanently across decentralized, distributed IPFS nodes.',
            '3. An ERC-721 NFT payload linking to the IPFS path is generated on-chain into the employer wallet. This acts as a perpetual digital proof-of-copyright, non-transferable without permission.'
          ]
        }
      ]
    },
    {
      id: 'freelancer_guide',
      category: 'guides',
      titleVN: 'Cẩm nang cốt lõi cho Freelancer & Creators',
      titleEN: 'The Ultimate Playbook for Freelancers & Creators',
      subVN: 'Cách thức xây dựng uy tín, bàn giao file hợp lệ và rút stablecoin không bị lạm phát tỷ giá.',
      subEN: 'Instructions on establishing clean on-chain history, submitting proof-of-work, and cash-outs.',
      icon: Users,
      content: [
        {
          sectionTitleVN: 'Xây dựng hồ sơ thông thạo với mã nguồn sạch',
          sectionTitleEN: 'Publishing Factual Proofs of Work',
          paragraphsVN: [
            'AI Matching lọc hồ sơ của bạn bằng cách đọc thử cấu trúc code bạn đưa lên. Vì vậy, hãy đảm bảo GitHub liên kết của bạn chứa mã nguồn sạch, có tổ chức khoa học, và có tài liệu hướng dẫn cụ thể. Kỹ năng thực tế quan trọng hơn bất kỳ lời quảng cáo tự phong nào.'
          ],
          paragraphsEN: [
            'Our AI broker matches candidate capabilities by directly parsing code configurations. Ensure your connected GitHub indexes host clean, modular, documented source blocks to earn top relevancy points.'
          ]
        },
        {
          sectionTitleVN: 'Bàn giao file đúng đặc quyền mã hóa',
          sectionTitleEN: 'Submitting Digital Deliveries',
          paragraphsVN: [
            'Hãy nén tệp tin code hoặc file thiết kế của bạn kỹ càng trước khi tải lên. Khi tải hoàn tất, hãy lưu lại IPFS CID (mã băm) hiển thị trong log console phòng khi cần sử dụng làm bằng chứng hòa giải.'
          ],
          paragraphsEN: [
            'Compile and archive your asset files fully prior to submission. Once uploaded, take note of the IPFS CID from the active logs for unified records.'
          ]
        }
      ]
    },
    {
      id: 'buyer_guide',
      category: 'guides',
      titleVN: 'Cẩm nang quản lý dự án dành cho Buyer & Founders',
      titleEN: 'Project Management Core for Buyers & Founders',
      subVN: 'Tìm kiếm đối tác, lập trình viên chất lượng nhờ trí tuệ nhân tạo, kiểm duyệt thông minh và phê duyệt giải ngân.',
      subEN: 'Accelerating startup hire pipelines, using AI verification, is the key to cost-effective scaling.',
      icon: Award,
      content: [
        {
          sectionTitleVN: 'Nghệ thuật Viết Job Spec tối ưu cho AI ghép cặp',
          sectionTitleEN: 'Designing Specifications for AI Matching',
          paragraphsVN: [
            'Khi đăng bài viết cần thuê, bạn nên ghi cụ thể những yêu cầu kỹ thuật: ví dụ: "Cần code hợp đồng ERC-20 staking, tối ưu hóa gas, hỗ trợ ví đa chữ ký" thay vì chỉ viết chung chung "Cần tìm lập trình viên blockchain". AI Matching sử dụng các từ ngữ kỹ thuật đặc tả để phân tích ngữ nghĩa, độ tương đồng nâng cao.'
          ],
          paragraphsEN: [
            'Provide explicit technical parameters within your job posts (e.g., "Require standard ERC-20 staking, gas optimizations, and multi-sig integration") rather than vague summaries. This allows the semantic embeddings to return perfect matches.'
          ]
        }
      ]
    },
    {
      id: 'dao_seats',
      category: 'guides',
      titleVN: 'Giải pháp nâng cao dành cho Team Workspace & DAOs',
      titleEN: 'Enterprise Workspaces & Multi-sig DAO Seats',
      subVN: 'Cấu hình phê duyệt ngân quỹ tập thể thông qua cơ cấu ví đa tài khoản an toàn bậc nhất.',
      subEN: 'Collaborative stablecoin allocation managed through multi-signature approval controls.',
      icon: Settings,
      content: [
        {
          sectionTitleVN: 'Liên kết Ví tổ chức Đa chữ ký (Gnosis Safe / Multi-sig)',
          sectionTitleEN: 'Autonomous Multi-signature Coordination',
          paragraphsVN: [
            'Nền tảng hỗ trợ đắc lực cho các doanh nghiệp và tổ chức DAO lớn khi cho phép liên kết trực tiếp với ví đa chữ ký Gnosis Safe. Quy trình giải phóng tiền ký quỹ hoặc kháng nghị sẽ yêu cầu ít nhất 2 trên 3 (hoặc tùy cấu hình) thành viên ban điều hành ký số xác nhận trên thiết bị phần cứng, giảm thiểu tuyệt đối nguy cơ thất thoát ngân quý tập thể.'
          ],
          paragraphsEN: [
            'Prova provides native integrations with multi-signature organizations (e.g., Gnosis Safe). Escrow releases, adjustments, or dispute approvals are bound to customizable quorum ratios (e.g., 2-of-3 signatures required), safeguarding institutional capital.'
          ]
        }
      ]
    },
    {
      id: 'api_overview',
      category: 'dev',
      titleVN: 'Tổng quan về API Tích hợp Sản phẩm',
      titleEN: 'Programmatic API Integration',
      subVN: 'Khai thác sức mạnh của AI Matching và truy vấn Smart Contract ngay từ hệ thống của riêng bạn.',
      subEN: 'Harness the matching power and contract states directly inside your own server-side services.',
      icon: Terminal,
      content: [
        {
          sectionTitleVN: 'Kiến trúc Giao diện Nhập xuất Dữ liệu',
          sectionTitleEN: 'Structured API Architecture',
          paragraphsVN: [
            'Hệ thống API RESTful và GraphQL bảo mật tuyệt đối cho phép các dự án đối tác truy vấn dữ liệu dự án, kiểm tra trạng thái dòng tiền ký quỹ của bất kỳ smart contract escrow nào mà không cần tương tác trực tiếp với RPC node.',
            'Endpoint API chính: `https://api.prova.xyz/v1/`'
          ],
          paragraphsEN: [
            'Our robust RESTful and GraphQL API layer allows external platform nodes to query project details, verify escrow balances, and pull user trust logs without manually pinging RPC nodes.',
            'Primary Endpoint URL: `https://api.prova.xyz/v1/`'
          ]
        }
      ]
    },
    {
      id: 'eip712_auth',
      category: 'dev',
      titleVN: 'Cơ chế xác thực không tốn gas với Chữ ký EIP-712',
      titleEN: 'EIP-712 Gasless Crypto Authentication',
      subVN: 'Cấu trúc chữ ký dữ liệu số giúp bảo vệ dữ liệu người dùng tuyệt đối mà không mất phí gas.',
      subEN: 'Sign and verify application actions with standard typed data structures.',
      icon: Key,
      content: [
        {
          sectionTitleVN: 'Xác thực không tốn phí (Gasless Auth)',
          sectionTitleEN: 'Safe Typed Signatures',
          paragraphsVN: [
            'Mỗi khi đăng nhập hoặc thay đổi cài đặt hồ sơ, bạn không cần trả phí gas mạng lưới. Prova áp dụng chữ ký số theo chuẩn EIP-712, cho phép bạn chứng minh quyền sở hữu địa chỉ ví bằng một lệnh ký trực quan, an toàn trên trình duyệt.',
            'Hệ thống máy chủ backend sau đó phân tích chữ ký này để cấp mã định danh JWT.'
          ],
          paragraphsEN: [
            'Configuring profiles and submitting documents does not consume network gas. We utilize EIP-712 typed-data signatures to let users authenticate ownership of their wallets via simple, secure pop-ups.',
            'Our backend servers decode the signature payload to issue encrypted session tokens.'
          ]
        }
      ]
    },
    {
      id: 'addresses',
      category: 'dev',
      titleVN: 'Registry Địa chỉ Smart Contract đã xác minh',
      titleEN: 'Verified Smart Contract Addresses',
      subVN: 'Danh sách địa chỉ Hợp đồng đã xác minh trên các scan explorer chính thức.',
      subEN: 'Official verified contracts across active blockchain networks.',
      icon: FileText,
      content: [
        {
          sectionTitleVN: 'Arbitrum và Avalanche Mainnet',
          sectionTitleEN: 'Core Mainnet Contracts',
          paragraphsVN: [
            'Hãy luôn đối chiếu chính xác địa chỉ hợp đồng thông minh để tránh các web mạo danh. Dưới đây là các registry chính thức:',
          ],
          paragraphsEN: [
            'Always inspect network hashes prior to executing code calls. Official verified contracts include:'
          ],
          bulletPointsVN: [
            'Arbitrum Escrow Engine: `0x5b38da6a701c568545dcfcb03fcb875f56beddc4` (Đã xác minh Vyper/Solidity code)',
            'Avalanche Royalty NFT Mint: `0xbc602b662362b10f27129f12dfcecd0ba7bc201a` (ERC-721 Proof-of-Copyright)',
            'Arbitrator DAO Consensus Multichain Hub: `0xfda98b5fb11995eb44fe11350548b97ddfca2012`'
          ],
          bulletPointsEN: [
            'Arbitrum One Escrow Engine: `0x5b38da6a701c568545dcfcb03fcb875f56beddc4` (Solidity Verified Bytecode)',
            'Avalanche C-Chain NFT Proofs: `0xbc602b662362b10f27129f12dfcecd0ba7bc201a` (ERC-721 perpetual royalty standard)',
            'DAO Arbitration Conciliator Node: `0xfda98b5fb11995eb44fe11350548b97ddfca2012`'
          ]
        }
      ]
    },
    {
      id: 'code_examples',
      category: 'dev',
      titleVN: 'Ví dụ lập trình & Tương tác mẫu',
      titleEN: 'Developer Code Snippets',
      subVN: 'Mã nguồn trực quan bằng TypeScript giúp lập trình viên viết script tự động tương tác ký quỹ.',
      subEN: 'Practical coding samples for quick integration with our decentralized framework.',
      icon: Code,
      content: [
        {
          sectionTitleVN: 'Truy vấn thông tin ký quỹ qua Ethers/Viem (TypeScript)',
          sectionTitleEN: 'Fetching Contract Balances via Viem or Ethers.js',
          paragraphsVN: [
            'Đoạn mã mẫu dưới đây thể hiện cách bắt chuỗi sự kiện, kiểm tra số dư và tình trạng khóa quỹ của một Smart Contract tự động:'
          ],
          paragraphsEN: [
            'The following production-ready snippet enables developers to fetch milestone balance states programmatically using JavaScript/TypeScript:'
          ],
          codeBlock: {
            language: 'typescript',
            code: `import { createPublicClient, http, formatUnits } from 'viem';\nimport { arbitrum } from 'viem/chains';\n\nconst ESCROW_ABI = [\n  "function getEscrowDetails(uint256 agreementId) view returns (address buyer, address freelancer, uint256 amount, uint8 state)"\n];\nconst CONTRACT_ADDRESS = "0x5b38da6a701c568545dcfcb03fcb875f56beddc4";\n\nasync function fetchEscrowMilestone(agreementId: number) {\n  const client = createPublicClient({\n    chain: arbitrum,\n    transport: http('https://arb1.etherscan.io/rpc')\n  });\n\n  const details = await client.readContract({\n    address: CONTRACT_ADDRESS,\n    abi: ESCROW_ABI,\n    functionName: 'getEscrowDetails',\n    args: [BigInt(agreementId)]\n  }) as [string, string, bigint, number];\n\n  console.log({ \n    buyer: details[0],\n    freelancer: details[1],\n    amountLocked: formatUnits(details[2], 6) + " USDC",\n    stateIndex: details[3] // 1: FUNDS_LOCKED, 2: DELIVERED, 4: COMPLETED\n  });\n}`
          }
        }
      ]
    },
    {
      id: 'troubleshoot',
      category: 'faq',
      titleVN: 'Các thắc mắc thường gặp nhất (FAQ)',
      titleEN: 'Frequently Answered Questions (FAQ)',
      subVN: 'Tuyển tập hướng dẫn tự sửa chữa các sự cố giao dịch, ví blockchain hoặc lỗi rớt mạng.',
      subEN: 'Self-help playbook containing logical responses for transactional warnings.',
      icon: HelpCircle,
      content: [
        {
          sectionTitleVN: 'Hỏi chuyên sâu về nền tảng',
          sectionTitleEN: 'Platform Deep-dives',
          paragraphsVN: [
            'Q: Tại sao tôi thấy lỗi "Gas Fee Spike" khi thực hiện ký quỹ vào giờ cao điểm?',
            'A: Do mạng lưới blockchain đang có lượng giao dịch lớn. Hãy cài đặt thủ công mức phí ga (Gas Limit) cao hơn một chút trong Rabby/MetaMask để lệnh của bạn được thợ đào ưu tiên xác nhận nhanh nhất.',
            'Q: Code bàn giao của tôi có bị rò rỉ cho bên thứ 3 không?',
            'A: Không! Tệp tin bàn giao của bạn được băm và mã hóa ở phía client (Client-side Encrypted) trước khi đẩy lên IPFS. Chỉ có người mua nắm giữ giấy chứng nhận bản quyền NFT đích thực mới có thể giải mã khóa để tải file.'
          ],
          paragraphsEN: [
            'Q: Why do I encounter a "Gas Limit Reached" error during high network traffic?',
            'A: Blockchains process transactions dynamically. We recommend temporarily increasing your transaction priority level inside Rabby or MetaMask to accelerate the locking sequence.',
            'Q: Will my custom intellectual property or source code be leaked on public servers?',
            'A: Absolutely not! Files are encrypted client-side using industry-leading AES-256 protocols preceding IPFS publication. Only the dedicated employer wallet holding the correct copyright ERC-721 NFT can unlock the decryption keys.'
          ]
        }
      ]
    }
  ], []);

  // Search filter math
  const filteredArticles = useMemo(() => {
    if (!searchQuery.trim()) return docArticles;
    const q = searchQuery.toLowerCase();
    return docArticles.filter(art => 
      art.titleVN.toLowerCase().includes(q) ||
      art.titleEN.toLowerCase().includes(q) ||
      art.subVN.toLowerCase().includes(q) ||
      art.subEN.toLowerCase().includes(q) ||
      art.content.some(sec => 
        sec.sectionTitleVN.toLowerCase().includes(q) ||
        sec.sectionTitleEN.toLowerCase().includes(q) ||
        sec.paragraphsVN.some(p => p.toLowerCase().includes(q)) ||
        sec.paragraphsEN.some(p => p.toLowerCase().includes(q))
      )
    );
  }, [searchQuery, docArticles]);

  const activeArticle = useMemo(() => {
    return docArticles.find(art => art.id === activeArticleId) || docArticles[0];
  }, [activeArticleId, docArticles]);

  const handleCopyCode = (codeText: string) => {
    navigator.clipboard.writeText(codeText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  return (
    <div 
      id="docs-root"
      className="docs-root min-h-screen bg-bg-primary text-text-primary flex flex-col font-sans relative overflow-x-hidden transition-colors duration-350"
    >
      {/* Decorative ambient blurred layout background */}
      <div className="absolute top-0 right-0 w-[400px] h-[400px] rounded-full bg-brand-cobalt/4 blur-[130px] pointer-events-none -z-10" />
      <div className="absolute bottom-1/4 left-0 w-[450px] h-[450px] rounded-full bg-purple-500/3 blur-[140px] pointer-events-none -z-10" />

      {/* ── STICKY DOCS HEADER ──────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 w-full bg-header-bg/95 backdrop-blur-md border-b border-border-primary/80 select-none py-3 px-4 sm:px-8 antialiased shadow-sm transition-colors duration-200">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          
          {/* Logo & Docs Branding */}
          <div className="flex items-center gap-4">
            <button 
              id="btn-docs-logo"
              onClick={onBack}
              className="flex items-center gap-3 group transition-all hover:opacity-95 cursor-pointer"
            >
              <LogoSVG className="w-8 h-8 group-hover:scale-105 transition-transform duration-300 drop-shadow-sm" />
              <div className="flex items-center gap-2">
                <span className="text-xl sm:text-2xl font-extrabold bg-gradient-to-r from-text-primary via-brand-cobalt to-[#0042D0] bg-clip-text text-transparent tracking-tight font-heading">
                  Prova
                </span>
                <span className="text-[11px] font-bold bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/25 px-2 py-0.5 rounded-md font-mono tracking-wider">
                  DOCS
                </span>
              </div>
            </button>
          </div>

          {/* Interactive Document Search Input Bar (Illuminated in-place with anchored dropdown) */}
          <div ref={docsSearchContainerRef} className="hidden md:flex items-center relative max-w-md w-full z-50">
            <div
              className={`relative w-full flex items-center transition-all duration-250 rounded-xl border ${
                isDocsSearchFocused
                  ? 'bg-white dark:bg-[#161F2E] border-brand-cobalt ring-4 ring-brand-cobalt/25 dark:ring-brand-cobalt/35 shadow-[0_0_30px_rgba(0,102,255,0.35)] dark:shadow-[0_0_35px_rgba(0,102,255,0.5)]'
                  : 'bg-bg-secondary text-text-primary border-border-primary hover:border-brand-cobalt/40 shadow-inner'
              }`}
            >
              <Search
                className={`w-4 h-4 absolute left-3.5 transition-all duration-200 pointer-events-none ${
                  isDocsSearchFocused ? 'text-brand-cobalt scale-110' : 'text-text-muted'
                }`}
              />
              <input
                ref={docsSearchInputRef}
                id="input-docs-search-bar"
                type="text"
                placeholder={lang === 'VN' ? "Tìm kiếm tài liệu mật mã, API, hướng dẫn..." : "Search crypto specs, APIs, guides..."}
                value={searchQuery}
                onFocus={() => setIsDocsSearchFocused(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent text-[13px] font-semibold py-2 pl-10 pr-16 rounded-xl outline-none placeholder:text-text-muted/60 text-slate-900 dark:text-white"
              />
              <div className="absolute right-2.5 flex items-center gap-1.5">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-1 rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="hidden lg:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-semibold text-text-muted bg-bg-card border border-border-primary rounded shadow-2xs pointer-events-none">
                    <kbd className="font-sans">⌘</kbd>K
                  </span>
                )}
              </div>
            </div>

            {/* Anchored Docs Search Dropdown */}
            <AnimatePresence>
              {isDocsSearchFocused && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-[#121824] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.35)] overflow-hidden z-50 p-2"
                >
                  <div className="px-3 py-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-text-muted border-b border-border-primary/50 pb-2 mb-1">
                    <span>
                      {searchQuery.trim()
                        ? (lang === 'VN' ? `Kết quả tìm kiếm (${filteredArticles.length})` : `Search Results (${filteredArticles.length})`)
                        : (lang === 'VN' ? 'Tài liệu đề xuất' : 'Recommended Documents')}
                    </span>
                    <span className="font-mono text-[9px] lowercase font-normal">ESC to close</span>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto space-y-1">
                    {filteredArticles.length > 0 ? (
                      filteredArticles.slice(0, 8).map((art) => {
                        const ArtIcon = art.icon;
                        return (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => handleSelectDocArticle(art.id, art.category)}
                            className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-transparent hover:border-slate-200/60 dark:hover:border-slate-700/60 transition-all group text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                                <ArtIcon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-brand-cobalt transition-colors truncate">
                                  {lang === 'VN' ? art.titleVN : art.titleEN}
                                </div>
                                <div className="text-[10px] text-text-muted truncate">
                                  {lang === 'VN' ? art.subVN : art.subEN}
                                </div>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                              {art.category}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="py-6 text-center">
                        <Search className="w-6 h-6 text-text-muted mx-auto mb-1.5 opacity-50" />
                        <p className="text-xs font-bold text-text-muted">
                          {lang === 'VN' ? 'Không tìm thấy tài liệu phù hợp' : 'No matching documents found'}
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Header Action controls */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Lang switcher */}
            <button
              id="btn-docs-lang-toggle"
              onClick={() => setLang(lang === 'VN' ? 'EN' : 'VN')}
              className="px-3.5 py-1.5 rounded-full border border-border-primary hover:border-brand-cobalt/40 bg-bg-card text-[13px] font-semibold tracking-wide transition-all active:scale-95 cursor-pointer text-text-primary flex items-center gap-1.5 shadow-sm"
              title={lang === 'VN' ? 'Đổi sang Tiếng Anh' : 'Switch to Vietnamese'}
            >
              <Globe className="w-3.5 h-3.5 text-text-muted" />
              <span>{lang}</span>
            </button>

            {/* Dark Mode toggle */}
            <button
              id="btn-docs-theme-toggle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="p-2 rounded-full border border-border-primary hover:border-brand-cobalt/40 bg-bg-card transition-all active:scale-95 cursor-pointer text-text-primary shadow-sm flex items-center justify-center"
              aria-label="Toggle Theme"
              title={theme === 'light' ? 'Chuyển sang Giao diện Tối' : 'Chuyển sang Giao diện Sáng'}
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400" />
              )}
            </button>

            {/* Mobile Search Toggle Button in Docs Header (1-tap open, 1-tap close) */}
            <button
              ref={mobileDocsSearchBtnRef}
              id="btn-docs-mobile-search-toggle"
              type="button"
              onClick={() => {
                setIsDocsSearchFocused(prev => {
                  const nextState = !prev;
                  if (nextState) {
                    setTimeout(() => mobileDocsSearchInputRef.current?.focus(), 60);
                  } else {
                    mobileDocsSearchInputRef.current?.blur();
                  }
                  return nextState;
                });
              }}
              className={`p-2 border rounded-xl md:hidden font-semibold text-xs cursor-pointer transition-all active:scale-95 ${
                isDocsSearchFocused
                  ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/25 ring-2 ring-brand-cobalt/30'
                  : 'border-border-primary/60 hover:border-brand-cobalt bg-bg-card text-text-muted hover:text-text-primary'
              }`}
              title={
                lang === 'VN'
                  ? (isDocsSearchFocused ? 'Đóng tìm kiếm (nhấn lại để tắt)' : 'Tìm kiếm tài liệu')
                  : (isDocsSearchFocused ? 'Close search (tap to close)' : 'Search docs')
              }
              aria-expanded={isDocsSearchFocused}
              aria-label={lang === 'VN' ? 'Bật/Tắt tìm kiếm tài liệu' : 'Toggle docs search'}
            >
              {isDocsSearchFocused ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {/* Back to App redirect button */}
            <button
              id="btn-docs-back-redirect"
              onClick={onBack}
              className="flex items-center gap-2 bg-brand-cobalt hover:bg-[#0042D0] text-white text-[13px] font-semibold px-4 sm:px-5 py-2 rounded-full transition-all shadow-sm shadow-brand-cobalt/20 active:scale-95 cursor-pointer tracking-[-0.01em]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{lang === 'VN' ? 'Về Trang Chủ' : 'Back to App'}</span>
            </button>

            {/* Burger menu for Mobile sidebars */}
            <button
              id="btn-docs-mobile-sidebar-toggle"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              className="p-2 border border-border-primary hover:border-brand-cobalt rounded-xl bg-bg-card md:hidden font-semibold text-xs cursor-pointer"
            >
              Menu
            </button>
          </div>
        </div>
      </header>

      {/* ---------------- DARKENED BACKDROP FOR OUTSIDE (DOCS HEADER REMAINS 100% VISIBLE & UNBLURRED) ---------------- */}
      <AnimatePresence>
        {isDocsSearchFocused && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onMouseDown={() => {
              setIsDocsSearchFocused(false);
              docsSearchInputRef.current?.blur();
              mobileDocsSearchInputRef.current?.blur();
            }}
            onTouchStart={() => {
              setIsDocsSearchFocused(false);
              docsSearchInputRef.current?.blur();
              mobileDocsSearchInputRef.current?.blur();
            }}
            onClick={() => {
              setIsDocsSearchFocused(false);
              docsSearchInputRef.current?.blur();
              mobileDocsSearchInputRef.current?.blur();
            }}
            className="fixed inset-0 top-[65px] z-40 bg-slate-950/75 dark:bg-black/80 backdrop-blur-[2px] transition-opacity cursor-pointer"
          />
        )}
      </AnimatePresence>

      {/* Mobile search bar with Interactive Anchored Results Dropdown */}
      <div ref={mobileDocsSearchContainerRef} className="md:hidden px-4 py-3 bg-bg-secondary/40 border-b border-border-secondary relative z-50">
        <div
          className={`relative rounded-xl border transition-all duration-200 ${
            isDocsSearchFocused
              ? 'bg-white dark:bg-[#161F2E] border-brand-cobalt ring-4 ring-brand-cobalt/35 shadow-[0_0_25px_rgba(0,102,255,0.35)]'
              : 'bg-bg-card border-border-primary'
          }`}
        >
          {/* Clickable search icon that toggles focus / open / close */}
          <button
            type="button"
            onClick={() => {
              setIsDocsSearchFocused(prev => {
                const nextState = !prev;
                if (nextState) {
                  setTimeout(() => mobileDocsSearchInputRef.current?.focus(), 50);
                } else {
                  mobileDocsSearchInputRef.current?.blur();
                }
                return nextState;
              });
            }}
            className="w-8 h-8 absolute left-1 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer text-text-muted hover:text-brand-cobalt transition-colors"
            title={lang === 'VN' ? 'Bật/Tắt tìm kiếm' : 'Toggle search'}
          >
            <Search className={`w-4 h-4 transition-colors ${isDocsSearchFocused ? 'text-brand-cobalt' : 'text-text-muted'}`} />
          </button>

          <input
            ref={mobileDocsSearchInputRef}
            id="mobile-input-docs-search"
            type="text"
            placeholder={lang === 'VN' ? "Tìm kiếm tài liệu mật mã, API..." : "Search docs, APIs, guides..."}
            value={searchQuery}
            onFocus={() => setIsDocsSearchFocused(true)}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent text-xs font-semibold py-2.5 pl-9 pr-20 rounded-xl outline-none text-slate-900 dark:text-white placeholder:text-text-muted/60"
          />

          {/* Right Action Buttons in Mobile Search Input */}
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
            {searchQuery && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchQuery('');
                  mobileDocsSearchInputRef.current?.focus();
                }}
                className="p-1 rounded-md text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                title={lang === 'VN' ? 'Xóa nội dung' : 'Clear'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {isDocsSearchFocused && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsDocsSearchFocused(false);
                  mobileDocsSearchInputRef.current?.blur();
                }}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 transition-colors cursor-pointer"
                title={lang === 'VN' ? 'Đóng tìm kiếm' : 'Close search'}
              >
                {lang === 'VN' ? 'Đóng' : 'Close'}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Anchored Search Results Dropdown */}
        <AnimatePresence>
          {isDocsSearchFocused && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="mt-2 bg-white dark:bg-[#121824] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.35)] overflow-hidden p-2 relative z-50"
            >
              <div className="px-3 py-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-text-muted border-b border-border-primary/50 pb-2 mb-1">
                <span>
                  {searchQuery.trim()
                    ? (lang === 'VN' ? `Kết quả tìm kiếm (${filteredArticles.length})` : `Search Results (${filteredArticles.length})`)
                    : (lang === 'VN' ? 'Tài liệu đề xuất' : 'Recommended Documents')}
                </span>
                <span className="text-[9px] text-text-muted font-normal lowercase">
                  {lang === 'VN' ? 'chạm để mở bài viết' : 'tap to view doc'}
                </span>
              </div>

              <div className="max-h-[300px] overflow-y-auto space-y-1">
                {filteredArticles.length > 0 ? (
                  filteredArticles.slice(0, 8).map((art) => {
                    const ArtIcon = art.icon;
                    return (
                      <button
                        key={`mob-art-${art.id}`}
                        type="button"
                        onClick={() => {
                          handleSelectDocArticle(art.id, art.category);
                          setIsDocsSearchFocused(false);
                          mobileDocsSearchInputRef.current?.blur();
                        }}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-transparent hover:border-slate-200/60 dark:hover:border-slate-700/60 transition-all group text-left cursor-pointer active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                            <ArtIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-brand-cobalt transition-colors truncate">
                              {lang === 'VN' ? art.titleVN : art.titleEN}
                            </div>
                            <div className="text-[10px] text-text-muted truncate">
                              {lang === 'VN' ? art.subVN : art.subEN}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                          {art.category}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="py-6 text-center">
                    <Search className="w-6 h-6 text-text-muted mx-auto mb-1.5 opacity-50" />
                    <p className="text-xs font-bold text-text-muted">
                      {lang === 'VN' ? 'Không tìm thấy tài liệu phù hợp' : 'No matching documents found'}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── CORE WRAPPER SECTION ──────────────────────────────────────────────── */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto flex items-stretch">
        
        {/* ── LEFT SIDEBAR ────────────────────────────────────────────────────── */}
        <aside className="w-[290px] bg-bg-primary border-r border-border-primary/70 shrink-0 select-none p-5 hidden md:block overflow-y-auto sticky top-[69px] h-[calc(100vh-69px)]">
          <div className="space-y-6">
            
            {/* Sidebar Title */}
            <div>
              <span className="text-[10px] uppercase font-extrabold tracking-widest text-text-muted/70 block mb-2">Navigation Tree</span>
              <div className="h-px bg-border-primary/50 w-full" />
            </div>

            {/* Category Nodes */}
            <div className="space-y-2">
              {docStructure.map((cat) => {
                const isExpanded = expandedCategories[cat.id];
                const CatIcon = cat.icon;
                const isCategoryActive = activeCategoryId === cat.id;
                return (
                  <div key={cat.id} className="space-y-1">
                    <button
                      id={`btn-docs-cat-${cat.id}`}
                      onClick={() => toggleCategory(cat.id)}
                      className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left hover:bg-bg-secondary text-xs font-bold transition-all cursor-pointer ${
                        isCategoryActive ? 'text-brand-cobalt bg-brand-cobalt/5' : 'text-text-secondary'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
                        <CatIcon className="w-4 h-4 text-brand-cobalt shrink-0" />
                        <span className="truncate">{lang === 'VN' ? cat.titleVN : cat.titleEN}</span>
                      </div>
                      <ChevronDown className={`w-3.5 h-3.5 text-text-muted/80 transition-transform shrink-0 ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          id={`docs-sub-cat-wrapper-${cat.id}`}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="pl-6 space-y-1 overflow-hidden"
                        >
                          {cat.articles.map((art) => {
                            const isCurrent = activeArticleId === art.id;
                            return (
                              <button
                                id={`btn-docs-article-select-${art.id}`}
                                key={art.id}
                                onClick={() => {
                                  setActiveArticleId(art.id);
                                  setActiveCategoryId(cat.id);
                                  setMobileSidebarOpen(false);
                                }}
                                className={`w-full text-left py-2 px-3 text-xs rounded-lg transition-all cursor-pointer flex items-center justify-between ${
                                  isCurrent 
                                    ? 'bg-brand-cobalt/10 text-brand-cobalt font-extrabold' 
                                    : 'text-text-muted hover:text-text-primary'
                                }`}
                              >
                                <span>{lang === 'VN' ? art.titleVN : art.titleEN}</span>
                                {isCurrent && <span className="w-1.5 h-1.5 rounded-full bg-brand-cobalt" />}
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* MOBILE SIDEBAR PANEL (Drawer Overlay) */}
        <AnimatePresence>
          {mobileSidebarOpen && (
            <>
              {/* Back backdrop click close */}
              <div className="fixed inset-0 bg-black/60 z-40" onClick={() => setMobileSidebarOpen(false)} />
              
              <motion.aside
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ type: 'tween', duration: 0.22 }}
                className="fixed top-0 bottom-0 left-0 w-[280px] bg-bg-primary border-r border-border-primary z-50 p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-center mb-6 pb-4 border-b border-border-primary/60">
                    <div className="flex items-center gap-2.5">
                      <LogoSVG className="w-6 h-6" />
                      <span className="text-sm font-bold text-text-primary tracking-tight">Prova <span className="text-[10px] text-brand-cobalt bg-brand-cobalt/10 px-1.5 py-0.5 rounded border border-brand-cobalt/20 font-mono">DOCS</span></span>
                    </div>
                    <button 
                      onClick={() => setMobileSidebarOpen(false)} 
                      className="p-1.5 rounded-lg border border-border-primary hover:border-brand-cobalt text-text-muted hover:text-text-primary transition-colors"
                      aria-label="Close menu"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-4 overflow-y-auto max-h-[80vh] pr-2">
                    {docStructure.map((cat) => {
                      const CatIcon = cat.icon;
                      const isExpanded = expandedCategories[cat.id];
                      return (
                        <div key={cat.id} className="space-y-1">
                          <button
                            onClick={() => toggleCategory(cat.id)}
                            className="w-full flex items-center justify-between p-2.5 rounded-lg text-left hover:bg-bg-secondary text-xs font-bold text-text-secondary"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
                              <CatIcon className="w-4 h-4 text-brand-cobalt shrink-0" />
                              <span className="truncate">{lang === 'VN' ? cat.titleVN : cat.titleEN}</span>
                            </div>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform shrink-0 ${isExpanded ? 'rotate-180' : ''}`} />
                          </button>
                          {isExpanded && (
                            <div className="pl-5 space-y-1">
                              {cat.articles.map((art) => {
                                const isCurrent = activeArticleId === art.id;
                                return (
                                  <button
                                    key={art.id}
                                    onClick={() => {
                                      setActiveArticleId(art.id);
                                      setActiveCategoryId(cat.id);
                                      setMobileSidebarOpen(false);
                                    }}
                                    className={`w-full text-left py-2 px-3 text-xs rounded-lg ${
                                      isCurrent ? 'bg-brand-cobalt/10 text-brand-cobalt font-bold' : 'text-text-muted hover:text-text-primary'
                                    }`}
                                  >
                                    {lang === 'VN' ? art.titleVN : art.titleEN}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-border-primary">
                  <button onClick={onBack} className="w-full text-center py-2.5 bg-bg-secondary border text-xs font-bold rounded-xl">
                    {lang === 'VN' ? 'Về Trang Chủ' : 'Back to App'}
                  </button>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* ── CENTER MAIN CONTENT ──────────────────────────────────────────────── */}
        <main className="flex-1 px-6 sm:px-10 md:px-14 py-10 max-w-4xl overflow-y-auto">
          
          {/* Search Query Results warning */}
          {searchQuery && (
            <div className="mb-6 bg-brand-cobalt/5 border border-brand-cobalt/15 p-3 rounded-2xl flex items-center justify-between">
              <span className="text-xs text-brand-cobalt font-bold font-mono">
                {lang === 'VN' 
                  ? `Đang lọc theo mẫu tìm kiếm: "${searchQuery}" (${filteredArticles.length} bài khớp)` 
                  : `Filtering documentation matching: "${searchQuery}" (${filteredArticles.length} fits)`}
              </span>
              <button 
                onClick={() => setSearchQuery('')}
                className="text-[10px] font-extrabold underline hover:text-brand-cobalt cursor-pointer"
              >
                Clear Search
              </button>
            </div>
          )}

          {/* Render Actual Article Content */}
          <div className="prose dark:prose-invert max-w-none">
            
            {/* Card Category Header */}
            {(() => {
              const currentCategory = docStructure.find(c => c.id === activeArticle.category);
              const CatHeaderIcon = currentCategory?.icon || BookOpen;
              return (
                <div className="flex items-center gap-2 text-brand-cobalt dark:text-blue-400 text-xs font-extrabold tracking-widest uppercase mb-3.5 select-none">
                  <CatHeaderIcon className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'VN' ? currentCategory?.titleVN : currentCategory?.titleEN}
                  </span>
                </div>
              );
            })()}

            {/* Main title */}
            <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
              {lang === 'VN' ? activeArticle.titleVN : activeArticle.titleEN}
            </h1>

            {/* Excerpt subtitle */}
            <p className="text-sm text-text-muted mt-2 mb-8 leading-relaxed max-w-2xl font-medium border-l-2 border-brand-cobalt/25 pl-4 py-1">
              {lang === 'VN' ? activeArticle.subVN : activeArticle.subEN}
            </p>

            <hr className="my-8 border-border-primary/60" />

            {/* Blocks content mapping */}
            <div className="space-y-8 text-left">
              {activeArticle.content.map((block, bIdx) => (
                <div key={bIdx} className="space-y-4">
                  
                  {/* Subsection Title */}
                  <h2 className="text-lg sm:text-xl font-bold text-text-primary tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
                    {lang === 'VN' ? block.sectionTitleVN : block.sectionTitleEN}
                  </h2>

                  {/* Paragraph list */}
                  {(lang === 'VN' ? block.paragraphsVN : block.paragraphsEN).map((p, pIdx) => (
                    <p key={pIdx} className="text-xs sm:text-sm text-text-muted leading-relaxed max-w-3xl">
                      {p}
                    </p>
                  ))}

                  {/* Optional Bullet Points */}
                  {block.bulletPointsVN && block.bulletPointsEN && (
                    <ul className="space-y-2.5 pl-5 list-disc mt-3">
                      {(lang === 'VN' ? block.bulletPointsVN : block.bulletPointsEN).map((point, ptIdx) => (
                        <li key={ptIdx} className="text-xs sm:text-sm text-text-muted leading-relaxed">
                          {point}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Code Snippet Blocks with Copy button */}
                  {block.codeBlock && (
                    <div className="mt-5 rounded-2xl overflow-hidden border border-white/5 bg-[#081225] shadow-lg relative font-mono text-[11.5px] leading-relaxed text-emerald-400 select-text">
                      <div className="flex items-center justify-between px-5 py-2.5 bg-[#040B15] border-b border-white/5 text-gray-400 text-[10.5px]">
                        <span>{block.codeBlock.language.toUpperCase()} FILE INTERACTION</span>
                        <button
                          id="btn-docs-copy-snippet"
                          onClick={() => handleCopyCode(block.codeBlock!.code)}
                          className="flex items-center gap-1.5 hover:text-emerald-400 text-xs py-1 px-2.5 rounded hover:bg-white/5 transition-all cursor-pointer"
                        >
                          {copiedText ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-5 overflow-x-auto text-left whitespace-pre">
                        <code>{block.codeBlock.code}</code>
                      </pre>
                    </div>
                  )}

                </div>
              ))}
            </div>

            {/* Quick trust guarantee footer inside page center */}
            <div className="mt-14 p-5 bg-bg-secondary/70 border border-border-primary rounded-2xl flex flex-col sm:flex-row items-center gap-4 text-left select-none">
              <div className="w-10 h-10 rounded-full bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-bold text-text-primary block">
                  {lang === 'VN' ? 'Mọi điều khoản được thực thi tự động on-chain' : 'Security specifications programmatically isolated'}
                </span>
                <span className="text-[11px] text-text-muted leading-normal mt-0.5 block max-w-xl">
                  {lang === 'VN' 
                    ? 'Bạn không bao giờ phải lo lắng về việc giữ quỹ hay nộp sai tài sản, hệ thống hợp đồng thông minh tự động kiểm duyệt bảo vệ quyền lợi minh bạch cho thị trường Freelance.' 
                    : 'Smart authority bytecode manages escrowed crypto coins entirely, preventing physical team hacks or system downtime limits.'}
                </span>
              </div>
            </div>

            {/* Search Match Feed for Quick Navigation */}
            {searchQuery && filteredArticles.length > 0 && (
              <div className="mt-16 border-t border-border-primary pt-8 text-left">
                <span className="text-xs font-bold text-text-primary block mb-4">Các tài liệu khớp có thể bạn đang quan tâm:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredArticles.map((art) => (
                    <button
                      id={`btn-docs-search-fit-${art.id}`}
                      key={art.id}
                      onClick={() => {
                        setActiveArticleId(art.id);
                        setActiveCategoryId(art.category);
                        setSearchQuery('');
                      }}
                      className="text-left p-4 rounded-2xl border border-border-primary bg-bg-card hover:border-brand-cobalt transition-all cursor-pointer group"
                    >
                      <span className="text-xs font-extrabold text-text-primary group-hover:text-brand-cobalt transition-colors block">
                        {lang === 'VN' ? art.titleVN : art.titleEN}
                      </span>
                      <span className="text-[11px] text-text-muted leading-snug mt-1 block group-hover:text-text-primary/95 transition-colors line-clamp-2">
                        {lang === 'VN' ? art.subVN : art.subEN}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

          </div>
        </main>

        {/* ── RIGHT SIDEBAR: TABLE OF CONTENTS (On this page) ────────────────── */}
        <aside className="w-[200px] shrink-0 p-5 hidden lg:block sticky top-[69px] h-[calc(100vh-69px)] select-none text-left">
          <div className="space-y-4">
            <span className="text-[10.5px] uppercase font-extrabold tracking-widest text-[#0052FF] block">On this page</span>
            <div className="h-0.5 bg-brand-cobalt/10 w-full" />
            <div className="space-y-3.5">
              {activeArticle.content.map((block, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-[11px] text-text-muted hover:text-brand-cobalt cursor-default">
                  <div className="w-1 h-3 rounded-full bg-brand-cobalt/25 mt-0.5" />
                  <span className="leading-tight font-medium">
                    {lang === 'VN' ? block.sectionTitleVN : block.sectionTitleEN}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>

      </div>
    </div>
  );
}
