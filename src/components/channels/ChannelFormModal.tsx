'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { CHANNEL_STATUSES, CHANNEL_TYPES, CONNECTORS, isValidEndpoint, type Channel, type ChannelInput } from '@/lib/channels';
import { localeName, orgLocales } from '@/lib/locales';
import { cn } from '@/lib/utils';

const EMPTY: ChannelInput = {
  name: '', type: 'ecommerce', connector: '', endpoint_url: '', description: '', locales: [], status: 'pending',
  feed_enabled: false, feed_format: 'json', only_published: true,
};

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
  const locales = orgLocales(useCurrentUser().organization.locales);
  const [form, setForm] = useState<ChannelInput>(EMPTY);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setApiKey('');
    setApiSecret('');
    if (channel) {
      const { name, type, connector, endpoint_url, description, locales: l, status, feed_enabled, feed_format, only_published } = channel;
      setForm({ name, type, connector: connector ?? '', endpoint_url: endpoint_url ?? '', description: description ?? '', locales: l, status, feed_enabled, feed_format, only_published });
    } else setForm({ ...EMPTY, locales: [locales[0]] });
  }, [open, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof ChannelInput>(k: K, v: ChannelInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const name = form.name.trim();
    if (!name) return setError('El nombre del canal es obligatorio.');
    if (existingNames.some((n) => n.toLowerCase() === name.toLowerCase() && n !== channel?.name)) return setError('Ya existe un canal con ese nombre.');
    if (!form.locales.length) return setError('Elige al menos un idioma de publicación.');
    if (!isValidEndpoint(form.endpoint_url?.trim() ?? '')) return setError('El endpoint debe ser una URL que empiece por https://');
    if (apiSecret && !apiKey) return setError('Para guardar el API secret introduce también la API key.');
    setSaving(true);
    const res = await onSave({ ...form, name }, channel?.id ?? null, apiKey ? { apiKey, apiSecret } : undefined);
    setSaving(false);
    if (res.error) setError(res.error);
    else onClose();
  }

  async function clearCreds() {
    if (!channel || !window.confirm('¿Borrar las credenciales guardadas de este canal?')) return;
    const err = await onClearCredentials(channel.id);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={onClose} width={680} title={channel ? 'Editar canal' : 'Nuevo canal'}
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
          <select className="mf-select" id="cn-type" value={form.type} onChange={(e) => set('type', e.target.value as ChannelInput['type'])}>
            {CHANNEL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.icon} {t.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-connector">Conector / Plataforma</label>
          <input className="mf-input" id="cn-connector" list="cn-connectors" placeholder="Shopify, Amazon, SAP…" value={form.connector ?? ''} onChange={(e) => set('connector', e.target.value)} />
          <datalist id="cn-connectors">{CONNECTORS.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-status">Estado</label>
          <select className="mf-select" id="cn-status" value={form.status} onChange={(e) => set('status', e.target.value as ChannelInput['status'])}>
            {CHANNEL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>
      <div className="mf-group" style={{ marginTop: 12 }}>
        <label className="mf-label" htmlFor="cn-desc">Descripción</label>
        <input className="mf-input" id="cn-desc" placeholder="Notas internas del canal" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
      </div>

      <div className="modal-section-title">API & Conexión</div>
      <div className="mf-group" style={{ marginBottom: 12 }}>
        <label className="mf-label" htmlFor="cn-endpoint">Endpoint / URL base</label>
        <input className="mf-input" id="cn-endpoint" type="url" placeholder="https://…" value={form.endpoint_url ?? ''} onChange={(e) => set('endpoint_url', e.target.value)} />
      </div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-apikey">API Key <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>(cifrada en Vault)</span></label>
          <input className="mf-input" id="cn-apikey" type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
            placeholder={channel?.api_key_hint ? `Guardada ${channel.api_key_hint} · escribe para cambiarla` : 'Introduce la API key…'} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-apisecret">API Secret (opcional)</label>
          <input className="mf-input" id="cn-apisecret" type="password" autoComplete="new-password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)}
            placeholder="API secret si aplica…" />
        </div>
      </div>
      <div className="mf-hint" style={{ marginTop: 6 }}>
        Las credenciales se guardan cifradas y no se pueden volver a leer desde la aplicación.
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

      <div className="modal-section-title">Feed de productos</div>
      <label className="mf-checkbox" style={{ width: 'fit-content' }}>
        <input type="checkbox" checked={form.feed_enabled} onChange={(e) => set('feed_enabled', e.target.checked)} />
        Activar feed (URL privada con token para que la plataforma descargue los productos)
      </label>
      <div className="modal-grid-2" style={{ marginTop: 10, opacity: form.feed_enabled ? 1 : 0.5 }}>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cn-format">Formato por defecto</label>
          <select className="mf-select" id="cn-format" value={form.feed_format} disabled={!form.feed_enabled} onChange={(e) => set('feed_format', e.target.value as 'json' | 'csv')}>
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
          </select>
        </div>
        <label className="mf-checkbox" style={{ alignSelf: 'end', paddingBottom: 8 }}>
          <input type="checkbox" checked={form.only_published} disabled={!form.feed_enabled} onChange={(e) => set('only_published', e.target.checked)} />
          Incluir solo productos en estado «Publicado»
        </label>
      </div>
    </Modal>
  );
}
