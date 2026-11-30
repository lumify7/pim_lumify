import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { feedToCsv, type Feed } from '@/lib/channels';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Feed de productos de un canal.
 * Autenticación: cabecera `Authorization: Bearer <token>` (recomendado) o `?token=`.
 * Formato: JSON por defecto, CSV con `?format=csv`.
 * La validación del token y los permisos se hacen en la base de datos (channel_feed).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params;
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : req.nextUrl.searchParams.get('token') ?? '';
  const format = req.nextUrl.searchParams.get('format') === 'csv' ? 'csv' : 'json';

  if (!UUID.test(channelId) || !token) {
    return NextResponse.json({ error: 'Feed no disponible' }, { status: 401 });
  }

  const supabase = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc('channel_feed', { p_channel: channelId, p_token: token });
  if (error) {
    // Misma respuesta para canal inexistente, token incorrecto o feed desactivado
    return NextResponse.json({ error: 'Feed no disponible' }, { status: 401 });
  }

  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (format === 'csv') {
    return new NextResponse('﻿' + feedToCsv(data as unknown as Feed), {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `inline; filename="feed-${channelId}.csv"` },
    });
  }
  return NextResponse.json(data, { headers });
}
