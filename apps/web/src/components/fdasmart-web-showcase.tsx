import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Archive,
  Bot,
  ChevronRight,
  Clock,
  Code,
  DollarSign,
  FileBadge,
  FileText,
  Image as ImageIcon,
  Lock,
  Megaphone,
  MessageCircle,
  Music,
  Palette,
  PenTool,
  Play,
  RefreshCw,
  Rocket,
  Shield,
  Sparkles,
  Upload,
  User,
  Users,
  Video,
  Zap
} from "lucide-react";

type IconCard = {
  icon: LucideIcon;
  title: string;
  text?: string;
  href?: string;
};

type MatchProfile = {
  name: string;
  role: string;
  score: string;
  avatar: string;
};

const navItems = [
  { label: "Trang chủ", href: "/" },
  { label: "Dự án", href: "/home" },
  { label: "Freelancer", href: "/ai-matching" },
  { label: "Tài sản số", href: "/nft-ownership" },
  { label: "Bảng điều khiển", href: "/showcase" }
];

const categories: IconCard[] = [
  { icon: PenTool, title: "Thiết kế đồ họa" },
  { icon: Code, title: "Lập trình & Dev" },
  { icon: FileText, title: "Viết nội dung" },
  { icon: Music, title: "Âm nhạc & Audio" },
  { icon: Video, title: "Video & Animation" },
  { icon: Megaphone, title: "Marketing số" }
];

const benefits: IconCard[] = [
  { icon: Shield, title: "Chuẩn hóa bản quyền", text: "Theo tiêu chuẩn NFT" },
  { icon: RefreshCw, title: "Chuyển nhượng dễ dàng", text: "An toàn, minh bạch" },
  { icon: Archive, title: "Lưu trữ vĩnh viễn", text: "Trên blockchain" },
  { icon: Clock, title: "Giá trị dài hạn", text: "Tài sản số của bạn, giá trị thật" }
];

const matches: MatchProfile[] = [
  { name: "Minh Anh", role: "UI/UX Designer", score: "98%", avatar: "MA" },
  { name: "Hoàng Nam", role: "UI/UX Designer", score: "95%", avatar: "HN" },
  { name: "Tuấn Đạt", role: "Product Designer", score: "93%", avatar: "TĐ" }
];

function FDALogo({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="fda-logo-mark" aria-hidden="true">
        <span />
      </div>
      <span className={dark ? "text-[18px] font-extrabold text-white" : "text-[18px] font-extrabold text-text-primary"}>
        FDA<span className={dark ? "text-white" : "text-text-primary"}>Smart</span>
      </span>
    </div>
  );
}

