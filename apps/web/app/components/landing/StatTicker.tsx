"use client";

import React from 'react';
import { motion } from 'motion/react';

export default function StatTicker() {
  const items = [
    // Facts about how the system runs, not usage numbers: there are none to show yet.
    { label: 'Thanh toán', value: 'VietQR · VND' },
    { label: 'Phí nền tảng', value: '8%' },
    { label: 'Mạng blockchain', value: 'Avalanche Fuji (testnet)' },
    { label: 'Bản ghi sở hữu', value: 'SHA-256 · AssetRegistry' },
    { label: 'Ghép job', value: 'AI Matching (BM25)' },
    { label: 'Trùng cả gói', value: 'Chặn theo SHA-256' },
  ];
  const doubled = [...items, ...items];
  return (
    <div className="relative overflow-hidden border-y border-border-primary bg-bg-secondary py-3 select-none">
      <motion.div
        className="flex gap-12 whitespace-nowrap"
        animate={{ x: ['0%', '-50%'] }}
        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
      >
        {doubled.map((item, i) => (
          <span key={i} className="flex items-center gap-3 text-xs shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
            <span className="text-text-muted font-medium">{item.label}</span>
            <span className="font-bold text-text-primary">{item.value}</span>
          </span>
        ))}
      </motion.div>
    </div>
  );
}
