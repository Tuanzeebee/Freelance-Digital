import { requestOpen } from '@/lib/nav';
import type { ChatContext } from '@/lib/chat';

/** Opens the screen a chat context is about, in the role the viewer has in it. */
export function openContextDetails(c: ChatContext): void {
  switch (c.kind) {
    case 'asset':
      requestOpen({ tab: 'asset-details', assetId: c.id });
      return;
    case 'order':
      // the order's payment, download and dispute actions live on its asset page
      if (c.asset_id) requestOpen({ tab: 'asset-details', assetId: c.asset_id });
      else requestOpen({ tab: 'asset-orders' });
      return;
    case 'job':
      if (c.role === 'client') requestOpen({ role: 'client', tab: 'job-applicants', jobId: c.id });
      else requestOpen({ role: 'freelancer', tab: 'apply-job', jobId: c.id });
      return;
    case 'contract':
      requestOpen({ role: c.role === 'client' ? 'client' : 'freelancer', tab: 'contracts', contractId: c.id });
  }
}
