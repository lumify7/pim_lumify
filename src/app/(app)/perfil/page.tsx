import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ProfileForm } from '@/components/settings/ProfileForm';

export const metadata: Metadata = { title: 'Mi perfil' };

export default async function ProfilePage() {
  await requireUser();
  return (
    <div className="page">
      <ModulePageHeader icon="◐" iconBg="rgba(99,102,241,0.12)" title="Mi perfil" subtitle="Tus datos de acceso" />
      <ProfileForm />
    </div>
  );
}
