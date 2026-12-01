import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { CompanyDetail } from '@/components/admin/CompanyDetail';

export const metadata: Metadata = { title: 'Empresa · Panel de plataforma' };

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user.isPlatformAdmin) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <CompanyDetail orgId={id} />;
}
