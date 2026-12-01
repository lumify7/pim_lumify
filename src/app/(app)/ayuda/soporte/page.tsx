import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { SupportCenter } from '@/components/help/SupportCenter';

export const metadata: Metadata = { title: 'Soporte' };

export default async function SupportPage() {
  await requireUser();
  return <Suspense><SupportCenter /></Suspense>;
}
