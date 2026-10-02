import React from 'react';

interface LogoProps {
  className?: string;
  size?: number;
}

/** MetaMask Fox Logo (official) */
export function MetaMaskLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 318.6 318.6" xmlns="http://www.w3.org/2000/svg">
      <path d="m274.1 35.5-99.5 73.9L193 65.8z" fill="#E2761B" stroke="#E2761B" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m44.4 35.5 98.7 74.6-17.5-44.3zm193.9 171.3-26.5 40.6 56.7 15.6 16.3-55.3zm-204.4.9L50.1 263l56.7-15.6-26.5-40.6z" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m103.6 138.2-15.8 23.9 56.3 2.5-2-60.5zm111.3 0-39-34.8-1.3 61.2 56.2-2.5zM106.8 247.4l33.8-16.5-29.2-22.8zm71.1-16.5 33.9 16.5-4.7-39.3z" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m211.8 247.4-33.9-16.5 2.7 22.1-.3 9.3zm-105 0 31.5 14.9-.2-9.3 2.5-22.1z" fill="#D7C1B3" stroke="#D7C1B3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m138.8 193.5-28.2-8.3 19.9-9.1zm40.9 0 8.3-17.4 20 9.1z" fill="#233447" stroke="#233447" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m106.8 247.4 4.8-40.6-31.3.9zM207 206.8l4.8 40.6 26.5-39.7zm23.8-44.7-56.2 2.5 5.2 28.9 8.3-17.4 20 9.1zm-120.2 23.1 20-9.1 8.2 17.4 5.3-28.9-56.3-2.5z" fill="#CD6116" stroke="#CD6116" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m87.8 162.1 23.6 46-.8-22.9zm120.3 23.1-1 22.9 23.7-46zm-64-20.6-5.3 28.9 6.6 34.1 1.5-44.9zm30.5 0-2.7 18 1.2 45 6.7-34.1z" fill="#E4751F" stroke="#E4751F" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m179.8 193.5-6.7 34.1 4.8 3.3 29.2-22.8 1-22.9zm-69.2-8.3.8 22.9 29.2 22.8 4.8-3.3-6.6-34.1z" fill="#F6851B" stroke="#F6851B" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m180.3 262.3.3-9.3-2.5-2.2h-37.7l-2.3 2.2.2 9.3-31.5-14.9 11 9 22.3 15.5h38.3l22.4-15.5 11-9z" fill="#C0AD9E" stroke="#C0AD9E" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m177.9 230.9-4.8-3.3h-27.7l-4.8 3.3-2.5 22.1 2.3-2.2h37.7l2.5 2.2z" fill="#161616" stroke="#161616" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m278.3 114.2 8.5-40.8-12.7-37.9-96.2 71.4 37 31.3 52.3 15.3 11.6-13.5-5-3.6 8-7.3-6.2-4.8 8-6.1zM31.8 73.4l8.5 40.8-5.4 4 8 6.1-6.1 4.8 8 7.3-5 3.6 11.5 13.5 52.3-15.3 37-31.3-96.2-71.4z" fill="#763D16" stroke="#763D16" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m267.2 153.5-52.3-15.3 15.9 23.9-23.7 46 31.2-.4h46.5zm-163.6-15.3-52.3 15.3-17.4 54.2h46.4l31.1.4-23.6-46zm71 26.4 3.3-57.7 15.2-41.1h-67.5l15 41.1 3.5 57.7 1.2 18.2.1 44.8h27.7l.2-44.8z" fill="#F6851B" stroke="#F6851B" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Core Wallet (Avalanche) Logo */
export function CoreWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#E84142" />
      <circle cx="50" cy="50" r="30" stroke="white" strokeWidth="9" strokeDasharray="140 50" strokeLinecap="round" />
      <circle cx="50" cy="50" r="10" fill="white" />
    </svg>
  );
}

/** WalletConnect Logo */
export function WalletConnectLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 300 185" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="300" height="185" rx="36" fill="#3B99FC" />
      <path 
        d="M62.6 57.1c48.3-47.3 126.5-47.3 174.8 0l5.8 5.7c2.4 2.4 2.4 6.2 0 8.6l-19.8 19.4c-1.2 1.2-3.1 1.2-4.3 0l-8-7.8c-34.6-33.8-90.6-33.8-125.1 0l-8.6 8.4c-1.2 1.2-3.1 1.2-4.3 0L49.3 72c-2.4-2.4-2.4-6.2 0-8.6l13.3-6.3zm204.3 29l17.6 17.2c2.4 2.4 2.4 6.2 0 8.6l-79.3 77.7c-2.4 2.4-6.3 2.4-8.7 0l-46.5-45.5-46.5 45.5c-2.4 2.4-6.3 2.4-8.7 0L15.5 111.9c-2.4-2.4-2.4-6.2 0-8.6l17.6-17.2c2.4-2.4 6.3-2.4 8.7 0l46.5 45.5 46.5-45.5c2.4-2.4 6.3-2.4 8.7 0l46.5 45.5 46.5-45.5c2.4-2.4 6.3-2.4 8.7 0z" 
        fill="#FFFFFF" 
      />
    </svg>
  );
}