function TopNav({ dark = false, compact = false, currentPath = "/" }: { dark?: boolean; compact?: boolean; currentPath?: string }) {
  return (
    <div className="flex items-center justify-between">
      <FDALogo dark={dark} />
      {!compact && (
        <nav className="hidden items-center gap-8 text-[11px] font-semibold lg:flex">
          {navItems.map((item) => {
            const active = item.href === currentPath;

            return (
              <Link
                className={
                  dark
                    ? active
                      ? "border-b-2 border-primary pb-2 text-white"
                      : "text-white/70"
                    : active
                      ? "text-text-primary"
                      : "text-text-secondary"
                }
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
      <div className="flex items-center gap-4">
        {!dark && compact ? (
          <button className="rounded-pill border border-border px-3 py-2 text-[11px] font-semibold text-text-primary">VN⌄</button>
        ) : (
          <Link className="rounded-lg bg-gradient-primary px-5 py-3 text-[11px] font-bold text-white shadow-button" href="/ai-matching">
            Đăng dự án
          </Link>
        )}
        {!compact && (
          <>
            <MessageCircle className={dark ? "h-5 w-5 text-white" : "h-5 w-5 text-text-primary"} />
            <div className="fda-avatar">A</div>
          </>
        )}
      </div>
    </div>
  );
}

function PrimaryButton({ children, href }: { children: string; href?: string }) {
  const className = "rounded-md bg-gradient-primary px-8 py-4 text-[13px] font-bold text-white shadow-button";

  return href ? (
    <Link className={className} href={href}>
      {children}
    </Link>
  ) : (
    <button className={className}>{children}</button>
  );
}

function SecondaryButton({ children, dark = false, href }: { children: string; dark?: boolean; href?: string }) {
  const className = dark
    ? "rounded-md border border-white/35 px-8 py-4 text-[13px] font-bold text-white/95 transition-colors hover:bg-white/10"
    : "rounded-md border border-primary/45 bg-white px-8 py-4 text-[13px] font-bold text-primary transition-colors hover:bg-primary/5";

  return href ? (
    <Link className={className} href={href}>
      {children}
    </Link>
  ) : (
    <button className={className}>{children}</button>
  );
}

function CubeLogo() {
  return (
    <div className="cube-logo">
      <div className="cube-logo-inner">F</div>
    </div>
  );
}

function Web3Scene({ dark = false, orbit = false }: { dark?: boolean; orbit?: boolean }) {
  return (
    <div className={dark ? "web3-scene web3-scene-dark" : "web3-scene"}>
      <div className="scene-glow" />
      {orbit && (
        <>
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
        </>
      )}
      <div className="scene-card scene-card-left">
        <ImageIcon className="h-8 w-8" />
      </div>
      <div className="scene-card scene-card-right">
        <span />
        <span />
        <span />
      </div>
      <div className="scene-platform">
        <div className="platform-ring" />
        <CubeLogo />
      </div>
      <div className="shield-card">
        <Shield className="h-8 w-8" />
      </div>
      <div className="mini-node node-one" />
      <div className="mini-node node-two" />
      <div className="mini-node node-three" />
    </div>
  );
}

export function LightLanding() {
  const featureItems: IconCard[] = [
    { icon: Bot, title: "AI Matching", text: "Kết nối đúng người đúng dự án", href: "/ai-matching" },
    { icon: Shield, title: "Smart Contract", text: "Thanh toán an toàn, minh bạch", href: "/home" },
    { icon: FileBadge, title: "NFT Ownership", text: "Bản quyền số vĩnh viễn", href: "/nft-ownership" }
  ];

  return (
    <section className="screen-card light-landing">
      <div className="absolute left-[6.6%] top-[6.2%] right-[6%] z-20">
        <TopNav compact currentPath="/" />
      </div>
      <div className="absolute left-[6.6%] top-[21%] z-20 max-w-[330px]">
        <h1 className="text-[30px] font-extrabold leading-[1.18] tracking-[-1.2px] text-text-primary">
          Freelance Digital Assets
          <br />
          phi tập trung
          <br />
          <span className="bg-gradient-primary-h bg-clip-text text-transparent">Tương lai thuộc về bạn</span>
        </h1>
        <p className="mt-7 text-[14px] leading-[1.75] text-text-secondary">
          Ứng dụng Smart Contract, AI Matching và NFT Ownership trong thị trường tài sản số
        </p>
        <div className="mt-7 flex gap-5">
          <PrimaryButton href="/home">Bắt đầu ngay</PrimaryButton>
          <SecondaryButton href="/ai-matching">Tìm hiểu thêm</SecondaryButton>
        </div>
      </div>
      <div className="absolute bottom-[14.6%] left-[6.3%] z-20 grid w-[42%] grid-cols-3 gap-10">
        {featureItems.map((item) => (
          <Link href={item.href ?? "/"} key={item.title} className="block space-y-3 transition-transform hover:-translate-y-1">
            <div className="feature-outline-icon">
              <item.icon className="h-6 w-6" />
            </div>
            <h3 className="text-[11px] font-extrabold text-text-primary">{item.title}</h3>
            <p className="text-[10px] leading-[1.55] text-text-secondary">{item.text}</p>
          </Link>
        ))}
      </div>
      <div className="absolute right-[4%] top-[7%] h-[78%] w-[54%]">
        <Web3Scene />
      </div>
      <div className="absolute bottom-[8%] left-1/2 text-center text-[10px] text-text-secondary">
        <div className="mx-auto mb-2 flex h-4 w-4 items-center justify-center rounded-full border border-text-hint">↓</div>
        Cuộn xuống
      </div>
    </section>
  );
}

function StatCard({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.075] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/25 text-secondary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-[18px] font-extrabold text-white">{value}</div>
          <div className="text-[10px] leading-tight text-white/65">{label}</div>
        </div>
      </div>
    </div>
  );
}

export function DarkLanding() {
  return (
    <section className="screen-card dark-landing">
      <div className="absolute left-[4.7%] right-[3.7%] top-[6%] z-20">
        <TopNav dark currentPath="/home" />
      </div>
      <div className="absolute left-[4.8%] top-[21%] z-20 max-w-[375px]">
        <h2 className="text-[28px] font-extrabold leading-[1.2] tracking-[-0.8px] text-white">
          Nền tảng Freelance
          <br />
          Digital Assets phi tập trung
        </h2>
        <p className="mt-4 max-w-[330px] text-[13px] leading-[1.65] text-white/75">
          AI kết nối thông minh — Smart Contract bảo đảm
          <br />
          NFT xác lập bản quyền — Minh bạch và vĩnh viễn
        </p>
        <div className="mt-8 flex gap-4">
          <PrimaryButton href="/ai-matching">Đăng dự án ngay</PrimaryButton>
          <SecondaryButton dark href="/ai-matching">Khám phá freelancer</SecondaryButton>
        </div>
      </div>
      <div className="absolute right-[6.5%] top-[10%] h-[46%] w-[46%]">
        <Web3Scene dark orbit />
        <Link className="orbit-label label-ai" href="/ai-matching">
          <Bot className="h-7 w-7" />
          <span>AI Matching</span>
        </Link>
        <Link className="orbit-label label-contract" href="/home">
          <Shield className="h-7 w-7" />
          <span>Smart Contract</span>
        </Link>
        <Link className="orbit-label label-nft" href="/nft-ownership">
          <FileBadge className="h-7 w-7" />
          <span>NFT Ownership</span>
        </Link>
      </div>
      <div className="absolute bottom-[14%] left-[4.8%] right-[5%] grid grid-cols-4 gap-4">
        <StatCard icon={Users} value="12,458+" label="Freelancer đang hoạt động" />
        <StatCard icon={Shield} value="8,932+" label="Dự án đã hoàn thành" />
        <StatCard icon={DollarSign} value="$4.2M+" label="Thanh toán an toàn" />
        <StatCard icon={Rocket} value="98.7%" label="Hài lòng từ khách hàng" />
      </div>
      <div className="absolute bottom-0 left-0 right-0 rounded-b-[10px] bg-white px-[4.8%] py-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[15px] font-extrabold text-text-primary">Danh mục phổ biến</h3>
          <span className="text-[11px] font-semibold text-primary">Xem tất cả</span>
        </div>
        <div className="grid grid-cols-7 gap-3">
          {categories.map((item) => (
            <Link className="category-card" href="/ai-matching" key={item.title}>
              <item.icon className="h-8 w-8" />
              <span>{item.title}</span>
            </Link>
          ))}
          <div className="flex items-center justify-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-primary">
              <ChevronRight className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureLine({ icon: Icon, title, text }: IconCard) {
  return (
    <div className="flex gap-4">
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-primary">
        <Icon className="h-6 w-6" />
      </div>
      <div>
        <h3 className="text-[12px] font-extrabold text-text-primary">{title}</h3>
        <p className="mt-1 text-[11px] leading-[1.6] text-text-secondary">{text}</p>
      </div>
    </div>
  );
}

function RequestCard() {
  return (
    <div className="match-request-card">
      <div className="text-[12px] font-bold text-text-primary">Yêu cầu dự án</div>
      {[0, 1].map((item) => (
        <div className="mt-5 flex items-start gap-4" key={item}>
          <span className="mt-1 h-4 w-4 rounded-full border border-primary/45" />
          <div className="flex-1 space-y-3">
            <div className="h-3 w-full rounded-pill bg-primary/8" />
            <div className="h-3 w-3/4 rounded-pill bg-primary/8" />
          </div>
        </div>
      ))}
      <div className="mt-5 flex gap-2">
        <span className="rounded-md bg-primary/10 px-3 py-2 text-[9px] font-bold text-primary">Thiết kế UI/UX</span>
        <span className="rounded-md bg-primary/10 px-3 py-2 text-[9px] font-bold text-primary">Figma</span>
      </div>
      <Link className="mt-5 flex w-full justify-center rounded-md bg-gradient-primary py-4 text-[12px] font-extrabold text-white shadow-button" href="/nft-ownership">
        Tìm freelancer
      </Link>
    </div>
  );
}

function MatchListCard() {
  return (
    <div className="match-list-card">
      <h3 className="mb-5 text-[15px] font-extrabold text-text-primary">Kết quả gợi ý</h3>
      <div className="space-y-3">
        {matches.map((match) => (
          <div className="match-row" key={match.name}>
            <div className="fda-avatar fda-avatar-photo">{match.avatar}</div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold text-text-primary">{match.name}</div>
              <div className="text-[9px] text-text-secondary">{match.role}</div>
            </div>
            <div className="text-right">
              <div className="text-[13px] font-extrabold text-success">{match.score}</div>
              <div className="text-[9px] text-success">phù hợp</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 flex justify-center">
        <div className="flex items-center gap-2 rounded-lg bg-primary/10 px-4 py-3 text-[11px] font-bold text-primary">
          <Sparkles className="h-4 w-4" />
          AI Matching Score
        </div>
      </div>
    </div>
  );
}

export function AIMatchingPage() {
  const lines: IconCard[] = [
    { icon: Zap, title: "Phân tích đa chiều", text: "Kỹ năng, kinh nghiệm, portfolio, đánh giá" },
    { icon: Users, title: "Gợi ý tức thì", text: "Top freelancer phù hợp trong vài giây" },
    { icon: Sparkles, title: "Học máy liên tục", text: "Càng dùng càng chính xác" }
  ];
  const aiBenefits: IconCard[] = [
    { icon: Clock, title: "Tiết kiệm thời gian", text: "Tìm đúng người nhanh hơn" },
    { icon: Zap, title: "Tăng hiệu quả", text: "Dự án hoàn thành chất lượng" },
    { icon: DollarSign, title: "Giảm chi phí", text: "Tối ưu ngân sách cho bạn" },
    { icon: Shield, title: "Minh bạch", text: "Dữ liệu on-chain, không thể giả mạo" }
  ];

  return (
    <section className="screen-card feature-page">
      <div className="absolute left-[4.8%] right-[4.8%] top-[5.5%] z-20">
        <TopNav currentPath="/ai-matching" />
      </div>
      <div className="absolute left-[4.8%] top-[17%] z-20 text-[10px] text-text-secondary">
        Trang chủ <span className="mx-2">›</span> Dịch vụ <span className="mx-2">›</span>{" "}
        <span className="font-bold text-text-primary">AI Matching</span>
      </div>
      <div className="absolute left-[4.8%] top-[23%] z-20 max-w-[360px]">
        <h2 className="text-[26px] font-extrabold tracking-[-0.6px] text-text-primary">AI Matching</h2>
        <p className="mt-3 text-[17px] font-extrabold text-primary">Kết nối thông minh – Chính xác tuyệt đối</p>
        <p className="mt-5 text-[12px] leading-[1.75] text-text-secondary">
          AI của FDASmart phân tích yêu cầu dự án, kỹ năng, portfolio và lịch sử làm việc để gợi ý freelancer phù hợp nhất
          trong vài giây.
        </p>
        <div className="mt-7 space-y-5">
          {lines.map((item) => (
            <FeatureLine key={item.title} {...item} />
          ))}
        </div>
        <Link className="mt-7 inline-flex rounded-md bg-gradient-primary px-8 py-4 text-[12px] font-bold text-white shadow-button" href="/nft-ownership">
          Trải nghiệm ngay
        </Link>
      </div>
      <div className="absolute right-[11.8%] top-[24%] z-20 flex items-start gap-4">
        <RequestCard />
        <MatchListCard />
      </div>
      <div className="particle-wave" />
      <div className="absolute bottom-[6.8%] left-[4.8%] right-[5%] grid grid-cols-4 rounded-lg border border-border/80 bg-white/80 p-6 shadow-card backdrop-blur-xl">
        {aiBenefits.map((item) => (
          <div className="flex items-center gap-4" key={item.title}>
            <div className="benefit-icon">
              <item.icon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold text-text-primary">{item.title}</div>
              <div className="mt-1 text-[10px] text-text-secondary">{item.text}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function NFTCard() {
  const metadata = [
    ["Token ID", "#FDAS-2024-0001"],
    ["Blockchain", "Polygon"],
    ["Owner", "0x8a3F...782e"],
    ["Minted At", "20/05/2024 14:30"]
  ];

  return (
    <div className="nft-ownership-card">
      <div className="flex gap-6">
        <div className="nft-preview">
          <div className="play-button">
            <Play className="h-5 w-5 fill-white" />
          </div>
        </div>
        <div className="flex-1">
          <div className="mb-2 flex items-start justify-between">
            <div>
              <h3 className="text-[17px] font-extrabold text-text-primary">Brand Identity Design</h3>
              <p className="mt-1 text-[11px] text-text-secondary">by Minh Anh</p>
            </div>
            <span className="rounded-pill bg-primary/10 px-3 py-2 text-[10px] font-bold text-primary">Verified</span>
          </div>
          <div className="mt-5 grid grid-cols-[88px_1fr] gap-y-3 text-[11px]">
            {metadata.map(([label, value]) => (
              <div className="contents" key={label}>
                <span className="text-text-secondary">{label}</span>
                <span className="font-bold text-text-primary">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-7 border-t border-divider pt-5">
        <h4 className="mb-4 text-[13px] font-extrabold text-text-primary">Lịch sử sở hữu</h4>
        {[
          ["0x8a3F...782e", "20/05/2024", "Mint"],
          ["0x3c91...a7D8", "25/05/2024", "Transfer"],
          ["0x7f2E...c981", "01/06/2024", "Transfer"]
        ].map((row) => (
          <div className="grid grid-cols-[26px_1fr_90px_70px] items-center gap-3 py-3 text-[11px]" key={row[0] + row[1]}>
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="h-3.5 w-3.5" />
            </div>
            <code className="font-mono text-text-primary">{row[0]}</code>
            <span className="text-text-secondary">{row[1]}</span>
            <span className="font-bold text-primary">{row[2]}</span>
          </div>
        ))}
      </div>
      <div className="nft-shield">
        <span>NFT</span>
      </div>
    </div>
  );
}

export function NFTOwnershipPage() {
  const lines: IconCard[] = [
    { icon: Upload, title: "Mint NFT dễ dàng", text: "Chỉ 1 click để tạo NFT cho tài sản" },
    { icon: Lock, title: "Sở hữu minh bạch", text: "Lịch sử chuyển nhượng on-chain" },
    { icon: Shield, title: "Bảo vệ bản quyền", text: "Không thể sao chép, không thể chối bỏ" }
  ];

  return (
    <section className="screen-card feature-page nft-page">
      <div className="absolute left-[4.8%] right-[4.8%] top-[5.5%] z-20">
        <TopNav currentPath="/nft-ownership" />
      </div>
      <div className="absolute left-[4.8%] top-[17%] z-20 text-[10px] text-text-secondary">
        Trang chủ <span className="mx-2">›</span> Dịch vụ <span className="mx-2">›</span>{" "}
        <span className="font-bold text-text-primary">NFT Ownership</span>
      </div>
      <div className="absolute left-[4.8%] top-[24%] z-20 max-w-[360px]">
        <h2 className="text-[26px] font-extrabold tracking-[-0.6px] text-text-primary">NFT Ownership</h2>
        <p className="mt-3 text-[17px] font-extrabold text-primary">Bản quyền số – Minh bạch – Vĩnh viễn</p>
        <p className="mt-5 text-[12px] leading-[1.75] text-text-secondary">
          Mỗi tài sản số trên FDASmart được mint thành NFT, xác lập quyền sở hữu rõ ràng trên blockchain.
        </p>
        <div className="mt-8 space-y-6">
          {lines.map((item) => (
            <FeatureLine key={item.title} {...item} />
          ))}
        </div>
        <Link className="mt-8 inline-flex rounded-md bg-gradient-primary px-8 py-4 text-[12px] font-bold text-white shadow-button" href="/">
          Tìm hiểu thêm
        </Link>
      </div>
      <div className="absolute right-[4.5%] top-[20%] z-20 w-[47%]">
        <NFTCard />
      </div>
      <div className="particle-wave nft-wave" />
      <div className="absolute bottom-[6%] left-[4.8%] right-[5%] grid grid-cols-4 gap-7 rounded-lg border border-border/80 bg-white/80 p-6 shadow-card backdrop-blur-xl">
        {benefits.map((item) => (
          <div className="flex items-center gap-4" key={item.title}>
            <div className="benefit-icon">
              <item.icon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold text-text-primary">{item.title}</div>
              <div className="mt-1 text-[10px] text-text-secondary">{item.text}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FDASmartWebShowcase() {
  return (
    <main className="showcase-bg min-h-screen p-3 font-sans">
      <div className="mx-auto grid max-w-[1536px] gap-3 xl:grid-cols-2">
        <LightLanding />
        <DarkLanding />
        <AIMatchingPage />
        <NFTOwnershipPage />
      </div>
    </main>
  );
}
