'use client';

import React from 'react';
import Image from 'next/image';
import {
  ArrowRight, AudioLines, Box, BriefcaseBusiness, Code2, FileCode2,
  FileImage, FileText, Fingerprint, Layers3, Search, ShieldCheck,
  ShoppingBag, Sparkles, Upload, UserRound, Wallet,
} from 'lucide-react';

import { landingActionHref, type LandingAction, type LandingActionsProps } from './landing-types';
import styles from './landing-content.module.css';

type Translate = (vn: string, en: string) => string;
type AssetKind = 'ribbon' | 'peak' | 'code' | 'cube' | 'audio';

const assets: { title: string; format: string; kind: AssetKind }[] = [
  { title: 'Web3 Dashboard UI', format: 'FIG', kind: 'ribbon' },
  { title: 'Blue Motion Study', format: 'PNG', kind: 'peak' },
  { title: 'Glass Geometry', format: 'GLB', kind: 'cube' },
  { title: 'Orbit Sound Pack', format: 'WAV', kind: 'audio' },
  { title: 'Smart Contract Kit', format: 'SOL', kind: 'code' },
];

function ActionLink({ action, onAction, children, primary = false, className = '' }: {
  action: LandingAction;
  onAction: LandingActionsProps['onAction'];
  children: React.ReactNode;
  primary?: boolean;
  className?: string;
}) {
  return (
    <a
      href={landingActionHref(action)}
      className={`${primary ? styles.primaryAction : styles.textAction} ${className}`}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onAction(action);
      }}
    >
      {children}
      {!primary && <ArrowRight size={18} aria-hidden="true" />}
    </a>
  );
}

function AssetCover({ kind }: { kind: AssetKind }) {
  return (
    <div className={`${styles.assetCover} ${styles[kind]}`} aria-hidden="true">
      {(kind === 'ribbon' || kind === 'peak') && (
        <Image
          src={`/images/showcase/${kind === 'ribbon' ? 'blue-ribbon' : 'crystal-peak'}.webp`}
          alt=""
          width={360}
          height={260}
          unoptimized
          sizes="(max-width: 600px) 40vw, 180px"
        />
      )}
      {kind === 'code' && (
        <div className={styles.codeArt}>
          <Code2 size={18} />
          <span>contract Asset {'{'}</span>
          <span>&nbsp; function mint()</span>
          <span>&nbsp; &nbsp; public {'{ … }'}</span>
          <span>{'}'}</span>
        </div>
      )}
      {kind === 'cube' && <div className={styles.cubeArt}><Box strokeWidth={1} /><span /><span /></div>}
      {kind === 'audio' && <div className={styles.waveArt}>{[16, 28, 18, 46, 66, 36, 52, 24, 72, 46, 28, 56, 38, 20, 42, 26, 14].map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}</div>}
    </div>
  );
}

function UploadPreview({ t }: { t: Translate }) {
  return (
    <div className={styles.illustration} data-illustration="upload">
      <div className={styles.fragmentHeader}><FileText size={18} /><span>{t('Tải lên tài sản số', 'Upload a digital asset')}</span></div>
      <div className={styles.uploadBody}>
        <div className={styles.uploadArea}><Upload size={27} /><span>{t('Tệp gốc của bạn', 'Your original files')}</span></div>
        <div className={styles.fileTypes}>
          <span><FileCode2 size={17} /> SOL</span>
          <span><FileImage size={17} /> FIG</span>
          <span><AudioLines size={17} /> WAV</span>
        </div>
      </div>
    </div>
  );
}

function BrowsePreview({ t }: { t: Translate }) {
  return (
    <div className={styles.illustration} data-illustration="browse">
      <div className={styles.searchPreview}><Search size={17} /><span>{t('Tìm tài sản số', 'Find digital assets')}</span></div>
      <div className={styles.miniCategories}><span>{t('Mã nguồn', 'Source code')}</span><span>{t('Thiết kế', 'Design')}</span><span>3D</span><span>{t('Âm thanh', 'Audio')}</span></div>
      <div className={styles.miniAssets}>{assets.map((asset) => <AssetCover key={asset.kind} kind={asset.kind} />)}</div>
    </div>
  );
}

