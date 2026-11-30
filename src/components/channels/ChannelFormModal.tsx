'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  CHANNEL_STATUSES, CHANNEL_TYPES, CONNECTORS, INTEGRATIONS_BY_TYPE, STORE_CONNECTORS, isValidEndpoint, kindAllowedForType, suggestSettings,
  type Channel, type ChannelInput, type ChannelSettings, type ConnectorKind,
} from '@/lib/channels';
import { localeName, orgLocales } from '@/lib/locales';
import { cn } from '@/lib/utils';

const EMPTY: ChannelInput = {
  name: '', type: 'ecommerce', connector: '', endpoint_url: '', description: '', locales: [], status: 'pending',
  feed_enabled: false, feed_format: 'json', only_published: true, connector_kind: 'none', settings: {},
};

type AttrRef = { code: string; name: string; type: string };

const MAPPING: { key: keyof ChannelSettings; label: string; types?: string[]; hint?: string }[] = [
  { key: 'description_attr', label: 'Descripción', types: ['text', 'text_multiline'] },
  { key: 'short_description_attr', label: 'Descripción corta', types: ['text', 'text_multiline'] },
  { key: 'price_attr', label: 'Precio', types: ['decimal', 'integer'] },
  { key: 'compare_price_attr', label: 'Precio anterior (tachado)', types: ['decimal', 'integer'], hint: 'Solo si es mayor que el precio' },
  { key: 'brand_attr', label: 'Marca / fabricante', types: ['text', 'select'] },
  { key: 'barcode_attr', label: 'Código de barras (EAN/GTIN)', types: ['text', 'integer'] },
];

