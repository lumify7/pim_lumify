import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { CurrentUserProvider } from '@/components/layout/CurrentUserProvider';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { SupervisionBanner } from '@/components/admin/SupervisionBanner';
import { BillingBanner } from '@/components/layout/BillingBanner';
import { ToastProvider } from '@/components/ui/Toast';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Alta desde la web sin completar el pago (tarjeta y datos fiscales en Stripe)
  const { data: setupRequired } = await (await createClient()).rpc('billing_setup_required');
  if (setupRequired) redirect('/alta');

  return (
    <CurrentUserProvider user={user}>
      <ToastProvider>
      <div className="app-shell">
        <Sidebar />
        <div className="main-wrap">
          <SupervisionBanner />
          <Topbar />
          <BillingBanner />
          <main className="content">{children}</main>
        </div>
      </div>
      </ToastProvider>
    </CurrentUserProvider>
  );
}
