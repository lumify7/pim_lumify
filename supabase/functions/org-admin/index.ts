// Edge Function «org-admin»: eliminar una empresa por completo.
// Solo el administrador de la plataforma; los permisos y reglas se comprueban en
// la base de datos con el JWT de quien llama (admin_prepare_org_deletion).
//
// POST { action: 'delete', organization_id, confirm_name }
//   1) valida y obtiene usuarios y archivos de la empresa
//   2) borra los archivos del Storage
//   3) borra la empresa y todos sus datos (cascada)
//   4) borra las cuentas de acceso de sus usuarios
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

type Prepared = { name: string; user_ids: string[]; files: { bucket: string; path: string }[]; products: number; assets: number };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Petición no válida' }, 400);
  }
  if (body.action !== 'delete') return json({ error: 'Acción no válida' }, 400);
  const orgId = String(body.organization_id ?? '');
  const confirm = String(body.confirm_name ?? '');

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // 1) Validación (permiso, nombre, propia empresa, suscripción de pago…)
  const { data, error } = await asUser.rpc('admin_prepare_org_deletion', { p_org: orgId, p_confirm: confirm });
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 400);
  const prep = data as Prepared;

  // 2) Archivos del Storage (en lotes)
  const byBucket = new Map<string, string[]>();
  for (const f of prep.files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  let filesFailed = 0;
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmError } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (rmError) filesFailed += paths.slice(i, i + 100).length;
    }
  }
  if (filesFailed) return json({ error: `No se han podido borrar ${filesFailed} archivo(s). La empresa no se ha eliminado; inténtalo de nuevo.` }, 500);

  // 3) Empresa y todos sus datos
  const { error: delError } = await asUser.rpc('admin_delete_organization', { p_org: orgId, p_confirm: confirm });
  if (delError) return json({ error: delError.message }, 400);

  // 4) Cuentas de acceso (ya sin empresa)
  let usersFailed = 0;
  for (const id of prep.user_ids) {
    const { error: uError } = await admin.auth.admin.deleteUser(id);
    if (uError && !/not found/i.test(uError.message)) usersFailed++;
  }

  return json({
    ok: true, name: prep.name, users: prep.user_ids.length, products: prep.products, assets: prep.assets,
    files: prep.files.length, users_failed: usersFailed,
  });
});
