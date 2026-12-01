import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { HelpHome } from '@/components/help/HelpHome';

export const metadata: Metadata = { title: 'Centro de ayuda' };

export default async function HelpPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { count } = await supabase.from('support_tickets').select('id', { count: 'exact', head: true })
    .eq('organization_id', user.organization.id).in('status', ['open', 'in_progress', 'waiting_customer']);
  return <HelpHome openTickets={count ?? 0} />;
}
