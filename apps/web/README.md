# Prova (Next.js App Router Version)

This folder contains the fully migrated **Next.js 14+ / 15+ App Router** modular version of your **Prova** on-chain decentralized freelancing platform landing page.

It operates strictly on modern corporate React standards, isolating UI elements, dynamic carousels, tickers, and styles cleanly to ensure maximum performance and maintainability.

---

## 📂 Codebase Structure

The folder is divided cleanly into modular layouts and atomic components:

```bash
/nextjs-app
├── app/
│   ├── components/                # Modular client-side components
│   │   ├── ClientLayout.tsx       # Primary state and section manager
│   │   ├── LogoSVG.tsx            # Custom brand SVG assets & partner icons
│   │   ├── NFT3DShowcase.tsx      # Interactive 3D on-chain showcase
│   │   ├── StatTicker.tsx         # Infinity-scrolling marquee metrics
│   │   └── TestimonialCarousel.tsx # Dynamic autoplay testimonials
│   ├── globals.css                # Style variables & browser custom classes
│   ├── layout.tsx                 # App Router top-level HTML layout
│   └── page.tsx                   # Main server-side router page entry
├── next.config.mjs                # Undergoing Next.js config parameters
├── package.json                   # Dependencies lists (next, motion, lucide-react, tails, etc.)
├── postcss.config.js              # CSS preprocessing configuration
├── tailwind.config.js             # Theme & color matching variables configuration
└── tsconfig.json                  # TypeScript compiler settings configuration
```

---

## 🛠️ Step-by-Step Local Setup

To run this Next.js application locally on your computer:

### 1. Prerequisite
Make sure you have [Node.js](https://nodejs.org/) (v18 or higher) installed on your system.

### 2. Install Dependencies
Open your terminal inside the `/nextjs-app` directory and execute:
```bash
npm install
```

### 3. Run Development Server
Boot up the local hot-rebuilding server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) inside your web browser to view the fully integrated live App!

### 4. Build for Production
To optimize and compile the app for cloud deployment (e.g., Vercel, Netlify, Cloud Run):
```bash
npm run build
npm run start
```

---

## 🎨 Layout and Architectural Benefits of this Migration

- **Modular Separation**: The previous monolithic `App.tsx` has been decomposed into high-quality files under `app/components/` separating metadata, SVG assets, stats tickers, sliders, and page states.
- **Improved Performance**: Next.js App Router pre-renders structural shells instantly server-side, reducing layout shifts and boosting SEO metrics.
- **Interactive States preserved**: Full compatibility with Framer Motion, local theme toggles, translations, and custom styled scroll elements.

---

## 🔌 Backend & Web3 configuration

| Env | Default | Purpose |
|---|---|---|
| `API_PROXY_URL` | `http://localhost:8080` | API gateway; `/api/v1/*` is proxied same-origin by `next.config.mjs` rewrites |
| `NEXT_PUBLIC_API_BASE` | `''` | Only set if the API is served from another origin (then the gateway needs CORS) |
| `NEXT_PUBLIC_WS_URL` | `ws(s)://<page host>/api/v1/ws` | Notification WebSocket. Optional in dev: the `next dev` rewrite forwards the WebSocket upgrade (verified on Next 14.2.5), so the same-origin default works. In prod the ingress must route `/api/v1/ws` to the gateway with the Upgrade header (`next start` not verified) |
| `NEXT_PUBLIC_FUJI_RPC` | public Fuji RPC | Avalanche Fuji RPC (or a local Anvil started with `--chain-id 43113`) |

- Auth: access token in memory only; the refresh token is an httpOnly cookie (`X-Client-Type: web`).
- Uploads go straight to MinIO with presigned URLs — MinIO must allow the web origin (`MINIO_API_CORS_ALLOW_ORIGIN`) and expose `ETag`.
- Tests: `npm test` (vitest), `npm run typecheck`, `npm run lint`.
