'use client';

import { useCallback, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { searchTerm } from '@/lib/dam';
import type { ProductRef } from '@/hooks/useDam';

/** Búsqueda de productos por SKU o nombre (20 resultados), estable entre renders. */
export function useProductSearch() {
  const supabase = useMemo(() => createClient(), []);
  const orgId = useCurrentUser().organization.id;
  return useCallback(async (q: string): Promise<ProductRef[]> => {
    const t = searchTerm(q);
    let query = supabase.from('products').select('id, sku, name').eq('organization_id', orgId).order('sku').limit(20);
    if (t) query = query.or(`sku.ilike.%${t}%,name.ilike.%${t}%`);
    const { data } = await query;
    return data ?? [];
  }, [supabase, orgId]);
}
