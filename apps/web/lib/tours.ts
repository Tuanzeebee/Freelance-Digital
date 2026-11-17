// Product tours of the web workspace (ADR-051). Pure data + helpers: the
// overlay finds each step's element by [data-tour="<target>"]. Ids match
// user-service entity.TourIDs, which is the list PUT /me/tours/:id accepts.

export type TourId = 'main' | 'manage-jobs' | 'ai-matching' | 'job-list' | 'my-proposals'
  | 'contracts' | 'messages' | 'wallet' | 'asset-marketplace';
export type TourRole = 'client' | 'freelancer';
/** [VN, EN] */
export type Copy = [string, string];
export interface TourStep { target: string; title: Copy; body: Copy }
export interface Tour {
  id: TourId;
  roles: TourRole[];
  /** activeSidebar ids the tour belongs to; [] = the main tour. */
  screens: string[];
  title: Copy;
  steps: TourStep[];
}

export const TOUR_IDS: readonly TourId[] = [
  'main', 'manage-jobs', 'ai-matching', 'job-list', 'my-proposals',
  'contracts', 'messages', 'wallet', 'asset-marketplace',
];

const BOTH: TourRole[] = ['client', 'freelancer'];

export const TOURS: Tour[] = [
  {
    id: 'main', roles: BOTH, screens: [],
    title: ['Làm quen với workspace', 'Workspace basics'],
    steps: [
      { target: 'sidebar',
        title: ['Menu chức năng', 'Your menu'],
        body: ['Mọi chức năng theo vai trò của bạn nằm ở đây: job, hợp đồng, tin nhắn, ví và thanh toán.',
          'Everything for your role lives here: jobs, contracts, messages, wallet and payments.'] },
      { target: 'sidebar-assets',
        title: ['Chợ tài sản số', 'Digital asset marketplace'],
        body: ['Mua tài sản số có giấy phép, hoặc đăng bán tài sản của bạn kèm chứng nhận sở hữu.',
          'Buy licensed digital assets, or list your own with proof of ownership.'] },
      { target: 'search',
        title: ['Tìm kiếm', 'Search'],
        body: ['Tìm nhanh job, tài sản và người dùng từ bất kỳ màn nào.',
          'Find jobs, assets and people from any screen.'] },
      { target: 'notifications',
        title: ['Thông báo', 'Notifications'],
        body: ['Đề xuất mới, lời mời, thanh toán và tin nhắn đều báo ở đây theo thời gian thực.',
          'New proposals, invitations, payments and messages show up here in real time.'] },
      { target: 'account-menu',
        title: ['Tài khoản và vai trò', 'Account and role'],
        body: ['Mở hồ sơ, đổi giữa vai trò khách hàng và freelancer, hoặc đăng xuất.',
          'Open your profile, switch between client and freelancer, or sign out.'] },
      { target: 'help',
        title: ['Xem lại hướng dẫn', 'Replay a guide'],
        body: ['Bấm dấu ? để xem hướng dẫn của trang đang mở. Mọi hướng dẫn cũng có trong Cài đặt.',
          'Press ? for a guide to the page you are on. Every guide is also in Settings.'] },
    ],
  },
];

export function tourById(id: TourId): Tour {
  const t = TOURS.find((x) => x.id === id);
  if (!t) throw new Error(`unknown tour ${id}`);
  return t;
}

export function tourForScreen(screen: string, role: TourRole): Tour | undefined {
  return TOURS.find((t) => t.roles.includes(role) && t.screens.includes(screen));
}

/** Tours that make sense for the role, the main tour first. */
export function toursForRole(role: TourRole): Tour[] {
  return TOURS.filter((t) => t.roles.includes(role));
}

/** First step index from `from` walking by `dir` whose target is visible; -1 if none. */
export function nextVisibleStep(steps: TourStep[], from: number, dir: 1 | -1, isVisible: (target: string) => boolean): number {
  for (let i = from; i >= 0 && i < steps.length; i += dir) {
    if (isVisible(steps[i].target)) return i;
  }
  return -1;
}

/** The tour to offer on its own: the main tour until seen, then the screen's tour until seen. */
export function pickAutoTour(a: { screen: string; role: TourRole; seen: readonly string[] }): TourId | null {
  if (!a.seen.includes('main')) return 'main';
  const t = tourForScreen(a.screen, a.role);
  return t && !a.seen.includes(t.id) ? t.id : null;
}