/** Coinbase Wallet Logo */
export function CoinbaseWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#0052FF" />
      <rect x="25" y="25" width="50" height="50" rx="12" fill="white" />
      <rect x="39" y="39" width="22" height="22" rx="4" fill="#0052FF" />
    </svg>
  );
}

/** Phantom Wallet Logo */
export function PhantomLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#AB9FF2" />
      <path 
        d="M78 52C78 68 65 79 50 79C41 79 32 75 27 68C22 61 22 51 22 42C22 28 34 18 50 18C66 18 78 30 78 44V52Z" 
        fill="white" 
      />
      <circle cx="41" cy="46" r="4.5" fill="#4B3F72" />
      <circle cx="61" cy="46" r="4.5" fill="#4B3F72" />
      <path 
        d="M32 68C36 71 42 73 50 73C58 73 64 71 68 68" 
        stroke="#4B3F72" 
        strokeWidth="3.5" 
        strokeLinecap="round" 
      />
    </svg>
  );
}

/** OKX Wallet Logo (official) */
export function OkxLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <circle cx="512" cy="512" r="512" fill="#000" />
      <path d="M379.71 416.01H196.27c-2.29-.04-4.31 1.97-4.27 4.27v183.44c-.04 2.29 1.97 4.32 4.27 4.27h183.44c2.29.04 4.32-1.97 4.27-4.27V420.28c.04-2.29-1.97-4.32-4.27-4.27Zm-59.73 123.72c.04 2.29-1.97 4.31-4.27 4.27h-55.46c-2.29.04-4.31-1.97-4.27-4.27v-55.46c-.04-2.29 1.97-4.31 4.27-4.27h55.46c1.13 0 2.22.45 3.02 1.25.8.8 1.25 1.88 1.25 3.02v55.46Zm448.05 0c0 2.36-1.91 4.27-4.27 4.27H708.3c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27v55.46Zm-64.02-119.45v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27Zm127.98 0v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27ZM704.01 548.26v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27Zm127.98 0v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27ZM607.94 420.28v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27Zm0 127.98v55.46c0 2.36-1.91 4.27-4.27 4.27h-55.46c-2.36 0-4.27-1.91-4.27-4.27v-55.46c0-2.36 1.91-4.27 4.27-4.27h55.46c2.36 0 4.27 1.91 4.27 4.27Zm-63.99-8.58c.04 2.29-1.97 4.31-4.27 4.27h-59.73v59.68c.04 2.29-1.97 4.32-4.27 4.27h-55.46c-2.29.04-4.31-1.97-4.27-4.27V420.28c-.04-2.29 1.97-4.32 4.27-4.27h55.46c2.29-.04 4.31 1.97 4.27 4.27v59.68h59.73c1.13 0 2.22.45 3.02 1.25.8.8 1.25 1.88 1.25 3.02v55.46Z" fill="#fff" />
    </svg>
  );
}

/** Trust Wallet Logo */
export function TrustWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#0500FF" />
      <path 
        d="M50 20L25 32V52C25 67 36 78 50 82C64 78 75 67 75 52V32L50 20Z" 
        fill="white" 
      />
      <path 
        d="M50 26L30 36V52C30 64 39 73 50 76C61 73 70 64 70 52V36L50 26Z" 
        fill="#0500FF" 
      />
      <path 
        d="M50 32L65 40V52C65 61 58 68 50 71V32Z" 
        fill="white" 
      />
    </svg>
  );
}

/** Binance Web3 / BNB Wallet Logo */
export function BinanceWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#F3BA2F" />
      <path d="M50 22L62 34L50 46L38 34L50 22Z" fill="white" />
      <path d="M26 46L38 58L26 70L14 58L26 46Z" fill="white" />
      <path d="M74 46L86 58L74 70L62 58L74 46Z" fill="white" />
      <path d="M50 54L62 66L50 78L38 66L50 54Z" fill="white" />
      <path d="M38 46L50 34L62 46L50 58L38 46Z" fill="#1E2329" />
    </svg>
  );
}

