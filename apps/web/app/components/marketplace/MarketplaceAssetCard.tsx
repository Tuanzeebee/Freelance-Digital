'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { assetImageUrl, shownImages, type PublicAsset } from '@/lib/assets';
import { shortAddress } from '@/lib/format';
import { Price, WalletAvatar, assetTypeLabel, t, type Lang } from './ui';
import AddToCartButton from './AddToCartButton';
import styles from './marketplace.module.css';

export default function MarketplaceAssetCard({ lang, asset, onOpen }: {
  lang: Lang; asset: PublicAsset; onOpen: (id: string) => void;
}) {
  const cover = shownImages(asset)[0]; // approved images only, the first is the cover
  return (
    <div className={styles.cardWrap}>
    <button type="button" className={styles.assetCard} onClick={() => onOpen(asset.id)}>
      <div className={styles.cover} aria-hidden="true">
        {cover && <img src={assetImageUrl(asset.id, cover.id, 'thumb')} alt="" loading="lazy" />}
      </div>
      <div className={styles.assetBody}>
        <div className={styles.assetType} data-type={asset.asset_type}>
          <span>{assetTypeLabel(lang, asset.asset_type)}</span>
          {asset.onchain_asset_id && <ShieldCheck aria-label={t(lang, 'Đã đăng ký sở hữu on-chain', 'Ownership registered on-chain')} />}
        </div>
        <h3>{asset.title}</h3>
        {asset.description && <p>{asset.description}</p>}
        {asset.tags.length > 0 && <div className={styles.tags}>
          {asset.tags.slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}
          {asset.tags.length > 3 && <span>+{asset.tags.length - 3}</span>}
        </div>}
      </div>
      <div className={styles.assetFooter}>
        <span className={styles.seller}><WalletAvatar address={asset.seller_wallet} size={21} /><span>{shortAddress(asset.seller_wallet)}</span></span>
        <Price vnd={asset.price_vnd} wei={asset.price_avax_wei} demo={asset.demo} />
        {/* The whole card is the button; this only makes buying discoverable. */}
        <span className={styles.buyCta}>{t(lang, 'Xem & mua', 'View & buy')}</span>
      </div>
    </button>
      {/* A sibling, not inside the card button: buttons cannot nest. */}
      {!asset.demo && <span className={styles.cartSlot}><AddToCartButton lang={lang} assetId={asset.id} variant="icon" /></span>}
    </div>
  );
}