export function ChannelFormModal({
  open, channel, existingNames, onClose, onSave, onClearCredentials,
}: {
  open: boolean;
  channel: Channel | null;
  existingNames: string[];
  onClose: () => void;
  onSave: (input: ChannelInput, id: string | null, credentials?: { apiKey: string; apiSecret: string }) => Promise<{ error: string | null }>;
  onClearCredentials: (id: string) => Promise<string | null>;
}) {
  const user = useCurrentUser();
  const locales = orgLocales(user.organization.locales);
  const supabase = useMemo(() => createClient(), []);
  const [form, setForm] = useState<ChannelInput>(EMPTY);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [attrs, setAttrs] = useState<AttrRef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setApiKey('');
    setApiSecret('');
    if (channel) {
      const { name, type, connector, endpoint_url, description, locales: l, status, feed_enabled, feed_format, only_published, connector_kind, settings } = channel;
      setForm({ name, type, connector: connector ?? '', endpoint_url: endpoint_url ?? '', description: description ?? '', locales: l, status,
        feed_enabled, feed_format, only_published, connector_kind: connector_kind ?? 'none', settings: settings ?? {} });
    } else setForm({ ...EMPTY, locales: [locales[0]] });
    (async () => {
      const { data } = await supabase.from('attributes').select('code, name, type')
        .eq('organization_id', user.organization.id).eq('status', 'active').order('name');
      setAttrs(data ?? []);
    })();
  }, [open, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof ChannelInput>(k: K, v: ChannelInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setSetting = (k: keyof ChannelSettings, v: string) => setForm((f) => ({ ...f, settings: { ...f.settings, [k]: v || undefined } }));
  const store = form.connector_kind !== 'none' ? STORE_CONNECTORS[form.connector_kind] : null;
  const integrations = INTEGRATIONS_BY_TYPE[form.type] ?? [];
  const soonSelected = form.connector_kind === 'none' && integrations.some((o) => 'soon' in o && o.id === form.connector);

  // Al cambiar el tipo se quita un conector que no corresponde (p. ej. Shopify en un marketplace)
  function changeType(type: ChannelInput['type']) {
    setForm((f) => (kindAllowedForType(f.connector_kind, type)
      ? { ...f, type }
      : { ...f, type, connector_kind: 'none', connector: '' }));
  }

  /** Plataforma sin conector directo todavía: se guarda como etiqueta y funciona con el feed. */
  function chooseSoon(label: string) {
    setForm((f) => ({ ...f, connector_kind: 'none', connector: label, feed_enabled: true }));
  }

  function chooseKind(kind: ConnectorKind) {
    setForm((f) => {
      const next = { ...f, connector_kind: kind };
      if (kind === 'none') next.connector = '';
      if (kind !== 'none') {
        next.connector = STORE_CONNECTORS[kind].label;
        // Primera vez: proponemos el mapeo según los códigos de atributo existentes
        if (!Object.values(f.settings).some(Boolean)) next.settings = { ...suggestSettings(attrs.map((a) => a.code)), locale: f.locales[0] };
      }
      return next;
    });
  }

  async function submit() {
    const name = form.name.trim();
    if (!name) return setError('El nombre del canal es obligatorio.');
    if (existingNames.some((n) => n.toLowerCase() === name.toLowerCase() && n !== channel?.name)) return setError('Ya existe un canal con ese nombre.');
    if (!form.locales.length) return setError('Elige al menos un idioma de publicación.');
    let endpoint = form.endpoint_url?.trim() ?? '';
    if (form.connector_kind === 'shopify' && endpoint && !/^https?:\/\//.test(endpoint)) endpoint = `https://${endpoint}`;
    if (!isValidEndpoint(endpoint)) return setError('El endpoint debe ser una URL que empiece por https://');
    if (store) {
      if (!endpoint) return setError(`Indica ${store.endpointLabel.toLowerCase()}.`);
      if (!endpoint.startsWith('https://')) return setError('La tienda debe usar https:// para enviar las credenciales de forma segura.');
      if (form.connector_kind === 'shopify' && !/\.myshopify\.com(\/|$)/i.test(endpoint)) return setError('Para Shopify usa el dominio «tutienda.myshopify.com», no el dominio propio.');
      if (!channel?.api_key_hint && !apiKey) return setError(`Introduce ${store.keyLabel}.`);
      if (store.secretLabel && apiKey && !apiSecret) return setError(`Introduce también ${store.secretLabel}.`);
    }
    if (apiSecret && !apiKey) return setError('Para guardar el secret introduce también la key.');
    setSaving(true);
    const res = await onSave({ ...form, name, endpoint_url: endpoint }, channel?.id ?? null, apiKey ? { apiKey, apiSecret } : undefined);
    setSaving(false);
    if (res.error) setError(res.error);
    else onClose();
  }

  async function clearCreds() {
    if (!channel || !window.confirm('¿Borrar las credenciales guardadas de este canal?')) return;
    const err = await onClearCredentials(channel.id);
    if (err) setError(err);
  }

  const attrOptions = (types?: string[]) => attrs.filter((a) => !types || types.includes(a.type));

  return (
    <Modal open={open} onClose={onClose} width={720} title={channel ? 'Editar canal' : 'Nuevo canal'}
      subtitle={channel ? channel.name : 'Destino donde se publican tus productos'}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
        </>
      }>
      <div className="modal-section-title">Identificación</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-name">Nombre del canal *</label>
          <input className="mf-input" id="cn-name" autoFocus placeholder="Ej: Tienda online" value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-type">Tipo</label>
          <select className="mf-select" id="cn-type" value={form.type} onChange={(e) => changeType(e.target.value as ChannelInput['type'])}>
            {CHANNEL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.icon} {t.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-status">Estado</label>
          <select className="mf-select" id="cn-status" value={form.status} onChange={(e) => set('status', e.target.value as ChannelInput['status'])}>
            {CHANNEL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-desc">Descripción</label>
          <input className="mf-input" id="cn-desc" placeholder="Notas internas del canal" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </div>
      </div>

      <div className="modal-section-title">Integración</div>
      <div className="ie-cat-grid">
        {integrations.map((o) => {
          if ('kind' in o) {
            const c = STORE_CONNECTORS[o.kind];
            return (
              <div key={o.id} role="button" tabIndex={0} className={cn('ie-cat-card', form.connector_kind === o.kind && 'selected')}
                onClick={() => chooseKind(o.kind)} onKeyDown={(e) => e.key === 'Enter' && chooseKind(o.kind)}>
                <div className="ie-cat-card-name">{c.icon} {c.label}{c.beta ? ' · beta' : ''}</div>
                <div className="ie-cat-card-meta">Sincronización directa</div>
              </div>
            );
          }
          const selected = form.connector_kind === 'none' && form.connector === o.id;
          return (
            <div key={o.id} role="button" tabIndex={0} className={cn('ie-cat-card', selected && 'selected')} title={o.note}
              onClick={() => chooseSoon(o.id)} onKeyDown={(e) => e.key === 'Enter' && chooseSoon(o.id)}>
              <div className="ie-cat-card-name">{o.icon} {o.label} <span className="tag tag-gray" style={{ fontSize: 9, marginLeft: 4 }}>Próximamente</span></div>
              <div className="ie-cat-card-meta">{o.note}</div>
            </div>
          );
        })}
        <div role="button" tabIndex={0} className={cn('ie-cat-card', form.connector_kind === 'none' && !soonSelected && 'selected')}
          onClick={() => chooseKind('none')} onKeyDown={(e) => e.key === 'Enter' && chooseKind('none')}>
          <div className="ie-cat-card-name">⊕ Otro / solo feed</div>
          <div className="ie-cat-card-meta">La plataforma descarga el feed</div>
        </div>
      </div>

      {soonSelected && (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '10px 12px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, margin: '12px 0' }}>
          La sincronización directa con <strong>{form.connector}</strong> llegará próximamente. Mientras tanto el canal funciona con el <strong>feed</strong> (activado abajo)
          o con un perfil de Import/Export; cuando el conector esté disponible podrás activarlo sin volver a publicar los productos.
        </div>
      )}
      {store ? (
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '10px 12px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, margin: '12px 0' }}>
          {store.help} <a href={store.doc} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>Ver guía ↗</a>
        </div>
      ) : !soonSelected && (
        <div className="mf-group" style={{ margin: '12px 0' }}>
          <label className="mf-label" htmlFor="cn-connector">Conector / Plataforma</label>
          <input className="mf-input" id="cn-connector" list="cn-connectors" placeholder="Amazon, SAP, Miravia…" value={form.connector ?? ''} onChange={(e) => set('connector', e.target.value)} />
          <datalist id="cn-connectors">{CONNECTORS.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      )}

      <div className="mf-group" style={{ marginBottom: 12 }}>
        <label className="mf-label" htmlFor="cn-endpoint">{store ? `${store.endpointLabel} *` : 'Endpoint / URL base'}</label>
        <input className="mf-input" id="cn-endpoint" placeholder={store?.endpointPlaceholder ?? 'https://…'} value={form.endpoint_url ?? ''} onChange={(e) => set('endpoint_url', e.target.value)} />
      </div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-apikey">{store?.keyLabel ?? 'API Key'} <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>(cifrada en Vault)</span></label>
          <input className="mf-input" id="cn-apikey" type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
            placeholder={channel?.api_key_hint ? `Guardada ${channel.api_key_hint} · escribe para cambiarla` : 'Introduce la clave…'} />
        </div>
        {(!store || store.secretLabel) && (
          <div className="mf-group">
            <label className="mf-label" htmlFor="cn-apisecret">{store?.secretLabel ?? 'API Secret (opcional)'}</label>
            <input className="mf-input" id="cn-apisecret" type="password" autoComplete="new-password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)}
              placeholder={channel?.api_key_hint && store?.secretLabel ? 'Guardado · escribe para cambiarlo' : 'Secret si aplica…'} />
          </div>
        )}
      </div>
      <div className="mf-hint" style={{ marginTop: 6 }}>
        Las credenciales se guardan cifradas y solo las lee el servidor de sincronización; no se pueden volver a ver desde la aplicación.
        {channel?.api_key_hint && <> · <button type="button" onClick={clearCreds} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0, fontSize: 'inherit' }}>Borrar credenciales</button></>}
      </div>

      <div className="modal-section-title">Idiomas del canal</div>
      <div className="mf-channel-list">
        {locales.map((l) => (
          <span key={l} className={cn('mf-channel-chip', form.locales.includes(l) && 'selected')} title={localeName(l)}
            onClick={() => set('locales', form.locales.includes(l) ? form.locales.filter((x) => x !== l) : [...form.locales, l])}>{l}</span>
        ))}
      </div>
      <div className="mf-hint" style={{ marginTop: 6 }}>Idiomas en los que publica este canal. Solo aparecen los configurados en Configuración → Idiomas.</div>

      {store && (
        <>
          <div className="modal-section-title">Qué se envía a {store.label}</div>
          <div className="modal-grid-2">
            <div className="mf-group">
              <label className="mf-label" htmlFor="cn-map-locale">Idioma de los textos</label>
              <select className="mf-select" id="cn-map-locale" value={form.settings.locale ?? form.locales[0] ?? ''} onChange={(e) => setSetting('locale', e.target.value)}>
                {form.locales.map((l) => <option key={l} value={l}>{l} · {localeName(l)}</option>)}
              </select>
            </div>
            {MAPPING.map((m) => (
              <div className="mf-group" key={m.key}>
                <label className="mf-label" htmlFor={`cn-map-${m.key}`}>{m.label}</label>
                <select className="mf-select" id={`cn-map-${m.key}`} value={(form.settings[m.key] as string) ?? ''} onChange={(e) => setSetting(m.key, e.target.value)}>
                  <option value="">— No enviar —</option>
                  {attrOptions(m.types).map((a) => <option key={a.code} value={a.code}>{a.name} ({a.code})</option>)}
                </select>
                {m.hint && <span className="mf-hint">{m.hint}</span>}
              </div>
            ))}
            {form.connector_kind === 'prestashop' && (
              <>
                <div className="mf-group">
                  <label className="mf-label" htmlFor="cn-ps-lang">ID de idioma en PrestaShop</label>
                  <input className="mf-input" id="cn-ps-lang" inputMode="numeric" placeholder="1" value={form.settings.presta_lang_id ?? ''} onChange={(e) => setSetting('presta_lang_id', e.target.value.replace(/\D/g, ''))} />
                </div>
                <div className="mf-group">
                  <label className="mf-label" htmlFor="cn-ps-cat">ID de categoría por defecto (opcional)</label>
                  <input className="mf-input" id="cn-ps-cat" inputMode="numeric" placeholder="2" value={form.settings.presta_category_id ?? ''} onChange={(e) => setSetting('presta_category_id', e.target.value.replace(/\D/g, ''))} />
                </div>
              </>
            )}
          </div>
          <div className="mf-hint" style={{ marginTop: 6 }}>
            Siempre se envían el nombre, el SKU, la categoría ({form.connector_kind === 'shopify' ? 'tipo de producto' : 'como referencia'}) y las imágenes del DAM (al crear el producto).
            {' '}El producto queda activo en la tienda si está «Publicado» en el PIM{form.only_published ? '' : ' o en cualquier estado'}; si no, como borrador.
          </div>
        </>
      )}

      <div className="modal-section-title">Feed de productos</div>
      <label className="mf-checkbox" style={{ width: 'fit-content' }}>
        <input type="checkbox" checked={form.feed_enabled} onChange={(e) => set('feed_enabled', e.target.checked)} />
        Activar feed (URL privada con token para que otra plataforma descargue los productos)
      </label>
      <div className="modal-grid-2" style={{ marginTop: 10 }}>
        <div className="mf-group" style={{ opacity: form.feed_enabled ? 1 : 0.5 }}>
          <label className="mf-label" htmlFor="cn-format">Formato del feed</label>
          <select className="mf-select" id="cn-format" value={form.feed_format} disabled={!form.feed_enabled} onChange={(e) => set('feed_format', e.target.value as 'json' | 'csv')}>
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
          </select>
        </div>
        <label className="mf-checkbox" style={{ alignSelf: 'end', paddingBottom: 8 }}>
          <input type="checkbox" checked={form.only_published} onChange={(e) => set('only_published', e.target.checked)} />
          Activo solo si el producto está «Publicado» en el PIM
        </label>
      </div>
    </Modal>
  );
}
