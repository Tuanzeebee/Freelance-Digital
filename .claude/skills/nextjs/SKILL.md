# SKILL: Next.js 14 — Freelance Platform Web

## Khi nào dùng skill này?
- Viết hoặc sửa code trong `apps/web/`
- Tạo page, component, layout mới
- Tích hợp Web3 (wallet, smart contract)

## Stack
- Next.js 14 App Router | TypeScript | TailwindCSS | shadcn/ui
- wagmi v2 + viem | Zustand | TanStack Query v5 | Zod | Axios | Socket.io-client

---

## Project Structure

```
apps/web/src/
├── app/
│   ├── layout.tsx                 ← Root layout (providers)
│   ├── (auth)/login/page.tsx      ← /login
│   ├── (auth)/register/page.tsx   ← /register
│   ├── (marketplace)/
│   │   ├── explore/page.tsx       ← /explore
│   │   ├── asset/[id]/page.tsx    ← /asset/:id
│   │   ├── asset/new/page.tsx     ← /asset/new
│   │   ├── jobs/page.tsx          ← /jobs
│   │   └── jobs/new/page.tsx      ← /jobs/new
│   ├── (dashboard)/
│   │   ├── dashboard/page.tsx
│   │   ├── escrow/page.tsx
│   │   └── earnings/page.tsx
│   └── api/auth/[...nextauth]/    ← NextAuth
├── components/
│   ├── ui/                        ← shadcn/ui (KHÔNG sửa)
│   ├── common/                    ← Navbar, WalletButton, Footer
│   ├── asset/                     ← AssetCard, AssetGrid, UploadForm
│   ├── job/                       ← JobCard, FreelancerMatchList
│   ├── escrow/                    ← EscrowCard, DisputeModal
│   └── blockchain/                ← TransactionStatus, NFTBadge
├── hooks/                         ← useAsset, useEscrow, useAIMatch
├── lib/
│   ├── wagmi.ts                   ← wagmi config
│   ├── contracts.ts               ← ABI + addresses
│   ├── api.ts                     ← Axios instance
│   └── queryClient.ts
├── store/                         ← Zustand stores
└── types/                         ← TypeScript types
```

---

## Server vs Client Component (QUAN TRỌNG NHẤT)

```tsx
// ✅ Server Component (default) — fetch trực tiếp, SEO tốt
// KHÔNG có 'use client', KHÔNG useState/useEffect
async function ExplorePage({ searchParams }) {
    const assets = await fetch(`${process.env.BACKEND_URL}/api/v1/assets`)
        .then(r => r.json())
    return <AssetGrid assets={assets.data} />
}

// ✅ Client Component — có interaction/Web3
'use client'
export function BuyButton({ tokenId, price }) {
    const { createEscrow } = useEscrow()
    return <button onClick={() => createEscrow(tokenId, price)}>Mua</button>
}
```

**Rule:** Default = Server. Chỉ thêm `'use client'` khi cần: state, effect, event handler, Web3 hook.

---

## Web3 với wagmi v2

```typescript
// lib/wagmi.ts
export const wagmiConfig = createConfig({
    chains: [process.env.NODE_ENV === 'production' ? polygon : polygonAmoy],
    connectors: [injected(), walletConnect({ projectId: WC_PROJECT_ID })],
    transports: { [polygonAmoy.id]: http(POLYGON_AMOY_RPC) },
})

// hooks/useEscrow.ts — gọi smart contract
export function useEscrow() {
    const { writeContractAsync } = useWriteContract()

    const createEscrow = async (tokenId: bigint, price: bigint, days: number) => {
        return writeContractAsync({
            ...CONTRACTS.AssetRegistry,
            functionName: 'createEscrow',
            args: [tokenId, BigInt(days)],
            value: price,
        })
    }
    return { createEscrow }
}
```

---

## Transaction Status (BẮT BUỘC cho mọi blockchain action)

```tsx
// LUÔN show status sau khi submit tx
'use client'
export function TransactionStatus({ hash }: { hash?: `0x${string}` }) {
    const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash })
    if (!hash) return null
    return (
        <div className="flex items-center gap-2 rounded-lg border p-3">
            {isLoading && <><Loader2 className="animate-spin" /> Đang xử lý...</>}
            {isSuccess && (
                <>
                    <CheckCircle className="text-green-500" /> Thành công!
                    <a href={`https://amoy.polygonscan.com/tx/${hash}`} target="_blank">
                        Polygonscan ↗
                    </a>
                </>
            )}
            {isError && <><XCircle className="text-red-500" /> Thất bại</>}
        </div>
    )
}
```

---

## React Query Pattern

```typescript
// hooks/useAsset.ts
export const assetKeys = {
    all: ['assets'] as const,
    list: (filters: Record<string, string>) => ['assets', 'list', filters] as const,
    detail: (id: string) => ['assets', 'detail', id] as const,
}

export function useAssets(filters = {}) {
    return useQuery({
        queryKey: assetKeys.list(filters),
        queryFn: () => api.get('/api/v1/assets', { params: filters }).then(r => r.data.data),
        staleTime: 1000 * 60, // Cache 1 phút
    })
}

export function useCreateAsset() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (data: CreateAssetRequest) =>
            api.post('/api/v1/assets', data).then(r => r.data.data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: assetKeys.all }),
    })
}
```

---

## File Upload với SHA-256 Hash

```tsx
// Tính hash client-side TRƯỚC khi upload
const onFileSelect = async (file: File) => {
    // 1. Tính SHA-256
    const buffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const fileHash = '0x' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    // 2. Check on-chain
    const exists = await checkHashOnChain(fileHash)
    if (exists) { alert('File đã tồn tại trên blockchain!'); return }

    // 3. AI check
    const { data: sim } = await api.post('/api/v1/ai/similarity', { file })
    if (sim.is_violation) { alert(`Giống ${sim.score}%!`); return }

    // 4. Upload IPFS
    setFileHash(fileHash) // Dùng khi mint NFT
}
```

---

## Performance Rules

```typescript
// Dynamic import cho heavy components
const AssetViewer = dynamic(() => import('@/components/asset/AssetViewer'), {
    loading: () => <Skeleton className="h-96" />,
    ssr: false,
})

// LUÔN dùng next/image (KHÔNG dùng <img>)
<Image src={url} alt={title} width={400} height={300} priority={isAboveFold} />

// Suspense cho loading
<Suspense fallback={<AssetGridSkeleton />}>
    <AssetGrid />
</Suspense>
```

---

## Checklist trước khi commit

- [ ] Server/Client component phân loại đúng
- [ ] Không có `any` type
- [ ] Mọi blockchain action có `TransactionStatus`
- [ ] Loading state có skeleton UI
- [ ] Error state có retry button
- [ ] Image dùng next/image
- [ ] Mobile responsive (sm/md/lg breakpoints)
- [ ] Sensitive data KHÔNG trong localStorage

---

## Env Variables

```bash
NEXT_PUBLIC_API_URL=http://localhost:8080
NEXT_PUBLIC_CONTRACT_ADDRESS=0x...
NEXT_PUBLIC_POLYGON_AMOY_RPC=https://rpc-amoy.polygon.technology
NEXT_PUBLIC_WC_PROJECT_ID=...
NEXT_PUBLIC_WS_URL=ws://localhost:8085
BACKEND_URL=http://api-gateway:8080   # Internal Docker
```
