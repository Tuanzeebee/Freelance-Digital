import ClientLayout from './components/landing_page/ClientLayout';

export const dynamic = 'force-static';
export const revalidate = false;

export default function Home() {
  return <ClientLayout />;
}
