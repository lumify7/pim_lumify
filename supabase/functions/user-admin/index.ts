// Edge Function «user-admin»: invitar, reenviar invitación y eliminar usuarios.
// Necesita la service_role (Auth Admin API), por eso no se hace desde el navegador.
// Los permisos se comprueban en la base de datos con el JWT del usuario que llama.
//
// POST { action: 'invite', email, full_name?, role_id, method: 'link'|'email'|'password', redirect_origin }
// POST { action: 'resend', user_id, send_email, redirect_origin }
// POST { action: 'temp_password', user_id }   ← no depende de los enlaces de email de Supabase
// POST { action: 'delete', user_id }
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Solo se aceptan orígenes http(s) sin ruta; Supabase además los valida contra su lista de URLs permitidas. */
function cleanOrigin(o: unknown) {
  try {
    const u = new URL(String(o));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** Contraseña aleatoria legible (sin caracteres ambiguos), con mayúscula, minúscula y número. */
function tempPassword(length = 14) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789'];
  const all = sets.join('');
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length];
  const out = [...sets.map(pick), ...Array.from({ length: length - sets.length }, () => pick(all))];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

function friendly(message: string) {
  if (/rate limit/i.test(message)) return 'Se ha alcanzado el límite de emails de Supabase (unos 2 por hora sin SMTP propio). Usa «Copiar enlace» o configura un SMTP.';
  if (/already been registered|already registered|already exists/i.test(message)) return 'Ese email ya tiene una cuenta en Lumify.';
  if (/unexpected failure/i.test(message)) return 'El servicio de autenticación de Supabase ha fallado al crear el enlace. Usa «Contraseña temporal» o inténtalo más tarde.';
  if (/database error deleting user/i.test(message)) return 'No se puede eliminar: debe quedar al menos un usuario activo con permiso de gestión de usuarios.';
  return message;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Petición no válida' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const origin = cleanOrigin(body.redirect_origin);

  // Enlace propio (token_hash) para que lo verifique /auth/callback en el servidor
  async function link(type: 'invite' | 'recovery', email: string, data?: Record<string, unknown>) {
    const { data: res, error } = await admin.auth.admin.generateLink({
      type, email, options: { data, redirectTo: origin ? `${origin}/restablecer` : undefined },
    } as never);
    if (error) throw new Error(friendly(error.message));
    const hashed = (res as { properties?: { hashed_token?: string } }).properties?.hashed_token;
    if (!hashed || !origin) throw new Error('No se ha podido generar el enlace');
    return `${origin}/auth/callback?token_hash=${encodeURIComponent(hashed)}&type=${type}&next=/restablecer`;
  }

  try {
    if (body.action === 'invite') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const fullName = String(body.full_name ?? '').trim();
      // 1) Crea la invitación: valida permisos, email y rol con el JWT del usuario
      const { error: invError } = await asUser.rpc('create_invitation', { p_email: email, p_full_name: fullName, p_role: body.role_id });
      if (invError) return json({ error: friendly(invError.message) }, invError.code === '42501' ? 403 : 400);
      if (!origin) return json({ error: 'Origen no válido' }, 400);

      // 2) Crea el usuario en Auth (el trigger lo une a la empresa con el rol de la invitación)
      const method = body.method ?? (body.send_email ? 'email' : 'link');
      if (method === 'password') {
        const password = tempPassword();
        const { error } = await admin.auth.admin.createUser({
          email, password, email_confirm: true,
          user_metadata: { full_name: fullName, must_change_password: true },
          // Marca de invitación: solo así el trigger lo une a la empresa (el usuario no puede escribir app_metadata)
          app_metadata: { lumify_invite: true },
        });
        if (error) return json({ error: friendly(error.message) }, 400);
        return json({ ok: true, sent: false, password });
      }
      if (method === 'email') {
        const { error } = await admin.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName }, redirectTo: `${origin}/auth/confirm?next=/restablecer`,
        });
        if (error) return json({ error: friendly(error.message) }, 400);
        return json({ ok: true, sent: true });
      }
      const invite = await link('invite', email, { full_name: fullName });
      return json({ ok: true, sent: false, link: invite });
    }

    const userId = String(body.user_id ?? '');
    const { data: target, error: permError } = await asUser.rpc('can_manage_user', { p_user: userId });
    if (permError || !target?.ok) return json({ error: 'No tienes permiso para gestionar este usuario' }, 403);

    if (body.action === 'resend') {
      if (!origin) return json({ error: 'Origen no válido' }, 400);
      if (body.send_email) {
        const { error } = await asUser.auth.resetPasswordForEmail(target.email, { redirectTo: `${origin}/auth/callback?next=/restablecer` });
        if (error) return json({ error: friendly(error.message) }, 400);
        return json({ ok: true, sent: true });
      }
      return json({ ok: true, sent: false, link: await link('recovery', target.email) });
    }

    if (body.action === 'temp_password') {
      const password = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(userId, {
        password, email_confirm: true, user_metadata: { must_change_password: true },
      });
      if (error) return json({ error: friendly(error.message) }, 400);
      return json({ ok: true, sent: false, password });
    }

    if (body.action === 'delete') {
      // La regla «debe quedar un administrador» la aplica la base de datos al borrar
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) return json({ error: friendly(error.message) }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Acción no válida' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
