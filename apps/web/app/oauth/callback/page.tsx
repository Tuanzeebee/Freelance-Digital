// user-service redirects here after Google/GitHub. On success the refresh
// cookie is already set: hand over to the SPA, which restores the session.
import Link from 'next/link';
import { redirect } from 'next/navigation';

const MESSAGES: Record<string, string> = {
  OAUTH_DENIED: 'Bạn đã huỷ đăng nhập.',
  OAUTH_STATE_MISMATCH: 'Phiên đăng nhập đã hết hạn — vui lòng thử lại.',
  OAUTH_EMAIL_UNVERIFIED: 'Email của tài khoản này chưa được nhà cung cấp xác thực.',
  OAUTH_NOT_CONFIGURED: 'Phương thức đăng nhập này chưa được bật.',
  ACCOUNT_BANNED: 'Tài khoản đã bị cấm.',
  ACCOUNT_SUSPENDED: 'Tài khoản đang bị tạm khoá.',
  ACCOUNT_DELETION_PENDING: 'Tài khoản này đang chờ xoá nên không đăng nhập được. Liên hệ Prova nếu bạn cần hỗ trợ.',
};

export default function OAuthCallbackPage({ searchParams }: { searchParams: { status?: string; code?: string } }) {
  if (searchParams.status === 'ok') redirect('/?oauth=ok');
  const error = MESSAGES[searchParams.code ?? ''] ?? 'Đăng nhập thất bại — vui lòng thử lại.';
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-bg-primary text-text-primary">
      <div className="max-w-sm text-center space-y-4">
        <p role="alert" className="font-semibold text-rose-600">{error}</p>
        <Link href="/" className="inline-block px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold">
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}
