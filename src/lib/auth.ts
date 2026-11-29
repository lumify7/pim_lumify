import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Permissions } from '@/lib/permissions';

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
  locales: string[];
  role: { id: string; name: string; permissions: Permissions };
  organization: { id: string; name: string; slug: string; locales: string[] };
  isPlatformAdmin: boolean;
};

export type SessionState =
  | { status: 'anonymous' }
  | { status: 'blocked'; email: string; isPlatformAdmin: boolean }
  | { status: 'ok'; user: CurrentUser };

/** Usuario autenticado + perfil, rol y organización (una vez por petición). */
export const getSession = cache(async (): Promise<SessionState> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'anonymous' };

  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase
      .from('users')
      .select('id, email, full_name, locales, status, role:roles(id, name, permissions), organization:organizations(id, name, slug, locales, status)')
      .eq('id', user.id)
      .maybeSingle(),
    supabase.rpc('is_platform_admin'),
  ]);

  const isPlatformAdmin = Boolean(isAdmin);

  // RLS oculta el perfil si el usuario está inactivo o su empresa suspendida
  if (!profile || !profile.role || !profile.organization || profile.status !== 'active' || profile.organization.status !== 'active') {
    return { status: 'blocked', email: user.email ?? '', isPlatformAdmin };
  }

  return {
    status: 'ok',
    user: {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      locales: profile.locales,
      role: {
        id: profile.role.id,
        name: profile.role.name,
        permissions: (profile.role.permissions ?? {}) as Permissions,
      },
      organization: {
        id: profile.organization.id,
        name: profile.organization.name,
        slug: profile.organization.slug,
        locales: profile.organization.locales,
      },
      isPlatformAdmin,
    },
  };
});

/** Para páginas privadas: devuelve el usuario o redirige. */
export async function requireUser(): Promise<CurrentUser> {
  const session = await getSession();
  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'blocked') redirect('/cuenta-bloqueada');
  return session.user;
}
