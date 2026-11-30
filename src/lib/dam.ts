/** Utilidades puras del DAM (sin React ni Supabase). */
import type { Database, Json } from '@/lib/types/database';

export type AssetType = Database['public']['Enums']['asset_type'];

export type Asset = {
  id: string;
  file_name: string;
  file_path: string;
  file_type: AssetType;
  mime_type: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  metadata: Record<string, Json>;
  created_at: string;
  uploaded_by: string | null;
  products: { id: string; sku: string; name: string; is_main: boolean }[];
  channel_ids: string[];
};

export const ASSET_TYPES: Record<AssetType, { label: string; color: string; icon: string; tag: string }> = {
  image: { label: 'Imagen', color: 'rgba(99,102,241,0.15)', icon: '🖼', tag: 'tag-indigo' },
  video: { label: 'Vídeo', color: 'rgba(245,158,11,0.15)', icon: '🎬', tag: 'tag-amber' },
  pdf: { label: 'PDF', color: 'rgba(239,68,68,0.15)', icon: '📄', tag: 'tag-red' },
  doc: { label: 'Doc', color: 'rgba(59,130,246,0.15)', icon: '📝', tag: 'tag-blue' },
};

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // límite del bucket

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'bmp', 'tif', 'tiff', 'heic'];
const VIDEO_EXT = ['mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv'];

export function assetTypeOf(name: string, mime?: string | null): AssetType {
  const m = (mime ?? '').toLowerCase();
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  if (m.startsWith('image/') || IMAGE_EXT.includes(ext)) return 'image';
  if (m.startsWith('video/') || VIDEO_EXT.includes(ext)) return 'video';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  return 'doc';
}

/** Nombre seguro para la ruta de Storage (sin tildes, espacios ni símbolos). */
export function safeFileName(name: string) {
  const dot = name.lastIndexOf('.');
  const rawExt = dot > 0 ? name.slice(dot + 1) : '';
  const hasExt = /^[a-z0-9]{1,8}$/i.test(rawExt);
  const base = hasExt ? name.slice(0, dot) : name;
  const ext = hasExt ? rawExt.toLowerCase() : '';
  const clean = base.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'archivo';
  return ext ? `${clean}.${ext}` : clean;
}

/** Ruta dentro del bucket: {org}/{id}/{nombre}. La política de Storage exige el org al principio. */
export function storagePath(orgId: string, assetId: string, name: string) {
  return `${orgId}/${assetId}/${safeFileName(name)}`;
}

export function formatBytes(n: number | null | undefined) {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

/** Filtro de la biblioteca: texto (nombre, SKU o producto), tipos y canales. */
export function filterAssets(list: Asset[], f: { terms: string[]; types: Set<AssetType>; channels: Set<string>; link: 'all' | 'linked' | 'unlinked' }) {
  const terms = f.terms.map((t) => t.toLowerCase());
  return list.filter((a) => {
    if (f.types.size && !f.types.has(a.file_type)) return false;
    if (f.channels.size && !a.channel_ids.some((c) => f.channels.has(c))) return false;
    if (f.link === 'linked' && !a.products.length) return false;
    if (f.link === 'unlinked' && a.products.length) return false;
    if (!terms.length) return true;
    const hay = [a.file_name, a.alt_text ?? '', ...a.products.flatMap((p) => [p.sku, p.name])].join(' ').toLowerCase();
    return terms.some((t) => hay.includes(t));
  });
}

/** Limpia texto de búsqueda para usarlo en un filtro `or` de PostgREST. */
export function searchTerm(q: string) {
  return q.replace(/[,()%*\\"]/g, ' ').trim().slice(0, 60);
}
