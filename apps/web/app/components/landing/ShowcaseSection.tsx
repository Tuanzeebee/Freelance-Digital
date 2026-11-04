"use client";

import React from 'react';
import Image from 'next/image';
import { MotionConfig } from 'motion/react';
import NFT3DShowcase from '../presentation/NFT3DShowcase';

export default function ShowcaseSection({ lang }: { lang: 'VN' | 'EN' }) {
  return (
    <MotionConfig reducedMotion="user">
      <section
        id="products"
        aria-labelledby="showcase-heading"
        className="relative isolate scroll-mt-24 overflow-hidden border-y border-border-primary bg-bg-secondary py-16 sm:py-20 lg:py-24"
      >
        <Image
          src="/images/showcase/background.webp"
          alt=""
          fill
          unoptimized
          sizes="100vw"
          className="pointer-events-none -z-10 object-cover opacity-90 dark:opacity-15"
        />
        <div className="mx-auto max-w-[1280px] px-4 sm:px-8">
          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <h2 id="showcase-heading" className="text-balance font-heading text-3xl font-extrabold leading-[1.2] tracking-[-0.035em] text-text-primary sm:text-4xl lg:text-[46px]">
              {lang === 'VN' ? <>Tài sản số. <span className="text-brand-cobalt">Dấu ấn của bạn.</span></> : <>Your digital work. <span className="text-brand-cobalt">On display.</span></>}
            </h2>
            <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-relaxed text-text-muted sm:text-base">
              {lang === 'VN'
                ? 'Từ mã nguồn đến thiết kế, mỗi sản phẩm đều có câu chuyện riêng. Khám phá cách tài sản được trưng bày và ghi nhận quyền sở hữu qua NFT.'
                : 'From source code to design, every creation has a story. Explore how digital assets are showcased and ownership is recorded through NFTs.'}
            </p>
          </div>
          <NFT3DShowcase lang={lang} />
        </div>
      </section>
    </MotionConfig>
  );
}
