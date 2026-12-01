'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { toLabels, type Attribute, type AttributeGroup, type AttributeInput, type AttributeOption, type ChannelRef } from '@/lib/attributes';

/** Traduce errores de Postgres a mensajes comprensibles. */
function friendlyError(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe un registro con ese código o nombre.';
  if (e.code === '42501') return 'No tienes permiso para realizar esta acción.';
  if (e.code === '23514') return 'Algún valor no es válido (revisa el código: solo minúsculas, números y _).';
  return e.message;
}

/**
 * CRUD de atributos, grupos y la visibilidad por canal de la organización
 * del usuario. RLS garantiza que solo se ven/modifican datos propios.
 */
export function useAttributes() {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [groups, setGroups] = useState<AttributeGroup[]>([]);
  const [channels, setChannels] = useState<ChannelRef[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [attrs, grps, chs, use] = await Promise.all([
      supabase
        .from('attributes')
        .select('id, code, name, labels, description, type, level, status, group_id, is_required, is_filterable, is_pdp_visible, is_exportable, is_localizable, all_channels, options, regulation, sort_order, attribute_channels(channel_id)')
        .eq('organization_id', orgId)
        .order('sort_order')
        .order('name'),
      supabase.from('attribute_groups').select('id, name, sort_order, scope').eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.from('channels').select('id, name').eq('organization_id', orgId).order('name'),
      supabase.rpc('attribute_usage'),
    ]);
    const firstError = attrs.error || grps.error || chs.error || use.error;
    if (firstError) {
      setError(friendlyError(firstError));
      setLoading(false);
      return;
    }
    setAttributes(
      (attrs.data ?? []).map(({ attribute_channels, options, labels, ...a }) => ({
        ...a,
        labels: toLabels(labels),
        options: (Array.isArray(options) ? options : []) as AttributeOption[],
        channel_ids: (attribute_channels ?? []).map((c) => c.channel_id),
      })),
    );
    setGroups(grps.data ?? []);
    setChannels(chs.data ?? []);
    setUsage(Object.fromEntries((use.data ?? []).map((u) => [u.attribute_id, Number(u.products)])));
    setLoading(false);
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function syncChannels(attributeId: string, input: AttributeInput) {
    const del = await supabase.from('attribute_channels').delete().eq('attribute_id', attributeId);
    if (del.error) throw del.error;
    if (!input.all_channels && input.channel_ids.length) {
      const ins = await supabase.from('attribute_channels').insert(
        input.channel_ids.map((channel_id) => ({ attribute_id: attributeId, channel_id, organization_id: orgId })),
      );
      if (ins.error) throw ins.error;
    }
  }

  function toRow(input: AttributeInput) {
    const { channel_ids: _ignored, ...row } = input;
    return { ...row, options: row.options as unknown as Database_Json, labels: row.labels as Database_Json, organization_id: orgId };
  }

  /** Devuelve null si va bien o el mensaje de error. */
  async function createAttribute(input: AttributeInput): Promise<string | null> {
    const { data, error } = await supabase.from('attributes').insert(toRow(input)).select('id').single();
    if (error) return friendlyError(error);
    try {
      await syncChannels(data.id, input);
    } catch (e) {
      return friendlyError(e as { message: string });
    }
    await load();
    return null;
  }

  async function updateAttribute(id: string, input: AttributeInput): Promise<string | null> {
    const { organization_id: _org, ...row } = toRow(input);
    const { error } = await supabase.from('attributes').update(row).eq('id', id);
    if (error) return friendlyError(error);
    try {
      await syncChannels(id, input);
    } catch (e) {
      return friendlyError(e as { message: string });
    }
    await load();
    return null;
  }

  async function deleteAttribute(id: string): Promise<string | null> {
    const { error } = await supabase.from('attributes').delete().eq('id', id);
    if (error) return friendlyError(error);
    await load();
    return null;
  }

  async function createGroup(name: string, scope: 'product' | 'asset' = 'product'): Promise<string | null> {
    const sort = groups.reduce((m, g) => Math.max(m, g.sort_order), 0) + 1;
    const { error } = await supabase.from('attribute_groups').insert({ name, organization_id: orgId, sort_order: sort, scope });
    if (error) return friendlyError(error);
    await load();
    return null;
  }

  async function deleteGroup(id: string): Promise<string | null> {
    const { error } = await supabase.from('attribute_groups').delete().eq('id', id);
    if (error) return friendlyError(error);
    await load();
    return null;
  }

  return {
    attributes, groups, channels, usage, loading, error, reload: load,
    createAttribute, updateAttribute, deleteAttribute, createGroup, deleteGroup,
  };
}

type Database_Json = NonNullable<import('@/lib/types/database').Json>;
