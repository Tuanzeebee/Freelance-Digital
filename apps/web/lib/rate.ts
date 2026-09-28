'use client';
// AVAX → VND rate used only to *suggest* the second price while a seller types.
// It never decides what a buyer pays: both prices are stored as the seller set them.
import { useQuery } from '@tanstack/react-query';

export interface Rate {
  vndPerAvax: number;
  source: string;
  at: number; // ms epoch
}

// Pin a rate for demos/offline dev: NEXT_PUBLIC_AVAX_VND_RATE=620000
const FIXED = Number(process.env.NEXT_PUBLIC_AVAX_VND_RATE ?? '');
const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price?ids=avalanche-2&vs_currencies=vnd&include_last_updated_at=true';

async function fetchRate(): Promise<Rate> {
  if (FIXED > 0) return { vndPerAvax: FIXED, source: 'config', at: Date.now() };
  const res = await fetch(COINGECKO, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`rate ${res.status}`);
  const body = (await res.json()) as { 'avalanche-2'?: { vnd?: number; last_updated_at?: number } };
  const v = body['avalanche-2']?.vnd;
  if (!v || !(v > 0)) throw new Error('rate missing');
  const ts = body['avalanche-2']?.last_updated_at;
  return { vndPerAvax: Math.round(v), source: 'CoinGecko', at: ts ? ts * 1000 : Date.now() };
}

export function useAvaxVndRate() {
  return useQuery({ queryKey: ['rate', 'avax-vnd'], queryFn: fetchRate, staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false });
}
