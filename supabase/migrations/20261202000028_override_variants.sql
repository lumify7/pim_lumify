-- Variantes con publicación forzada: también se envían a las tiendas y salen en los feeds.
-- Forzar o quitar el forzado de una variante marca a su padre para sincronizar.
do $$
declare f text; def text;
begin
  foreach f in array array['public.channel_sync_payload(uuid, integer)', 'public.channel_feed(uuid, text)'] loop
    select pg_get_functiondef(f::regprocedure) into def;
    def := replace(def, 'coalesce(vc.is_publishable, true)', '(coalesce(vc.is_publishable, true) or v.compliance_override)');
    if def not like '%or v.compliance_override%' then raise exception 'No se ha podido actualizar %', f; end if;
    execute def;
  end loop;
  foreach f in array array['public.force_publish(uuid, text, boolean)', 'public.remove_compliance_override(uuid)'] loop
    select pg_get_functiondef(f::regprocedure) into def;
    def := replace(def, $r$perform set_config('lumify.override', '', true);$r$,
                        $r$perform set_config('lumify.override', '', true);
  perform private.mark_sync(p_product);$r$);
    if def not like '%mark_sync(p_product)%' then raise exception 'No se ha podido actualizar %', f; end if;
    execute def;
  end loop;
end $$;