/** Rabby Wallet Logo */
export function RabbyWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#8697FF" />
      <path 
        d="M32 30C32 20 40 20 40 32V42H32V30Z" 
        fill="white" 
      />
      <path 
        d="M60 30C60 20 68 20 68 32V42H60V30Z" 
        fill="white" 
      />
      <circle cx="50" cy="56" r="22" fill="white" />
      <circle cx="43" cy="54" r="3" fill="#8697FF" />
      <circle cx="57" cy="54" r="3" fill="#8697FF" />
      <ellipse cx="50" cy="62" rx="4" ry="2.5" fill="#FF8EAA" />
    </svg>
  );
}

/** Bitget Wallet Logo */
export function BitgetWalletLogo({ className = "w-6 h-6", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="100" height="100" rx="24" fill="#00F0FF" />
      <path 
        d="M30 30H55C65 30 72 37 72 47C72 57 65 64 55 64H30V30Z" 
        fill="#001833" 
      />
      <path 
        d="M42 42H54C58 42 61 45 61 49C61 53 58 56 54 56H42V42Z" 
        fill="#00F0FF" 
      />
    </svg>
  );
}

/** Avalanche C-Chain Blockchain Network Logo */
export function AvalancheNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#E84142" />
      <path 
        d="M48.5 24.5C49.2 23.3 50.8 23.3 51.5 24.5L76.5 68.5C77.2 69.8 76.3 71.5 74.8 71.5H25.2C23.7 71.5 22.8 69.8 23.5 68.5L48.5 24.5Z" 
        fill="white" 
      />
      <path 
        d="M50 42L63 65H37L50 42Z" 
        fill="#E84142" 
      />
    </svg>
  );
}

/** Polygon Blockchain Network Logo */
export function PolygonNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#8247E5" />
      <path 
        d="M50 30L68 40V60L50 70L32 60V40L50 30Z" 
        stroke="white" 
        strokeWidth="7" 
        fill="none" 
        strokeLinejoin="round" 
      />
      <circle cx="50" cy="50" r="6" fill="white" />
    </svg>
  );
}

/** BNB Chain Blockchain Network Logo */
export function BnbNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#F3BA2F" />
      <path d="M50 25L59 34L50 43L41 34L50 25Z" fill="white" />
      <path d="M30 45L39 54L30 63L21 54L30 45Z" fill="white" />
      <path d="M70 45L79 54L70 63L61 54L70 45Z" fill="white" />
      <path d="M50 51L59 60L50 69L41 60L50 51Z" fill="white" />
      <path d="M41 45L50 36L59 45L50 54L41 45Z" fill="#181A20" />
    </svg>
  );
}

/** Arbitrum Blockchain Network Logo */
export function ArbitrumNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#28A0F0" />
      <path 
        d="M50 22L76 68H63L50 45L37 68H24L50 22Z" 
        fill="white" 
      />
      <path 
        d="M50 58L57 70H43L50 58Z" 
        fill="#121B44" 
      />
    </svg>
  );
}

/** Ethereum Blockchain Network Logo */
export function EthereumNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#627EEA" />
      <path d="M50 20L49.5 21.7V61.1L50 61.6L68.5 50.7L50 20Z" fill="white" fillOpacity="0.6" />
      <path d="M50 20L31.5 50.7L50 61.6V20Z" fill="white" />
      <path d="M50 66.5L49.7 66.9V79.6L50 80L68.5 54.3L50 66.5Z" fill="white" fillOpacity="0.6" />
      <path d="M50 80V66.5L31.5 54.3L50 80Z" fill="white" />
    </svg>
  );
}

/** Solana Blockchain Network Logo */
export function SolanaNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="solGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00FFA3" />
          <stop offset="100%" stopColor="#DC1FFF" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="50" fill="#14151A" />
      <path d="M30 36C30.5 35.5 31.5 35 32.5 35H72C73 35 73.5 36 73 37L68 43C67.5 43.5 66.5 44 65.5 44H26C25 44 24.5 43 25 42L30 36Z" fill="url(#solGrad)" />
      <path d="M68 47C67.5 46.5 66.5 46 65.5 46H26C25 46 24.5 47 25 48L30 54C30.5 54.5 31.5 55 32.5 55H72C73 55 73.5 54 73 53L68 47Z" fill="url(#solGrad)" />
      <path d="M30 58C30.5 57.5 31.5 57 32.5 57H72C73 57 73.5 58 73 59L68 65C67.5 65.5 66.5 66 65.5 66H26C25 66 24.5 65 25 64L30 58Z" fill="url(#solGrad)" />
    </svg>
  );
}

/** Base Blockchain Network Logo */
export function BaseNetworkLogo({ className = "w-5 h-5", size }: LogoProps) {
  return (
    <svg 
      className={className} 
      width={size} 
      height={size} 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="50" cy="50" r="50" fill="#0052FF" />
      <circle cx="50" cy="50" r="26" fill="white" />
      <rect x="42" y="24" width="16" height="52" fill="#0052FF" />
    </svg>
  );
}
