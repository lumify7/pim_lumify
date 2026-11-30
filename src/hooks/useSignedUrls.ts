'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const BUCKET = 'assets';
const TTL_SECONDS = 60 * 60;
// Caché compartida entre pantallas: ruta → { url, caduca }
const cache = new Map<string, { url: string; expires: number }>();

function fresh(path: string) {
  const hit = cache.get(path);
  return hit && hit.expires > Date.now() + 60_000 ? hit.url : null;
}

/**
 * URLs firmadas (temporales) para mostrar archivos del bucket privado.
 * Solo funcionan para quien tiene acceso a la organización (RLS de Storage).
 */
export function useSignedUrls(paths: string[]) {
  const supabase = useMemo(() => createClient(), []);
  const key = useMemo(() => Array.from(new Set(paths)).sort().join('\n'), [paths]);
  const [, setVersion] = useState(0);

  useEffect(() => {
    const missing = key ? key.split('\n').filter((p) => !fresh(p)) : [];
    if (!missing.length) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < missing.length; i += 100) {
        const batch = missing.slice(i, i + 100);
        const { data } = await supabase.storage.from(BUCKET).createSignedUrls(batch, TTL_SECONDS);
        (data ?? []).forEach((d) => {
          if (d.signedUrl && d.path) cache.set(d.path, { url: d.signedUrl, expires: Date.now() + TTL_SECONDS * 1000 });
        });
      }
      if (!cancelled) setVersion((v) => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, key]);

  return (path: string | null | undefined) => (path ? fresh(path) : null);
}

/** URL firmada de descarga (con el nombre original del archivo). */
export async function downloadUrl(path: string, fileName: string) {
  const { data, error } = await createClient().storage.from(BUCKET).createSignedUrl(path, 120, { download: fileName });
  if (error) throw error;
  return data.signedUrl;
}
