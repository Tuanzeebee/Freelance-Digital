'use client';

import React from 'react';
import { Box, Check, CheckCircle2, FileArchive, Fingerprint, Loader2, LockKeyhole, ShieldCheck, Wallet } from 'lucide-react';
import type { Asset } from '@/lib/assets';
import { useAssetMutations } from '@/lib/assets';
import { formatAVAX, formatBytes, formatVND, shortAddress } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Button, CopyValue, ErrorBox, Lang, RegisterOnChain, RegistrationControls, assetTypeLabel, licenseText, t } from './ui';
import styles from './upload-registration.module.css';

interface UploadRegistrationProps {
  lang: Lang;
  asset: Asset;
  bundle?: { name: string; size: number; hash?: string };
  onSubmitted: () => void;
  onOpenAsset?: (id: string) => void;
}

/** Uses the shared wallet transaction controller; only its presentation changes. */
export default function UploadRegistration(props: UploadRegistrationProps) {
  if (props.asset.status === 'PASSED') return <RegisterOnChain lang={props.lang} asset={props.asset} onSubmitted={props.onSubmitted}
    render={controls => <RegistrationLayout {...props} {...controls} />} />;
  return <RegistrationLayout {...props} step="idle" />;
}

function RegistrationLayout({ lang, asset, bundle, onOpenAsset, step, address, hash, onRegister }: UploadRegistrationProps & Partial<RegistrationControls>) {
  const session = useSession();
  const { list } = useAssetMutations();
  const registered = asset.status === 'REGISTERED';
  const submitted = asset.status === 'REGISTERING' || registered || !!hash;
  const listed = asset.sale_status === 'LISTED';
  const busy = step !== 'idle' && !!step;
  const wallet = address ?? session?.wallet ?? asset.seller_wallet;
  const active = listed ? 5 : registered ? 4 : submitted ? 3 : wallet ? 2 : 1;
  const pendingSignature = step === 'wallet';
  const rows = [
    { title: t(lang, 'Chuẩn bị dữ liệu tài sản', 'Prepare asset data'), body: t(lang, 'Metadata và kết quả kiểm định đã sẵn sàng.', 'Metadata and verification results are ready.') },
    { title: t(lang, 'Kết nối ví', 'Connect wallet'), body: wallet ? `${t(lang, 'Ví đã xác thực', 'Verified wallet')}: ${shortAddress(wallet)}` : t(lang, 'Kết nối ví đã xác thực để tiếp tục.', 'Connect a verified wallet to continue.') },
    { title: t(lang, 'Ký giao dịch', 'Sign transaction'), body: pendingSignature ? t(lang, 'Vui lòng xác nhận giao dịch trong ví.', 'Please confirm the transaction in your wallet.') : submitted ? t(lang, 'Đã gửi giao dịch lên mạng.', 'Transaction submitted to the network.') : step === 'attestation' ? t(lang, 'Đang lấy xác nhận kiểm định…', 'Preparing verification attestation…') : t(lang, 'Bấm Đăng ký on-chain để mở yêu cầu trong ví.', 'Click Register on-chain to request your wallet signature.') },
    { title: t(lang, 'Ghi quyền sở hữu trên Avalanche Fuji', 'Record ownership on Avalanche Fuji'), body: registered ? t(lang, 'Quyền sở hữu đã được xác nhận.', 'Ownership confirmed on-chain.') : t(lang, 'Chờ biên nhận giao dịch được xác minh.', 'Waiting for the transaction receipt to be verified.') },
    { title: t(lang, 'Niêm yết trên marketplace', 'List on marketplace'), body: listed ? t(lang, 'Tài sản đang được bán trên marketplace.', 'Your asset is listed on the marketplace.') : t(lang, 'Bạn có thể niêm yết sau khi giao dịch được xác nhận.', 'You can list your asset after confirmation.') },
  ];
  const status = listed ? t(lang, 'Đang niêm yết', 'Listed') : registered ? t(lang, 'Đã đăng ký', 'Registered') : submitted ? t(lang, 'Đang xác nhận', 'Confirming') : pendingSignature ? t(lang, 'Chờ chữ ký', 'Awaiting signature') : t(lang, 'Sẵn sàng đăng ký', 'Ready to register');

  return <div className={styles.columns}>
    <section className={styles.panel} aria-label={t(lang, 'Đăng ký blockchain', 'Blockchain registration')}>
      <div className={styles.panelTop}><span className={styles.stepBadge}>{t(lang, 'Bước 4', 'Step 4')}</span><span className={styles.status} role="status"><span />{status}</span></div>
      <h2>{t(lang, 'Đăng ký tài sản trên Blockchain', 'Register Asset on Blockchain')}</h2>
      <p className={styles.subtitle}>{t(lang, 'Ký giao dịch để ghi quyền sở hữu và hoàn tất quy trình đăng bán.', 'Sign the transaction to record ownership and complete the listing process.')}</p>
      <ol className={styles.timeline}>
        {rows.map((row, i) => <li key={row.title} data-done={i < active} aria-current={i === active ? 'step' : undefined}>
          <span className={styles.marker}>{i < active ? <Check size={18} /> : i === active && (busy || submitted) ? <Loader2 size={16} className="motion-safe:animate-spin" /> : null}</span>
          <div><strong>{row.title}</strong><p>{row.body}</p></div>
        </li>)}
      </ol>
      <div className={styles.walletNotice} aria-live="polite">
        <span className={styles.walletIcon}><Wallet size={28} /></span>
        <div><strong>{registered ? t(lang, 'Quyền sở hữu đã được ghi nhận', 'Ownership registered on-chain to your wallet.') : submitted ? t(lang, 'Đang xác nhận trên Avalanche Fuji', 'Waiting for the transaction to be confirmed…') : pendingSignature ? t(lang, 'Xác nhận giao dịch trong ví của bạn', 'Confirm the transaction in your wallet') : t(lang, 'Sẵn sàng đăng ký bằng ví của bạn', 'Ready to register with your wallet')}</strong>
          <p>{pendingSignature ? t(lang, 'Yêu cầu giao dịch đã được gửi tới ví. Hãy kiểm tra và xác nhận để tiếp tục.', 'A transaction request has been sent to your wallet. Please review and confirm to continue.') : registered ? t(lang, 'Bạn có thể niêm yết tài sản lên marketplace.', 'You can now list your asset on the marketplace.') : submitted ? t(lang, 'Hệ thống sẽ cập nhật khi biên nhận trên chain được xác minh.', 'The status updates once the on-chain receipt is verified.') : t(lang, 'Cần một ít AVAX Fuji làm phí gas. Nền tảng không giữ khoá riêng của bạn.', 'You need a little Fuji AVAX for gas. The platform never holds your private keys.')}</p>
        </div>
        {(busy || (submitted && !registered)) && <Loader2 size={30} className="motion-safe:animate-spin" />}
      </div>
      {!submitted && !busy && onRegister && <Button onClick={onRegister} className={styles.registerButton}><ShieldCheck size={18} />{t(lang, 'Đăng ký on-chain', 'Register on-chain')}</Button>}
      {registered && <div className={styles.actions}>
        {!listed && <Button loading={list.isPending} onClick={() => list.mutate(asset.id)}>{t(lang, 'Niêm yết lên Marketplace', 'List on marketplace')}</Button>}
        {listed && <span className={styles.listed}>{t(lang, 'Đang bán trên Marketplace', 'Listed on marketplace')}</span>}
        {onOpenAsset && <Button variant="secondary" onClick={() => onOpenAsset(asset.id)}>{t(lang, 'Xem chi tiết', 'View details')}</Button>}
        {!!list.error && <ErrorBox lang={lang} error={list.error} />}
      </div>}
    </section>
    <section className={`${styles.panel} ${styles.summary}`} aria-label={t(lang, 'Tài sản đăng ký', 'Asset to Register')}>
      <div className={styles.summaryTop}><h3>{t(lang, 'Tài sản đăng ký', 'Asset to Register')}</h3><span className={styles.status}><CheckCircle2 size={14} />{t(lang, 'Đã kiểm định', 'Verified')}</span></div>
      <div className={styles.assetIntro}>
        <div className={styles.assetArtwork} aria-hidden="true"><div className={styles.previewWindow}><span /><div><i /><i /><i /></div><div><b /><b /><b /></div></div><Box size={25} /></div>
        <div className={styles.assetText}><h2>{asset.title}</h2><p>{asset.description || t(lang, 'Chưa có mô tả.', 'No description provided.')}</p>
          <ul className={styles.tags} aria-label={t(lang, 'Tag tài sản', 'Asset tags')}><li>{assetTypeLabel(lang, asset.asset_type)}</li>{asset.tags.slice(0, 3).map(tag => <li key={tag}>{tag}</li>)}{asset.tags.length > 3 && <li>+{asset.tags.length - 3}</li>}</ul>
        </div>
      </div>
      <dl className={styles.details}>
        <div><dt><ShieldCheck size={16} />{t(lang, 'Giấy phép', 'License')}</dt><dd>{licenseText(lang, asset.license)}</dd></div>
        <div><dt><Wallet size={16} />{t(lang, 'Giá', 'Price')}</dt><dd>{formatVND(asset.price_vnd)}{asset.price_avax_wei && <> <span>·</span> {formatAVAX(asset.price_avax_wei)}</>}</dd></div>
        <div><dt><FileArchive size={16} />{t(lang, 'Dung lượng', 'File size')}</dt><dd>{formatBytes(bundle?.size ?? asset.size_bytes)}</dd></div>
        <div><dt><Fingerprint size={16} />Checksum (SHA-256)</dt><dd>{asset.content_hash || bundle?.hash ? <CopyValue lang={lang} value={asset.content_hash || bundle?.hash || ''} /> : '—'}</dd></div>
      </dl>
      <div className={styles.summaryNotice}><LockKeyhole size={20} /><strong>{registered ? t(lang, 'Quyền sở hữu đã xác nhận', 'Ownership confirmed') : pendingSignature ? t(lang, 'Đang chờ xác nhận…', 'Waiting for confirmation…') : submitted ? t(lang, 'Đang xác nhận giao dịch…', 'Confirming transaction…') : t(lang, 'Sẵn sàng nhận chữ ký', 'Ready for your signature')}</strong>
        <p>{registered ? t(lang, 'Tài sản đã đăng ký trên Avalanche Fuji.', 'Your asset is registered on Avalanche Fuji.') : t(lang, 'Xác nhận giao dịch trong ví để đăng ký quyền sở hữu on-chain. Sau đó bạn có thể niêm yết tài sản.', 'Confirm the wallet transaction to register your asset on-chain. You can then publish it to the marketplace.')}</p>
      </div>
    </section>
  </div>;
}
