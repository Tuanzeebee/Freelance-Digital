import { LegalPage, legalMetadata } from '../components/shared/LegalPage';

export const metadata = legalMetadata('privacy');

export default function PrivacyPage() {
  return <LegalPage slug="privacy" />;
}