function ProjectPreview({ t }: { t: Translate }) {
  return (
    <div className={`${styles.illustration} ${styles.projectPreview}`} data-illustration="project">
      <div className={styles.fragmentHeader}><BriefcaseBusiness size={19} /><span>{t('Dự án của bạn', 'Your project')}</span></div>
      <div className={styles.projectRail}>
        {[t('Yêu cầu', 'Brief'), t('Hợp đồng', 'Contract'), t('Bàn giao', 'Delivery')].map((label, i) => <div key={label}><span>{String(i + 1).padStart(2, '0')}</span><small>{label}</small></div>)}
      </div>
    </div>
  );
}

function MatchingPreview({ t }: { t: Translate }) {
  return (
    <div className={`${styles.illustration} ${styles.matchingPreview}`} data-illustration="matching">
      <div className={styles.fragmentHeader}><Sparkles size={17} /><span>{t('Kỹ năng cần thiết', 'Required skills')}</span></div>
      <div className={styles.skillTags}><span>Solidity</span><span>UI/UX</span><span>React</span></div>
      <div className={styles.matchingFlow}><Search size={18} /><span>{t('Kỹ năng & kinh nghiệm', 'Skills & experience')}</span></div>
      <div className={styles.languagePair}><span>{t('Tiếng Việt', 'Vietnamese')}</span><span>↔</span><span>English</span></div>
    </div>
  );
}

function MarketplacePreview({ t }: { t: Translate }) {
  return (
    <div className={styles.marketplacePreview} data-testid="marketplace-preview" data-illustration="marketplace">
      <div className={styles.marketplaceBar}>
        <span className={styles.previewBrand}><Layers3 size={20} />Prova</span>
        <span className={styles.previewTab}>Marketplace</span>
        <span className={styles.previewSearch}><Search size={15} />{t('Tìm tài sản', 'Search assets')}</span>
      </div>
      <div className={styles.marketplaceBody}>
        <div className={styles.previewSidebar}>
          <strong>{t('Danh mục', 'Categories')}</strong>
          {[t('Tất cả', 'All assets'), t('Mã nguồn', 'Source code'), t('Thiết kế', 'Design'), t('Mô hình 3D', '3D models'), t('Âm thanh', 'Audio')].map((label, i) => <span key={label} className={i === 0 ? styles.selectedCategory : ''}>{label}</span>)}
        </div>
        <ul className={styles.assetList}>
          {assets.map((asset) => <li key={asset.title}><AssetCover kind={asset.kind} /><div className={styles.assetLabel}><strong>{asset.title}</strong><span>{asset.format}</span></div></li>)}
        </ul>
      </div>
    </div>
  );
}

