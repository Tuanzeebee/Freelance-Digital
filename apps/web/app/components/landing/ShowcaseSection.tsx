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
        className="relative isolate scroll-mt-24 overflow-hidden bg-bg-secondary py-24 lg:py-32"
      >
        <Image
          src="/images/showcase/background.webp"
          alt=""
          fill
          unoptimized
          sizes="100vw"
          className="pointer-events-none -z-10 object-cover opacity-90 dark:opacity-[0.04]"
        />
        <div className="mx-auto max-w-[1280px] px-6 sm:px-8">
          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <h2 id="showcase-heading" className="text-balance font-heading text-3xl font-extrabold leading-[1.2] tracking-[-0.035em] text-text-primary sm:text-4xl lg:text-[46px]">
              {lang === 'VN' ? 'Tài sản số. Dấu ấn của bạn.' : 'Your digital work, on display.'}
            </h2>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-[17px] leading-relaxed text-text-primary/80 sm:text-lg">
              {lang === 'VN'
                ? 'Từ mã nguồn đến thiết kế, mỗi sản phẩm đều có câu chuyện riêng. Khám phá cách tài sản được trưng bày và có bản ghi sở hữu on-chain.'
                : 'From source code to design, every creation has a story. Explore how digital assets are showcased and ownership is recorded on-chain.'}
            </p>
          </div>
          <NFT3DShowcase lang={lang} />
        </div>
      </section>
    </MotionConfig>
  );
}
