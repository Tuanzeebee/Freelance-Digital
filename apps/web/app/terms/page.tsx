import { LegalPage, legalMetadata } from '../components/shared/LegalPage';

export const metadata = legalMetadata('terms');

export default function TermsPage() {
  return <LegalPage slug="terms" />;
}
