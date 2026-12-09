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
    matching: false,
    payment: false,
    ownership: false,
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

  // Content must match the running system (ADR-003, ADR-011, escrow HANDOVER). No invented numbers or addresses.
  const docStructure = [
    {
      id: 'intro',
      titleVN: 'Giới thiệu chung',
      titleEN: 'Introduction',
      icon: BookOpen,
      articles: [
        { id: 'overview', titleVN: 'Tổng quan Prova', titleEN: 'Prova Overview' },
        { id: 'principles', titleVN: 'Nguyên tắc vận hành', titleEN: 'Operating Principles' }
      ]
    },
    {
      id: 'getting_started',
      titleVN: 'Bắt đầu sử dụng',
      titleEN: 'Getting Started',
      icon: Flame,
      articles: [
        { id: 'account_setup', titleVN: 'Tạo tài khoản', titleEN: 'Create an Account' },
        { id: 'list_asset', titleVN: 'Đăng tài sản số', titleEN: 'List a Digital Asset' },
        { id: 'post_job', titleVN: 'Đăng job và thuê freelancer', titleEN: 'Post a Job and Hire' }
      ]
    },
    {
      id: 'matching',
      titleVN: 'AI Matching',
      titleEN: 'AI Matching',
      icon: GitMerge,
      articles: [
        { id: 'matching_logic', titleVN: 'Cách xếp hạng freelancer', titleEN: 'How Freelancers Are Ranked' },
        { id: 'price_suggestion', titleVN: 'Gợi ý giá', titleEN: 'Price Suggestions' }
      ]
    },
    {
      id: 'payment',
      titleVN: 'Thanh toán',
      titleEN: 'Payments',
      icon: Lock,
      articles: [
        { id: 'payment_flow', titleVN: 'Vòng đời một đơn hàng', titleEN: 'Order Lifecycle' },
        { id: 'fees', titleVN: 'Phí nền tảng', titleEN: 'Platform Fee' },
        { id: 'dispute', titleVN: 'Tranh chấp và vi phạm', titleEN: 'Disputes and Violations' },
        { id: 'wallet_demo', titleVN: 'Ví crypto (bản demo)', titleEN: 'Crypto Wallet (Demo)' }
      ]
    },
    {
      id: 'ownership',
      titleVN: 'Bản ghi sở hữu on-chain',
      titleEN: 'On-chain Ownership Records',
      icon: Award,
      articles: [
        { id: 'onchain_record', titleVN: 'Bản ghi chứa gì', titleEN: 'What a Record Holds' },
        { id: 'verify', titleVN: 'Tự kiểm chứng', titleEN: 'Verify It Yourself' }
      ]
    },
    {
      id: 'dev',
      titleVN: 'Tài liệu cho nhà phát triển',
      titleEN: 'Developer Portal',
      icon: Code,
      articles: [
        { id: 'api_overview', titleVN: 'Định dạng API', titleEN: 'API Format' },
        { id: 'code_examples', titleVN: 'Đọc AssetRegistry bằng viem', titleEN: 'Reading AssetRegistry with viem' }
      ]
    },
    {
      id: 'faq',
      titleVN: 'Hỏi đáp',
      titleEN: 'FAQ',
      icon: HelpCircle,
      articles: [
        { id: 'troubleshoot', titleVN: 'Câu hỏi thường gặp', titleEN: 'Frequently Asked Questions' }
      ]
    }
  ];

  const docArticles: DocArticle[] = useMemo(() => [
    {
      id: 'overview',
      category: 'intro',
      titleVN: 'Tổng quan về Prova',
      titleEN: 'Prova Overview',
      subVN: 'Sàn mua bán tài sản số và job freelance, thanh toán bằng VND, quyền sở hữu ghi lên Avalanche.',
      subEN: 'A marketplace for digital assets and freelance jobs, paid in VND, with ownership recorded on Avalanche.',
      icon: BookOpen,
      content: [
        {
          sectionTitleVN: 'Prova làm gì',
          sectionTitleEN: 'What Prova does',
          paragraphsVN: [
            'Prova là nơi người sáng tạo bán tài sản số (source code, thiết kế, âm thanh, mô hình 3D) và nơi khách hàng đăng job để thuê freelancer.',
            'Prova đang chạy thử nghiệm: thanh toán VietQR ở chế độ test và chưa nhận tiền thật, ví crypto là bản demo trên Avalanche Fuji testnet.'
          ],
          paragraphsEN: [
            'Prova is where creators sell digital assets (source code, designs, audio, 3D models) and where clients post jobs to hire freelancers.',
            'Prova is in testing: VietQR payments run in test mode and take no real money yet, and the crypto wallet is a demo on the Avalanche Fuji testnet.'
          ],
          bulletPointsVN: [
            'AI Matching: xếp hạng freelancer phù hợp với job, hiểu cả tiếng Việt lẫn tiếng Anh.',
            'Thanh toán VND qua VietQR: tiền được giữ trong thời gian khiếu nại, rồi mới trả cho người bán.',
            'Bản ghi sở hữu on-chain: hash SHA-256 của gói và ví của người bán được đăng ký trong contract AssetRegistry trên Avalanche Fuji (testnet).',
            'Đối chiếu trùng lặp: gói giống hệt một tài sản khác bị chặn. Mã nguồn được so với một kho tham chiếu, chỉ với ngôn ngữ được hỗ trợ; báo cáo của từng tài sản ghi rõ phạm vi.'
          ],
          bulletPointsEN: [
            'AI Matching: ranks freelancers who fit a job, in Vietnamese or English.',
            'VND payments via VietQR: money is held through the claim window before the seller is paid.',
            "On-chain ownership records: the bundle's SHA-256 hash and the seller's wallet are registered in the AssetRegistry contract on Avalanche Fuji (testnet).",
            'Duplicate comparison: a bundle identical to another asset is blocked. Source code is compared with one reference corpus, in supported languages only; each asset report states the scope.'
          ]
        }
      ]
    },
    {
      id: 'principles',
      category: 'intro',
      titleVN: 'Nguyên tắc vận hành',
      titleEN: 'Operating Principles',
      subVN: 'Những điều Prova giữ đúng, kể cả khi không ai kiểm tra.',
      subEN: 'What Prova holds to, even when nobody is checking.',
      icon: Book,
      content: [
        {
          sectionTitleVN: 'Kiểm chứng được thay vì phải tin',
          sectionTitleEN: 'Verifiable instead of trusted',
          paragraphsVN: [
            'Thứ gì kiểm chứng được thì Prova công bố để bạn tự kiểm: hash nội dung tài sản nằm trên Avalanche, còn lịch sử trạng thái mỗi đơn hàng được nối hash và neo gốc Merkle lên chuỗi.'
          ],
          paragraphsEN: [
            "Anything that can be verified is published so you can check it: asset content hashes live on Avalanche, and each order's state history is hash-chained with its Merkle root anchored on-chain."
          ],
          bulletPointsVN: [
            'Tiền thật chỉ đi qua VietQR bằng VND. Ví crypto chỉ chạy trên testnet và không bao giờ quy đổi ra VND.',
            'Không service nào giữ private key của kho tiền. Mọi khoản chi trả do người duyệt thực hiện và ghi lại mã giao dịch.',
            'Giá, người bán và tài khoản nhận tiền luôn lấy từ dữ liệu phía server, không lấy từ trình duyệt.',
            'Sổ cái và lịch sử đơn hàng chỉ ghi thêm, không sửa, không xoá.'
          ],
          bulletPointsEN: [
            'Real money only moves via VietQR in VND. The crypto wallet only runs on testnet and is never converted to VND.',
            'No service holds the treasury private key. Every payout is made by a reviewer who records the transaction reference.',
            'Price, seller and payout account always come from server-side data, never from the browser.',
            'The ledger and order history are append-only: nothing is edited or deleted.'
          ]
        }
      ]
    },
    {
      id: 'account_setup',
      category: 'getting_started',
      titleVN: 'Tạo tài khoản',
      titleEN: 'Create an Account',
      subVN: 'Đăng nhập không cần mật khẩu, không cần cài ví.',
      subEN: 'Passwordless sign-in, no wallet install.',
      icon: Key,
      content: [
        {
          sectionTitleVN: 'Đăng nhập',
          sectionTitleEN: 'Signing in',
          paragraphsVN: [
            'Bạn đăng nhập bằng Google, GitHub hoặc mã gửi qua email. Lần đầu đăng nhập, Prova tạo sẵn một ví nhúng cho tài khoản, nên bạn không phải cài hay quản lý ví riêng.',
            'Bạn có thể liên kết thêm phương thức đăng nhập trong phần Cài đặt để có đường dự phòng. Tài khoản phải giữ ít nhất một phương thức.'
          ],
          paragraphsEN: [
            "Sign in with Google, GitHub or a code sent by email. On first sign-in Prova creates an embedded wallet for the account, so there's no wallet to install or manage.",
            'You can link more login methods in Settings as a backup. An account must keep at least one.'
          ]
        },
        {
          sectionTitleVN: 'Xác minh danh tính',
          sectionTitleEN: 'Identity verification',
          paragraphsVN: [
            'Prova có bước xác minh danh tính (KYC): bạn gửi giấy tờ và ảnh chân dung, nhân viên Prova duyệt thủ công.'
          ],
          paragraphsEN: [
            'Prova has an identity check (KYC): you submit an ID document and a selfie, and Prova staff review them by hand.'
          ]
        }
      ]
    },
    {
      id: 'list_asset',
      category: 'getting_started',
      titleVN: 'Đăng tài sản số',
      titleEN: 'List a Digital Asset',
      subVN: 'Từ lúc tải file lên đến khi có bản ghi sở hữu.',
      subEN: 'From upload to ownership record.',
      icon: FileText,
      content: [
        {
          sectionTitleVN: 'Các bước',
          sectionTitleEN: 'Steps',
          paragraphsVN: ['Khi bạn đăng một tài sản, hệ thống làm lần lượt:'],
          paragraphsEN: ['When you list an asset, the system does the following in order:'],
          bulletPointsVN: [
            'Kiểm tra loại file thật từ nội dung, không tin phần đuôi hay header.',
            'Tính hash SHA-256 của gói đã chuẩn hoá. Gói giống hệt một tài sản khác trên Prova bị từ chối.',
            'Quét gói bằng ClamAV. Gói bị phát hiện mã độc bị từ chối; không phát hiện không có nghĩa là mã vô hại.',
            'So mã nguồn (tree-sitter + winnowing) với một kho tham chiếu không chứa tài sản của Prova. Ngôn ngữ không được hỗ trợ thì không so, và báo cáo ghi là chưa kiểm. Khớp nhiều thì chuyển cho người duyệt. Bản đã sửa của tài sản khác trên Prova chưa phát hiện được.',
            'Mã hoá gói (AES-256-GCM) và lưu trong kho riêng của Prova.',
            'Bạn ký bằng ví để đăng ký hash của gói vào contract AssetRegistry trên Avalanche Fuji (testnet).',
            'Bạn đặt giá bằng VND và mở bán.'
          ],
          bulletPointsEN: [
            'Checks the real file type from its content, not the extension or header.',
            'Computes a SHA-256 hash of the normalised bundle. A bundle identical to another Prova asset is rejected.',
            'Scans the bundle with ClamAV. A detected bundle is rejected; no detection does not mean the code is harmless.',
            'Compares source code (tree-sitter + winnowing) with a reference corpus that holds no Prova assets. Unsupported languages are not compared, and the report says not checked. Close matches go to a reviewer. Modified copies of another Prova asset are not detected yet.',
            'Encrypts the bundle (AES-256-GCM) and keeps it in Prova’s private storage.',
            'You sign with your wallet to register the bundle hash in the AssetRegistry contract on Avalanche Fuji (testnet).',
            'You set a price in VND and publish.'
          ]
        }
      ]
    },
    {
      id: 'post_job',
      category: 'getting_started',
      titleVN: 'Đăng job và thuê freelancer',
      titleEN: 'Post a Job and Hire',
      subVN: 'Đăng job, nhận đề xuất, ký hợp đồng, theo dõi công việc.',
      subEN: 'Post a job, receive proposals, sign a contract, track the work.',
      icon: Users,
      content: [
        {
          sectionTitleVN: 'Quy trình',
          sectionTitleEN: 'Workflow',
          paragraphsVN: ['Một job đi qua các bước:'],
          paragraphsEN: ['A job goes through these steps:'],
          bulletPointsVN: [
            'Đăng job với mô tả, kỹ năng và ngân sách bằng VND. Job bảo mật có thể yêu cầu freelancer ký NDA trước khi xem chi tiết.',
            'AI Matching gợi ý freelancer phù hợp. Bạn có thể mời họ ứng tuyển, hoặc chờ đề xuất.',
            'Chọn đề xuất và ký hợp đồng trên Prova.',
            'Theo dõi công việc trên bảng task của hợp đồng.'
          ],
          bulletPointsEN: [
            'Post the job with a description, skills and a budget in VND. Confidential jobs can require freelancers to sign an NDA before seeing details.',
            'AI Matching suggests freelancers who fit. You can invite them to apply, or wait for proposals.',
            'Pick a proposal and sign a contract on Prova.',
            "Track the work on the contract's task board."
          ]
        }
      ]
    },
    {
      id: 'matching_logic',
      category: 'matching',
      titleVN: 'Cách xếp hạng freelancer',
      titleEN: 'How Freelancers Are Ranked',
      subVN: 'Tìm kiếm văn bản BM25, hỗ trợ tiếng Việt.',
      subEN: 'BM25 text retrieval with Vietnamese support.',
      icon: GitMerge,
      content: [
        {
          sectionTitleVN: 'Thuật toán',
          sectionTitleEN: 'Algorithm',
          paragraphsVN: [
            'Prova xếp hạng hồ sơ freelancer theo mức khớp với mô tả job bằng BM25, một thuật toán tìm kiếm văn bản. Nội dung tiếng Việt được dịch sang tiếng Anh trước khi so khớp, nên job viết bằng tiếng nào cũng tìm được người phù hợp.',
            'Mô hình embedding câu (SBERT) chỉ dùng làm phương án dự phòng. Kết quả là gợi ý: bạn vẫn là người chọn.'
          ],
          paragraphsEN: [
            'Prova ranks freelancer profiles by how well they match the job description using BM25, a text retrieval algorithm. Vietnamese text is translated to English before matching, so a job written in either language finds the right people.',
            'A sentence-embedding model (SBERT) is only a fallback. Results are suggestions: you still make the choice.'
          ]
        }
      ]
    },
    {
      id: 'price_suggestion',
      category: 'matching',
      titleVN: 'Gợi ý giá',
      titleEN: 'Price Suggestions',
      subVN: 'Giá gợi ý dựa trên các tài sản cùng loại.',
      subEN: 'Suggested prices come from similar assets.',
      icon: Activity,
      content: [
        {
          sectionTitleVN: 'Cách tính',
          sectionTitleEN: 'How it works',
          paragraphsVN: [
            'Giá gợi ý lấy trung vị giá của các tài sản trong cùng danh mục con. Đây chỉ là điểm tham khảo, bạn tự quyết giá bán.'
          ],
          paragraphsEN: [
            'The suggested price is the median price of assets in the same subcategory. It is only a reference point: you set the final price.'
          ]
        }
      ]
    },
    {
      id: 'payment_flow',
      category: 'payment',
      titleVN: 'Vòng đời một đơn hàng',
      titleEN: 'Order Lifecycle',
      subVN: 'Từ lúc quét VietQR đến khi người bán nhận tiền.',
      subEN: 'From scanning VietQR to the seller getting paid.',
      icon: Lock,
      content: [
        {
          sectionTitleVN: 'Các trạng thái',
          sectionTitleEN: 'States',
          paragraphsVN: ['Mỗi đơn đi qua các trạng thái sau:'],
          paragraphsEN: ['Each order moves through these states:'],
          bulletPointsVN: [
            'Tạo đơn: Prova hiện mã VietQR có sẵn số tiền và mã đơn.',
            'Thanh toán: bạn quét mã bằng app ngân hàng. Đơn chỉ được ghi nhận đã trả khi ngân hàng gửi webhook có chữ ký.',
            'CLAIM_WINDOW: bạn tải file ngay, và có một khoảng thời gian để kiểm tra, khiếu nại nếu có vấn đề.',
            'COMPLETED: bạn xác nhận, hoặc hết thời gian khiếu nại. Người bán được trả tiền, một phần giữ lại thêm một thời gian ngắn (holdback) rồi trả nốt.',
            'DISPUTED: nếu bạn khiếu nại, nhân viên Prova phân xử. Kết quả là hoàn tiền về đúng nguồn đã trả, hoặc trả cho người bán.'
          ],
          bulletPointsEN: [
            'Created: Prova shows a VietQR code with the amount and order code filled in.',
            'Payment: you scan the code with your bank app. The order only counts as paid when the bank sends a signed webhook.',
            'CLAIM_WINDOW: you can download the files right away and have a period to check them and complain if something is wrong.',
            'COMPLETED: you confirm, or the window ends. The seller is paid, with a portion held back briefly (holdback) and released afterwards.',
            'DISPUTED: if you complain, Prova staff decide. The outcome is a refund to the original source, or payment to the seller.'
          ]
        },
        {
          sectionTitleVN: 'Bằng chứng công khai',
          sectionTitleEN: 'Public proof',
          paragraphsVN: [
            'Mọi thay đổi trạng thái được nối hash, và gốc Merkle được neo lên Avalanche theo định kỳ. Endpoint công khai GET /orders/:id/proof trả bằng chứng, và script verify_proof.py trong repo giúp bạn tự kiểm mà không cần tin Prova.'
          ],
          paragraphsEN: [
            'Every state change is hash-chained, and the Merkle root is anchored on Avalanche periodically. The public endpoint GET /orders/:id/proof returns the proof, and the verify_proof.py script in the repo lets you check it without trusting Prova.'
          ]
        }
      ]
    },
    {
      id: 'fees',
      category: 'payment',
      titleVN: 'Phí nền tảng',
      titleEN: 'Platform Fee',
      subVN: 'Không thu phí tháng. Chỉ thu khi đơn hoàn tất.',
      subEN: 'No monthly fee. Charged only when an order completes.',
      icon: Settings,
      content: [
        {
          sectionTitleVN: 'Mức phí',
          sectionTitleEN: 'Rate',
          paragraphsVN: [
            'Prova thu 8% giá trị mỗi đơn hoàn tất, trừ vào tiền người bán nhận. Người mua trả đúng giá niêm yết. Tạo tài khoản, đăng tài sản và đăng job đều miễn phí.',
            'Ví dụ: đơn 1.000.000 ₫ thì phí là 80.000 ₫, người bán nhận 920.000 ₫.'
          ],
          paragraphsEN: [
            'Prova charges 8% of each completed order, deducted from what the seller receives. The buyer pays the listed price. Creating an account, listing assets and posting jobs are free.',
            'Example: on a 1,000,000 ₫ order the fee is 80,000 ₫ and the seller receives 920,000 ₫.'
          ]
        }
      ]
    },
    {
      id: 'dispute',
      category: 'payment',
      titleVN: 'Tranh chấp và vi phạm',
      titleEN: 'Disputes and Violations',
      subVN: 'Có người xử lý, có quyền kháng nghị.',
      subEN: 'Handled by people, with the right to appeal.',
      icon: ShieldAlert,
      content: [
        {
          sectionTitleVN: 'Tranh chấp đơn hàng',
          sectionTitleEN: 'Order disputes',
          paragraphsVN: [
            'Trong thời gian khiếu nại, người mua mở tranh chấp kèm lý do và bằng chứng. Nhân viên Prova xem xét hai phía rồi quyết định hoàn tiền hay trả cho người bán. Bên không đồng ý có thể kháng nghị.'
          ],
          paragraphsEN: [
            "During the claim window the buyer opens a dispute with a reason and evidence. Prova staff hear both sides and decide whether to refund or pay the seller. Either side can appeal the decision."
          ]
        },
        {
          sectionTitleVN: 'Báo cáo vi phạm bản quyền',
          sectionTitleEN: 'Copyright reports',
          paragraphsVN: [
            'Nếu bạn thấy tài sản sao chép của mình, hãy gửi báo cáo vi phạm. Nhân viên Prova xem xét và có thể tạm gỡ tài sản khỏi chợ. Bản ghi on-chain hiện không tự đổi trạng thái theo báo cáo.'
          ],
          paragraphsEN: [
            'If you find a copy of your work, file a violation report. Prova staff review it and can take the asset off sale meanwhile. The on-chain record does not change with a report today.'
          ]
        }
      ]
    },
    {
      id: 'wallet_demo',
      category: 'payment',
      titleVN: 'Ví crypto (bản demo)',
      titleEN: 'Crypto Wallet (Demo)',
      subVN: 'Chỉ để trình diễn trên testnet, không có giá trị thật.',
      subEN: 'For demonstration on testnet only, with no real value.',
      icon: Globe,
      content: [
        {
          sectionTitleVN: 'Phạm vi',
          sectionTitleEN: 'Scope',
          paragraphsVN: [
            'Kênh thanh toán bằng ví chỉ chạy trên Avalanche Fuji testnet (chain 43113) với AVAX thử nghiệm, không có giá trị và không quy đổi ra VND. Ở môi trường có người dùng thật, kênh này tắt.',
            'Theo pháp luật Việt Nam hiện hành, tiền mã hoá không được dùng làm phương tiện thanh toán. Prova chỉ mở kênh này cho tiền thật khi luật cho phép.'
          ],
          paragraphsEN: [
            'The wallet payment rail only runs on the Avalanche Fuji testnet (chain 43113) with test AVAX that has no value and is never converted to VND. It is turned off wherever real users are.',
            'Under current Vietnamese law, crypto cannot be used as a means of payment. Prova will only open this rail to real money once the law allows it.'
          ]
        }
      ]
    },
    {
      id: 'onchain_record',
      category: 'ownership',
      titleVN: 'Bản ghi sở hữu chứa gì',
      titleEN: 'What an Ownership Record Holds',
      subVN: 'Contract AssetRegistry chỉ lưu cam kết 32 byte, không lưu nội dung.',
      subEN: 'The AssetRegistry contract stores 32-byte commitments, never content.',
      icon: Award,
      content: [
        {
          sectionTitleVN: 'Các trường',
          sectionTitleEN: 'Fields',
          paragraphsVN: [
            'Mỗi tài sản được người bán đăng ký có một bản ghi trong AssetRegistry trên Avalanche Fuji (testnet). Bản ghi không chứa file, điểm số hay kết quả kiểm tra, chỉ chứa:'
          ],
          paragraphsEN: [
            'Every asset its seller registers has a record in AssetRegistry on Avalanche Fuji (testnet). The record holds no files, scores or check results, only:'
          ],
          bulletPointsVN: [
            'owner: địa chỉ ví của chủ sở hữu.',
            'contentHash: SHA-256 của gói tài sản đã chuẩn hoá.',
            'fingerprintRoot, cid, committedAt: có trong contract nhưng Prova chưa dùng, hiện để trống (0).',
            'registeredAt: thời điểm đăng ký.',
            'status: ACTIVE, DISPUTED hoặc REVOKED. Prova chưa gửi lệnh đổi trạng thái, nên tranh chấp hiện chưa hiện trên chuỗi.'
          ],
          bulletPointsEN: [
            "owner: the owner's wallet address.",
            'contentHash: SHA-256 of the normalised asset bundle.',
            'fingerprintRoot, cid, committedAt: part of the contract but not used by Prova yet; empty (0) today.',
            'registeredAt: registration time.',
            'status: ACTIVE, DISPUTED or REVOKED. Prova does not send status changes yet, so a dispute does not show on-chain today.'
          ]
        },
        {
          sectionTitleVN: 'Bước cam kết (chưa bật)',
          sectionTitleEN: 'The commit step (not in use yet)',
          paragraphsVN: [
            'Contract cho phép gửi một cam kết trước khi công khai để khoá mốc thời gian. Prova chưa gửi cam kết này, nên mốc thời gian trên chuỗi là lúc đăng ký. Mốc này cho biết ai đăng ký trên Prova lúc nào, không chứng minh ai là tác giả.'
          ],
          paragraphsEN: [
            'The contract allows a commitment before anything is public, to lock a timestamp. Prova does not send it yet, so the on-chain time is the registration time. It shows who registered on Prova and when, not who the author is.'
          ]
        }
      ]
    },
    {
      id: 'verify',
      category: 'ownership',
      titleVN: 'Tự kiểm chứng',
      titleEN: 'Verify It Yourself',
      subVN: 'Đọc bản ghi của một tài sản thẳng từ blockchain.',
      subEN: 'Read an asset’s record straight from the blockchain.',
      icon: Terminal,
      content: [
        {
          sectionTitleVN: 'Ba bước',
          sectionTitleEN: 'Three steps',
          paragraphsVN: ['Mở /verify?asset=<mã tài sản>, không cần đăng nhập:'],
          paragraphsEN: ['Open /verify?asset=<asset id>, no sign-in needed:'],
          bulletPointsVN: [
            'Trang lấy mã on-chain, contentHash và ví từ bản ghi của Prova.',
            'Trình duyệt của bạn gọi verifyOwnership(assetId, contentHash) trên AssetRegistry. Nếu khớp, contract trả về chủ sở hữu và thời điểm đăng ký. Nếu không khớp, contract trả về địa chỉ 0.',
            'Khi tài sản đã có biên nhận ký số, trình duyệt kiểm chữ ký, chuỗi biên nhận và giao dịch neo, rồi tính lại mã băm của gói bạn đã tải (tối đa 200 MB, tệp không rời máy) để so với biên nhận. contentHash là SHA-256 của tên và nội dung từng file theo thứ tự, không phải SHA-256 của file .zip. Gói lớn hơn hoặc muốn kiểm ngoài trình duyệt: node scripts/verify_asset.mjs <mã tài sản> --file bundle.zip (Node 20, không cần cài thêm gì).'
          ],
          bulletPointsEN: [
            'The page takes the on-chain id, contentHash and wallet from Prova’s record.',
            'Your browser calls verifyOwnership(assetId, contentHash) on AssetRegistry. On a match it returns the owner and the registration time; otherwise it returns the zero address.',
            'When the asset has signed receipts, your browser checks their signatures, chain and anchor transactions, then recomputes the hashes of a bundle you downloaded (up to 200 MB; the file never leaves your device) and compares them with the receipt. contentHash is the SHA-256 of every file name and content in order, not of the .zip file. For larger bundles, or to check outside the browser: node scripts/verify_asset.mjs <asset id> --file bundle.zip (Node 20, nothing to install).'
          ]
        }
      ]
    },
    {
      id: 'api_overview',
      category: 'dev',
      titleVN: 'Định dạng API',
      titleEN: 'API Format',
      subVN: 'Mọi request đi qua API Gateway, trả về cùng một dạng.',
      subEN: 'Every request goes through the API Gateway and returns the same shape.',
      icon: Code,
      content: [
        {
          sectionTitleVN: 'Response envelope',
          sectionTitleEN: 'Response envelope',
          paragraphsVN: [
            'Mọi endpoint trả JSON theo cùng một dạng. Mã trạng thái theo chuẩn REST, cộng thêm 202 khi tác vụ bất đồng bộ đã được nhận, 409 khi trùng, 429 khi vượt rate limit.'
          ],
          paragraphsEN: [
            'Every endpoint returns JSON in the same shape. Status codes follow REST, plus 202 when an async task is accepted, 409 on duplicates and 429 when rate limited.'
          ],
          codeBlock: {
            language: 'json',
            code: `{\n  "success": true,\n  "data": {},\n  "error": null,\n  "meta": { "timestamp": "2026-11-04T00:00:00Z", "request_id": "uuid" }\n}`
          }
        }
      ]
    },
    {
      id: 'code_examples',
      category: 'dev',
      titleVN: 'Đọc AssetRegistry bằng viem',
      titleEN: 'Reading AssetRegistry with viem',
      subVN: 'Kiểm tra quyền sở hữu trực tiếp từ chuỗi.',
      subEN: 'Check ownership straight from the chain.',
      icon: Terminal,
      content: [
        {
          sectionTitleVN: 'Ví dụ',
          sectionTitleEN: 'Example',
          paragraphsVN: [
            'Địa chỉ contract khác nhau theo từng môi trường (biến ASSET_REGISTRY_ADDRESS). Thay giá trị bên dưới bằng địa chỉ của môi trường bạn dùng.'
          ],
          paragraphsEN: [
            'The contract address differs per environment (the ASSET_REGISTRY_ADDRESS variable). Replace the value below with the address for your environment.'
          ],
          codeBlock: {
            language: 'typescript',
            code: `import { createPublicClient, http, parseAbi } from 'viem';\nimport { avalancheFuji } from 'viem/chains';\n\nconst REGISTRY = '0x...'; // ASSET_REGISTRY_ADDRESS\nconst abi = parseAbi([\n  'function verifyOwnership(bytes32 assetId, bytes32 contentHash) view returns (address owner, uint64 since)',\n]);\n\nconst client = createPublicClient({ chain: avalancheFuji, transport: http() });\n\nexport async function verify(assetId: \`0x\${string}\`, contentHash: \`0x\${string}\`) {\n  const [owner, since] = await client.readContract({\n    address: REGISTRY, abi, functionName: 'verifyOwnership', args: [assetId, contentHash],\n  });\n  return owner === '0x0000000000000000000000000000000000000000' ? null : { owner, since };\n}`
          }
        }
      ]
    },
    {
      id: 'troubleshoot',
      category: 'faq',
      titleVN: 'Câu hỏi thường gặp',
      titleEN: 'Frequently Asked Questions',
      subVN: 'Những câu hỏi hay gặp nhất.',
      subEN: 'The questions we hear most.',
      icon: HelpCircle,
      content: [
        {
          sectionTitleVN: 'File của tôi có bị công khai không?',
          sectionTitleEN: 'Is my file public?',
          paragraphsVN: [
            'Không. Gói tài sản được mã hoá và lưu trong kho riêng của Prova, không nằm trên IPFS. Trên chuỗi chỉ có hash, không có nội dung.'
          ],
          paragraphsEN: [
            'No. The bundle is encrypted and kept in Prova’s private storage, not on IPFS. Only the hash is on-chain, never the content.'
          ]
        },
        {
          sectionTitleVN: 'Tôi có cần ví crypto không?',
          sectionTitleEN: 'Do I need a crypto wallet?',
          paragraphsVN: [
            'Không. Prova tạo ví nhúng khi bạn đăng nhập, và thanh toán dùng VietQR bằng VND.'
          ],
          paragraphsEN: [
            'No. Prova creates an embedded wallet when you sign in, and payments use VietQR in VND.'
          ]
        },
        {
          sectionTitleVN: 'Vì sao chưa thanh toán bằng tiền thật được?',
          sectionTitleEN: "Why can't I pay real money yet?",
          paragraphsVN: [
            'Prova đang chạy thử nghiệm. Nhà cung cấp chuyển khoản đang ở chế độ test cho đến khi hoàn tất các yêu cầu pháp lý về trung gian thanh toán.'
          ],
          paragraphsEN: [
            'Prova is in testing. The bank-transfer provider stays in test mode until the legal requirements for payment intermediaries are met.'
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
                <span className="text-[11px] font-bold bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/25 px-2 py-0.5 rounded-md tracking-wider">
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
                placeholder={lang === 'VN' ? "Tìm tài liệu, API, hướng dẫn..." : "Search docs, APIs, guides..."}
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
            placeholder={lang === 'VN' ? "Tìm tài liệu, API, hướng dẫn..." : "Search docs, APIs, guides..."}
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
                      <span className="text-sm font-bold text-text-primary tracking-tight">Prova <span className="text-[10px] text-brand-cobalt bg-brand-cobalt/10 px-1.5 py-0.5 rounded border border-brand-cobalt/20">DOCS</span></span>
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
              <span className="text-xs text-brand-cobalt font-bold">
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
                  {lang === 'VN' ? 'Bản thử nghiệm trên testnet' : 'Testnet beta'}
                </span>
                <span className="text-[11px] text-text-muted leading-normal mt-0.5 block max-w-xl">
                  {lang === 'VN' 
                    ? 'VietQR đang ở chế độ test và ví crypto chỉ là demo trên Avalanche Fuji. Tài liệu này mô tả đúng hệ thống đang chạy; chỗ nào thay đổi sẽ được cập nhật tại đây.' 
                    : 'VietQR runs in test mode and the crypto wallet is a demo on Avalanche Fuji. These docs describe the running system and are updated here when it changes.'}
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
