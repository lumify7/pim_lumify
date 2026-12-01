import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { PlatformOverview } from '@/components/admin/PlatformOverview';

export const metadata: Metadata = { title: 'Panel de plataforma' };

export default async function AdminPage() {
  const user = await requireUser();
  // Solo el owner/superadmin. Para cualquier otro usuario la ruta no existe.
  if (!user.isPlatformAdmin) notFound();
  return <PlatformOverview />;
}
