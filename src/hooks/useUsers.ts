'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import type { Permissions } from '@/lib/permissions';

export type UserStatus = 'active' | 'inactive' | 'invited';
export type OrgUser = {
  id: string; email: string; full_name: string | null; role_id: string; status: UserStatus;
  locales: string[]; last_access_at: string | null; created_at: string;
};
export type Role = { id: string; name: string; description: string | null; permissions: Permissions; is_system: boolean };
export type InviteResult = { ok: boolean; sent?: boolean; link?: string; password?: string; error?: string };
export type InviteMethod = 'link' | 'email' | 'password';

export function friendlyUserError(e: { code?: string; message: string }) {
  if (e.code === '23505') return /reservado/.test(e.message) ? e.message : 'Ya existe un rol con ese nombre.';
  if (e.code === '23503') return 'Este rol está asignado a usuarios: cámbiales el rol antes de eliminarlo.';
  if (e.code === '42501' && !/propio|asignada/.test(e.message)) return 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export function useUsers() {
  const supabase = useMemo(() => createClient(), []);
  const me = useCurrentUser();
  const orgId = me.organization.id;
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [u, r] = await Promise.all([
      supabase.from('users').select('id, email, full_name, role_id, status, locales, last_access_at, created_at')
        .eq('organization_id', orgId).order('created_at'),
      supabase.from('roles').select('id, name, description, permissions, is_system')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`).order('is_system', { ascending: false }).order('name'),
    ]);
    if (u.error || r.error) setError(friendlyUserError((u.error ?? r.error)!));
    else {
      setUsers((u.data ?? []) as OrgUser[]);
      setRoles((r.data ?? []).map((x) => ({ ...x, permissions: (x.permissions ?? {}) as Permissions })));
      setError(null);
    }
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function updateUser(id: string, patch: Partial<Pick<OrgUser, 'role_id' | 'status' | 'full_name'>>) {
    const { error } = await supabase.from('users').update(patch).eq('id', id);
    if (error) return friendlyUserError(error);
    await load();
    return null;
  }

  async function callAdmin(body: Record<string, unknown>): Promise<InviteResult> {
    const { data, error } = await supabase.functions.invoke('user-admin', { body: { ...body, redirect_origin: window.location.origin } });
    if (error) {
      let msg = error.message;
      try {
        const b = await (error as { context?: Response }).context?.json();
        if (b?.error) msg = b.error;
      } catch { /* sin cuerpo */ }
      return { ok: false, error: msg };
    }
    await load();
    return data as InviteResult;
  }

  const invite = (input: { email: string; full_name: string; role_id: string; method: InviteMethod }) => callAdmin({ action: 'invite', ...input });
  const tempPassword = (userId: string) => callAdmin({ action: 'temp_password', user_id: userId });
  const resend = (userId: string, sendEmail: boolean) => callAdmin({ action: 'resend', user_id: userId, send_email: sendEmail });
  const removeUser = (userId: string) => callAdmin({ action: 'delete', user_id: userId });

  async function saveRole(input: { name: string; description: string | null; permissions: Permissions }, id?: string) {
    const row = { ...input, permissions: input.permissions as unknown as NonNullable<Json> };
    const { error } = id
      ? await supabase.from('roles').update(row).eq('id', id)
      : await supabase.from('roles').insert({ ...row, organization_id: orgId, is_system: false });
    if (error) return friendlyUserError(error);
    await load();
    return null;
  }

  async function deleteRole(id: string) {
    const { error } = await supabase.from('roles').delete().eq('id', id);
    if (error) return friendlyUserError(error);
    await load();
    return null;
  }

  return { users, roles, loading, error, reload: load, updateUser, invite, resend, tempPassword, removeUser, saveRole, deleteRole };
}
