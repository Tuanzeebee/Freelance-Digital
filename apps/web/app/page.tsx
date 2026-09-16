import ClientLayout from './components/shared/ClientLayout';

export const dynamic = 'force-static';
export const revalidate = false;

export default function Home() {
  return <ClientLayout />;
}
