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
  /** Entró con una contraseña temporal: debe cambiarla antes de usar la app. */
  mustChangePassword: boolean;
  /** Superadmin en modo supervisión: `organization` es la empresa supervisada. */
  supervising: { id: string; name: string; status: string; ownOrganization: string } | null;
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

  // Modo supervisión del superadmin: toda la app trabaja con la empresa supervisada
  let organization = {
    id: profile.organization.id, name: profile.organization.name,
    slug: profile.organization.slug, locales: profile.organization.locales,
  };
  let supervising: CurrentUser['supervising'] = null;
  if (isPlatformAdmin) {
    const { data: sup } = await supabase.from('admin_supervision')
      .select('organization:organizations(id, name, slug, locales, status)').eq('admin_id', user.id).maybeSingle();
    const org = sup?.organization as { id: string; name: string; slug: string; locales: string[]; status: string } | null | undefined;
    if (org) {
      supervising = { id: org.id, name: org.name, status: org.status, ownOrganization: profile.organization.name };
      organization = { id: org.id, name: org.name, slug: org.slug, locales: org.locales };
    }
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
      organization,
      isPlatformAdmin,
      supervising,
      mustChangePassword: user.user_metadata?.must_change_password === true,
    },
  };
});

/** Para páginas privadas: devuelve el usuario o redirige. */
export async function requireUser(): Promise<CurrentUser> {
  const session = await getSession();
  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'blocked') redirect('/cuenta-bloqueada');
  if (session.user.mustChangePassword) redirect('/restablecer?temporal=1');
  return session.user;
}
