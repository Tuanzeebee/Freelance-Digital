import { LegalPage, legalMetadata } from '../components/shared/LegalPage';

export const metadata = legalMetadata('delete-account');

export default function DeleteAccountPage() {
  return <LegalPage slug="delete-account" />;
}
