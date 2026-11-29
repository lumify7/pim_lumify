'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePermissions } from '@/hooks/usePermissions';
import { useToast } from '@/hooks/useToast';

const ALL_LOCALES = ['ES', 'EN', 'FR', 'DE', 'IT', 'PT', 'NL', 'PL', 'CA', 'EU', 'GL'];

/** Selector del idioma de trabajo + alta rápida de idiomas de la empresa. */
export function LocaleSwitcher({ value, onChange, size = 'md' }: { value: string; onChange: (l: string) => void; size?: 'sm' | 'md' }) {
  const user = useCurrentUser();
  const { canWrite } = usePermissions();
  const toast = useToast();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const locales = user.organization.locales.length ? user.organization.locales : ['ES'];
  const available = ALL_LOCALES.filter((l) => !locales.includes(l));
  const style = size === 'sm' ? { fontSize: 10, padding: '3px 8px' } : undefined;

  async function add(locale: string) {
    setAdding(false);
    if (!locale) return;
    const { error } = await createClient().from('organizations')
      .update({ locales: [...locales, locale] }).eq('id', user.organization.id);
    if (error) return toast('No se ha podido añadir el idioma', error.message, 'error');
    toast('Idioma añadido', `Ya puedes traducir las fichas a ${locale}.`);
    onChange(locale);
    router.refresh();
  }

  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      {locales.map((l) => (
        <button key={l} type="button" className={l === value ? 'pdp-lang-option active' : 'pdp-lang-option'} style={style}
          onClick={() => onChange(l)} title={`Trabajar en ${l}`}>{l}</button>
      ))}
      {canWrite('configuracion') && available.length > 0 && size === 'md' && (
        adding ? (
          <select className="pdp-filter-select" autoFocus defaultValue="" onBlur={() => setAdding(false)} onChange={(e) => add(e.target.value)}>
            <option value="">Idioma…</option>
            {available.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        ) : (
          <button type="button" className="pdp-lang-add" onClick={() => setAdding(true)} title="Añadir idioma de trabajo">+</button>
        )
      )}
    </div>
  );
}