export default function LandingContent({ lang, onAction }: LandingActionsProps) {
  const t: Translate = (vn, en) => lang === 'VN' ? vn : en;
  const audiences = [
    { title: 'Freelancers', description: t('Bán tài sản số và nhận dự án phù hợp với kỹ năng.', 'Sell digital assets and find projects that fit your skills.'), action: 'sell' as const, label: t('Bắt đầu bán', 'Start selling'), icon: UserRound, preview: <UploadPreview t={t} /> },
    { title: t('Khách hàng', 'Clients'), description: t('Mua tài sản số hoặc tìm freelancer cho công việc của bạn.', 'Buy digital assets or find a freelancer for your work.'), action: 'marketplace' as const, label: t('Khám phá Marketplace', 'Explore Marketplace'), icon: ShoppingBag, preview: <BrowsePreview t={t} /> },
    { title: t('Doanh nghiệp & studio', 'Businesses & studios'), description: t('Thuê freelancer, quản lý dự án, hợp đồng và bàn giao.', 'Hire freelancers and manage projects, contracts and delivery.'), action: 'post-project' as const, label: t('Đăng dự án', 'Post a project'), icon: Layers3, preview: <ProjectPreview t={t} /> },
  ];
  const steps = [
    { title: t('Đăng tài sản số', 'List a digital asset'), description: t('Tải tệp gốc và tạo fingerprint.', 'Upload original files and create a fingerprint.'), icon: Upload },
    { title: 'AI Matching', description: t('Tìm freelancer theo kỹ năng.', 'Find freelancers by their skills.'), icon: Sparkles },
    { title: t('Ký quỹ đến khi nghiệm thu', 'Escrow until acceptance'), description: t('Giữ tiền đến khi bạn nghiệm thu.', 'Funds are held until you accept the work.'), icon: ShieldCheck },
    { title: t('Bằng chứng sở hữu on-chain', 'On-chain ownership record'), description: t('Tra cứu bản ghi trên Fuji testnet.', 'Look up the record on Fuji testnet.'), icon: Fingerprint },
  ];

  return (
    <div className={styles.content}>
      <section className={styles.audiences} aria-labelledby="landing-audiences-title">
        <div className={styles.wrap}>
          <h2 id="landing-audiences-title" className={styles.sectionTitle}>{t('Prova dành cho bạn', 'Prova is for you')}</h2>
          <div className={styles.audienceRows}>
            {audiences.map(({ title, description, action, label, icon: Icon, preview }) => (
              <article className={styles.audienceRow} key={action}>
                <div className={styles.audienceCopy}>
                  <div className={styles.roleIcon}><Icon size={27} strokeWidth={1.6} aria-hidden="true" /></div>
                  <div><h3>{title}</h3><p>{description}</p><ActionLink action={action} onAction={onAction} primary>{label}</ActionLink></div>
                </div>
                <div className={styles.audienceVisual}>{preview}</div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="solutions" className={styles.values} aria-labelledby="landing-values-title">
        <div className={styles.wrap}>
          <h2 id="landing-values-title" className={styles.sectionTitle}>{t('Từ tìm người đến bàn giao tài sản', 'From finding talent to asset delivery')}</h2>
          <article id="products" className={styles.marketplaceFeature}>
            <div className={styles.marketplaceCopy}>
              <h3>Digital Asset Marketplace</h3>
              <p>{t('Khám phá mã nguồn, thiết kế, mô hình 3D, nghệ thuật số và âm thanh.', 'Find source code, designs, 3D models, digital art and audio.')}</p>
              <ActionLink action="marketplace" onAction={onAction}>{t('Khám phá tài sản số', 'Explore digital assets')}</ActionLink>
            </div>
            <MarketplacePreview t={t} />
          </article>

          <div className={styles.featureGrid}>
            <article className={styles.feature}>
              <div className={styles.featureCopy}>
                <h3>AI-powered Freelancer Matching</h3>
                <p>{t('AI gợi ý freelancer theo kỹ năng và kinh nghiệm, hỗ trợ tiếng Việt.', 'AI suggests freelancers by skills and experience, with Vietnamese support.')}</p>
                <ActionLink action="matching" onAction={onAction}>{t('Tìm freelancer', 'Find a freelancer')}</ActionLink>
              </div>
              <div className={styles.featureVisual}><MatchingPreview t={t} /></div>
            </article>

            <article className={styles.feature}>
              <div className={styles.featureCopy}>
                <h3>NFT Ownership &amp; Verification</h3>
                <p>{t('Tra cứu mã tài sản và bản ghi sở hữu trên blockchain.', 'Look up an asset identifier and its ownership record on the blockchain.')}</p>
              </div>
              <div className={styles.featureVisual}>
                <div className={`${styles.illustration} ${styles.ownershipPreview}`} data-illustration="ownership">
                  <div className={styles.registryLabel}><FileText size={17} /><span>AssetRegistry · Fuji testnet</span></div>
                  <div className={styles.fingerprint}><Fingerprint size={38} strokeWidth={1.4} /><strong>SHA-256 + IPFS</strong></div>
                  <div className={styles.lookupLabel}><Search size={16} /><span>{t('Tra cứu bản ghi', 'Look up a record')}</span></div>
                </div>
              </div>
            </article>

            <article id="escrow" className={styles.feature}>
              <div className={styles.featureCopy}>
                <h3>Smart Contract &amp; Transaction Transparency</h3>
                <p>{t('Theo dõi lịch sử giao dịch và trạng thái ký quỹ.', 'Follow transaction history and the status of funds held in escrow.')}</p>
                <div className={styles.paymentRails}><span><ShieldCheck size={16} />VietQR · Test</span><span><Wallet size={16} />{t('Ví crypto · Demo Fuji', 'Crypto wallet · Fuji demo')}</span></div>
              </div>
              <div className={styles.featureVisual}>
                <div className={`${styles.illustration} ${styles.escrowPreview}`} data-illustration="escrow">
                  <div className={styles.fragmentHeader}><ShieldCheck size={18} /><span>{t('Trạng thái ký quỹ', 'Escrow status')}</span></div>
                  <div className={styles.escrowRail}>{[t('Ký quỹ', 'Escrow'), t('Bàn giao', 'Delivery'), t('Nghiệm thu', 'Acceptance')].map((label, i) => <span key={label}><i>{i + 1}</i><small>{label}</small></span>)}</div>
                  <span className={styles.pendingState}>{t('Chờ nghiệm thu', 'Awaiting acceptance')}</span>
                </div>
              </div>
            </article>

            <article className={styles.feature}>
              <div className={styles.featureCopy}>
                <h3>Secure Digital Asset Delivery</h3>
                <p>{t('Bàn giao trong dự án, nghiệm thu trước khi giải ngân.', 'Receive files in the project and accept the work before funds are released.')}</p>
              </div>
              <div className={styles.featureVisual}>
                <div className={`${styles.illustration} ${styles.deliveryPreview}`} data-illustration="delivery">
                  <div className={styles.fragmentHeader}><Upload size={17} /><span>{t('Bàn giao tài sản', 'Asset delivery')}</span></div>
                  <div className={styles.deliveryFile}><AssetCover kind="ribbon" /><span><strong>Web3 Dashboard UI</strong><small>FIG · {t('Tệp gốc', 'Original file')}</small></span></div>
                  <div className={styles.deliveryChoices}><span>{t('Yêu cầu chỉnh sửa', 'Request revision')}</span><span>{t('Nghiệm thu', 'Accept work')}</span></div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className={styles.process} aria-labelledby="landing-process-title">
        <div className={styles.wrap}>
          <h2 id="landing-process-title" className={styles.sectionTitle}>{t('Giao dịch tài sản số, hoàn chỉnh trong 4 bước', 'Digital asset transactions in 4 steps')}</h2>
          <ol className={styles.steps} aria-label={t('Quy trình giao dịch', 'Transaction process')}>
            {steps.map(({ title, description, icon: Icon }, i) => <li key={title}><div className={styles.stepTop}><span className={styles.stepNumber}>{String(i + 1).padStart(2, '0')}</span><Icon size={23} strokeWidth={1.4} aria-hidden="true" /></div><h3>{title}</h3><p>{description}</p></li>)}
          </ol>
        </div>
      </section>

      <section className={styles.closing} aria-labelledby="landing-closing-title">
        <div className={styles.wrap}>
          <h2 id="landing-closing-title" className={styles.sectionTitle}>{t('Bắt đầu theo nhu cầu của bạn', 'Start with what you need')}</h2>
          <div className={styles.journeys}>
            <article className={styles.journey}>
              <div className={`${styles.journeyVisual} ${styles.assetJourney}`} data-illustration="asset-journey"><AssetCover kind="ribbon" /><AssetCover kind="cube" /><AssetCover kind="code" /></div>
              <h3>{t('Khám phá tài sản số', 'Explore digital assets')}</h3>
              <p>{t('Tìm và mua mã nguồn, thiết kế, mô hình 3D và âm thanh cho dự án của bạn.', 'Find source code, designs, 3D models and audio for your project.')}</p>
              <ActionLink action="marketplace" onAction={onAction}>{t('Khám phá Marketplace', 'Explore Marketplace')}</ActionLink>
            </article>
            <article className={styles.journey}>
              <div className={styles.journeyVisual}><MatchingPreview t={t} /></div>
              <h3>{t('Thuê freelancer', 'Hire a freelancer')}</h3>
              <p>{t('Tìm freelancer phù hợp với kỹ năng và bắt đầu làm việc trên Prova.', 'Find a freelancer with the skills you need and work together on Prova.')}</p>
              <ActionLink action="matching" onAction={onAction}>{t('Tìm freelancer', 'Find a freelancer')}</ActionLink>
            </article>
            <article className={styles.journey}>
              <div className={styles.journeyVisual}><ProjectPreview t={t} /></div>
              <h3>{t('Đăng nhu cầu dự án', 'Post your project brief')}</h3>
              <p>{t('Mô tả công việc, nhận đề xuất phù hợp và quản lý bàn giao trên cùng một nền tảng.', 'Describe the work, receive proposals and manage delivery in one place.')}</p>
              <ActionLink action="post-project" onAction={onAction}>{t('Đăng dự án', 'Post a project')}</ActionLink>
            </article>
          </div>
        </div>
      </section>
    </div>
  );
}
