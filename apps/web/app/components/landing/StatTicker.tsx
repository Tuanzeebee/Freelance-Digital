"use client";

import React from 'react';
import { motion } from 'motion/react';

export default function StatTicker() {
  const items = [
    { label: 'Giao dịch thành công', value: '10,241' },
    { label: 'Tổng giá trị khoá', value: '$12.4M' },
    { label: 'Freelancers đã xác minh', value: '8,500+' },
    { label: 'Độ hài lòng', value: '98.6%' },
    { label: 'Block cuối', value: '#6,820,441' },
    { label: 'Thời gian finality', value: '~1.2s' },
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
            <span className="font-bold text-text-primary font-mono">{item.value}</span>
          </span>
        ))}
      </motion.div>
    </div>
  );
}
