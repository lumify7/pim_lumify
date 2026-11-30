'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LOCALE_CATALOG, localeName, orgLocales } from '@/lib/locales';

/** Idiomas de trabajo de la empresa. Es el único sitio donde se dan de alta o baja. */
export function LocalesSettings({ canWrite }: { canWrite: boolean }) {
  const user = useCurrentUser();
  const toast = useToast();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [locales, setLocales] = useState(orgLocales(user.organization.locales));
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [toAdd, setToAdd] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const primary = locales[0];
  const available = LOCALE_CATALOG.filter((l) => !locales.includes(l.code));

  useEffect(() => setLocales(orgLocales(user.organization.locales)), [user.organization.locales]);

  // Cuántos valores traducidos hay en cada idioma (para avisar antes de quitarlo)
  useEffect(() => {
    (async () => {
      const entries = await Promise.all(locales.slice(1).map(async (l) => {
        const { count } = await supabase.from('product_attributes').select('product_id', { count: 'exact', head: true })
          .eq('organization_id', user.organization.id).eq('locale', l);
        return [l, count ?? 0] as const;
      }));
      setUsage(Object.fromEntries(entries));
    })();
  }, [supabase, locales, user.organization.id]);

  async function persist(next: string[], okTitle: string, okMsg: string) {
    setBusy(true);
    const { error } = await supabase.from('organizations').update({ locales: next }).eq('id', user.organization.id);
    setBusy(false);
    if (error) {
      toast('No se ha podido guardar', error.code === '42501' ? 'No tienes permiso para cambiar la configuración.' : error.message, 'error');
      return false;
    }
    setLocales(next);
    toast(okTitle, okMsg);
    router.refresh(); // recarga los idiomas del usuario en toda la app
    return true;
  }

  async function add() {
    if (!toAdd) return;
    if (await persist([...locales, toAdd], 'Idioma añadido', `${localeName(toAdd)} ya está disponible en fichas y atributos.`)) setToAdd('');
  }

  async function move(code: string, dir: -1 | 1) {
    const i = locales.indexOf(code);
    const j = i + dir;
    if (i < 1 || j < 1 || j >= locales.length) return; // el principal no se mueve
    const next = [...locales];
    [next[i], next[j]] = [next[j], next[i]];
    await persist(next, 'Orden actualizado', 'Se ha cambiado el orden de los idiomas.');
  }

  async function remove() {
    if (!removing) return;
    const code = removing;
    if (await persist(locales.filter((l) => l !== code), 'Idioma quitado', `${localeName(code)} ya no aparece en la plataforma.`)) setRemoving(null);
  }

  return (
    <div className="panel">
      <div className="panel-title">Idiomas de trabajo</div>
      <div className="activity-time" style={{ marginBottom: 12 }}>
        Son los idiomas en los que se traducen atributos, opciones y fichas de producto. En la PDP solo se pueden usar los que configures aquí.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {locales.map((l, i) => (
          <div key={l} className="attr-option-row">
            <span className="opt-value">{l}</span>
            <span className="opt-label">
              {localeName(l)}
              {l === primary && <span className="attr-tag" style={{ marginLeft: 8 }}>★ Principal</span>}
              {l !== primary && usage[l] ? <span className="activity-time" style={{ marginLeft: 8 }}>{usage[l]} valores traducidos</span> : null}
            </span>
            {canWrite && l !== primary && (
              <>
                <button className="mini-btn" disabled={busy || i <= 1} onClick={() => move(l, -1)} title="Subir">↑</button>
                <button className="mini-btn" disabled={busy || i === locales.length - 1} onClick={() => move(l, 1)} title="Bajar">↓</button>
                <button className="opt-remove" disabled={busy} onClick={() => setRemoving(l)} title={`Quitar ${localeName(l)}`}>✕</button>
              </>
            )}
          </div>
        ))}
      </div>

      {canWrite && (
        <div className="attr-option-add" style={{ marginTop: 12 }}>
          <select className="mf-select" value={toAdd} onChange={(e) => setToAdd(e.target.value)} style={{ flex: 1 }}>
            <option value="">Selecciona un idioma…</option>
            {available.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.name}</option>)}
          </select>
          <button className="attr-option-add-btn" type="button" disabled={!toAdd || busy} onClick={add}>+ Añadir idioma</button>
        </div>
      )}
      <div className="mf-hint" style={{ marginTop: 10 }}>
        El idioma principal ({localeName(primary)}) es el de los nombres base de atributos y opciones, y no se puede quitar.
      </div>

      <ConfirmDialog
        open={Boolean(removing)}
        title={`Quitar ${removing ? localeName(removing) : ''}`}
        message={removing && usage[removing]
          ? `Hay ${usage[removing]} valores traducidos en ${removing}. No se borran: dejarán de mostrarse y volverán si añades el idioma de nuevo.`
          : 'El idioma dejará de estar disponible en fichas y atributos.'}
        confirmLabel="Quitar idioma"
        busy={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
