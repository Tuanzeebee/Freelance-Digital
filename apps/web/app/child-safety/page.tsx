import { LegalPage, legalMetadata } from '../components/shared/LegalPage';

export const metadata = legalMetadata('child-safety');

export default function ChildSafetyPage() {
  return <LegalPage slug="child-safety" />;
}
