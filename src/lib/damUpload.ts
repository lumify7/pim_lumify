/** Subida de archivos al DAM (navegador). Compartido por el DAM y la ficha de producto. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { MAX_UPLOAD_BYTES, assetTypeOf, storagePath } from '@/lib/dam';

const BUCKET = 'assets';
export type UploadResult = { name: string; ok: boolean; error?: string; id?: string };

export function friendlyStorageError(e: { code?: string; message: string; statusCode?: string }) {
  if (e.code === '42501' || e.statusCode === '403' || /row-level security/i.test(e.message)) return 'No tienes permiso para realizar esta acción.';
  if (/exceeded the maximum allowed size|Payload too large/i.test(e.message)) return 'El archivo supera el tamaño máximo (500 MB).';
  return e.message;
}

/** Medidas de una imagen (si el navegador puede leerla). */
export async function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close();
    return size;
  } catch {
    return null;
  }
}

async function uploadOne(
  supabase: SupabaseClient<Database>, orgId: string, userId: string, file: File,
  opts: { productIds?: string[]; channelIds?: string[] },
): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) return { name: file.name, ok: false, error: 'Supera el máximo de 500 MB' };
  const id = crypto.randomUUID();
  const path = storagePath(orgId, id, file.name);
  const type = assetTypeOf(file.name, file.type);
  const dims = type === 'image' ? await imageSize(file) : null;
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (up.error) return { name: file.name, ok: false, error: friendlyStorageError(up.error) };
  const { error } = await supabase.from('assets').insert({
    id, organization_id: orgId, file_name: file.name, file_path: path, file_type: type,
    mime_type: file.type || null, size_bytes: file.size, width: dims?.width ?? null, height: dims?.height ?? null,
    uploaded_by: userId,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]); // no dejar archivos huérfanos
    return { name: file.name, ok: false, error: friendlyStorageError(error) };
  }
  if (opts.productIds?.length) {
    const r = await supabase.from('product_assets').insert(opts.productIds.map((product_id) => ({ product_id, asset_id: id, organization_id: orgId })));
    if (r.error) return { name: file.name, ok: false, id, error: `Subido, pero no se ha podido vincular: ${friendlyStorageError(r.error)}` };
  }
  if (opts.channelIds?.length) {
    await supabase.from('asset_channels').insert(opts.channelIds.map((channel_id) => ({ channel_id, asset_id: id, organization_id: orgId })));
  }
  return { name: file.name, ok: true, id };
}

/** Sube varios archivos, 3 a la vez. */
export async function uploadAssets(
  supabase: SupabaseClient<Database>, orgId: string, userId: string, files: File[],
  opts: { productIds?: string[]; channelIds?: string[] }, onEach?: (r: UploadResult) => void,
) {
  const results: UploadResult[] = [];
  const queue = [...files];
  async function worker() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const r = await uploadOne(supabase, orgId, userId, file, opts);
      results.push(r);
      onEach?.(r);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return results;
}
