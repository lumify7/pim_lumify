import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/**
 * Destino de los enlaces de email de Supabase (confirmación de cuenta,
 * invitación, recuperación de contraseña). Admite flujo PKCE (?code=) y
 * token_hash (?token_hash=&type=).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const nextParam = searchParams.get('next') ?? '/dashboard';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/dashboard';

  const supabase = await createClient();
  let error: { message: string } | null = null;

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
  } else {
    error = { message: 'Enlace no válido' };
  }

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('El enlace no es válido o ha caducado.')}`);
  }

  await supabase.rpc('touch_last_access');
  const destination = type === 'recovery' ? '/restablecer' : next;
  return NextResponse.redirect(`${origin}${destination}`);
}
