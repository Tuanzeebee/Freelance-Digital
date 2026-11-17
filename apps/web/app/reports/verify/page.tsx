// Public, outside ClientLayout: the URL is the one dispute-service emails to a
// guest reporter (PUBLIC_WEB_URL + /reports/verify?token=…, report_usecase.go).
import type { Metadata } from 'next';

import ReportVerifyView from '../../components/marketplace/ReportVerifyView';

export const metadata: Metadata = {
  title: 'Xác nhận báo cáo · Prova',
  // The URL carries a one-time token: never send it on as a Referer, never index it.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function ReportVerifyPage() {
  return <ReportVerifyView />;
}
