'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePermissions } from '@/hooks/usePermissions';
import { localeName, orgLocales } from '@/lib/locales';

/**
 * Selector del idioma de trabajo. Solo ofrece idiomas ya configurados en
 * Configuración (aquí nunca se dan de alta idiomas nuevos).
 *
 * - Sin `shown`: muestra todos los idiomas configurados.
 * - Con `shown`: muestra esos y el botón «+» permite añadir a la vista
 *   cualquier otro idioma configurado.
 */
export function LocaleSwitcher({
  value, onChange, shown, onAdd, size = 'md',
}: {
  value: string;
  onChange: (l: string) => void;
  shown?: string[];
  onAdd?: (l: string) => void;
  size?: 'sm' | 'md';
}) {
  const user = useCurrentUser();
  const { canWrite } = usePermissions();
  const [adding, setAdding] = useState(false);
  const configured = orgLocales(user.organization.locales);
  const visible = shown ? configured.filter((l) => shown.includes(l) || l === value) : configured;
  const addable = shown ? configured.filter((l) => !visible.includes(l)) : [];
  const style = size === 'sm' ? { fontSize: 10, padding: '3px 8px' } : undefined;

  function add(locale: string) {
    setAdding(false);
    if (!locale) return;
    onAdd?.(locale);
    onChange(locale);
  }

  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      {visible.map((l) => (
        <button key={l} type="button" className={l === value ? 'pdp-lang-option active' : 'pdp-lang-option'} style={style}
          onClick={() => onChange(l)} title={`Trabajar en ${localeName(l)}`}>{l}</button>
      ))}
      {shown && addable.length > 0 && (
        adding ? (
          <select className="pdp-filter-select" autoFocus defaultValue="" onBlur={() => setAdding(false)} onChange={(e) => add(e.target.value)}>
            <option value="">Idioma…</option>
            {addable.map((l) => <option key={l} value={l}>{l} · {localeName(l)}</option>)}
          </select>
        ) : (
          <button type="button" className="pdp-lang-add" style={style} onClick={() => setAdding(true)}
            title="Añadir uno de los idiomas configurados">+</button>
        )
      )}
      {configured.length === 1 && canWrite('configuracion') && size === 'md' && (
        <Link href="/configuracion" className="mf-hint" style={{ marginLeft: 4 }} title="Los idiomas se configuran en Configuración">
          Configurar idiomas
        </Link>
      )}
    </div>
  );
}
