export type LandingLang = 'VN' | 'EN';

export type LandingAction = 'marketplace' | 'matching' | 'post-project' | 'sell' | 'get-started' | 'wallet';

export interface LandingActionsProps {
  lang: LandingLang;
  onAction: (action: LandingAction) => void;
}

export function landingActionHref(action: LandingAction): string {
  const targets: Record<LandingAction, string> = {
    marketplace: '/?v=dashboard&role=client&tab=asset-marketplace',
    matching: '/?v=aimatching',
    'post-project': '/?v=dashboard&role=client&tab=post-job',
    sell: '/?v=dashboard&role=freelancer&tab=asset-upload',
    'get-started': '/?v=dashboard',
    wallet: '/?v=dashboard&role=client&tab=wallet',
  };
  return targets[action];
}
