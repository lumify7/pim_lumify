'use client';

import { useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePermissions } from '@/hooks/usePermissions';
import { useImportExport } from '@/hooks/useImportExport';
import { ProfilesPanel } from '@/components/import-export/ProfilesPanel';
import { ImportPanel } from '@/components/import-export/ImportPanel';
import { IoHistory } from '@/components/import-export/IoHistory';
import { formatNumber } from '@/lib/format';
import { orgLocales } from '@/lib/locales';
import type { IoEntity, ProfileContext } from '@/lib/importExport';
import type { ModuleId } from '@/lib/modules';
import { cn } from '@/lib/utils';

/** Módulo de la plataforma que hay que poder editar para importar cada entidad. */
const WRITE_MODULE: Record<IoEntity, ModuleId> = {
  products: 'productos', categories: 'categorias', attributes: 'atributos', attribute_options: 'atributos', assets: 'dam',
};

export function ImportExportModule({ canWrite }: { canWrite: boolean }) {
  const locales = orgLocales(useCurrentUser().organization.locales);
  const perms = usePermissions();
  const io = useImportExport();
  const [tab, setTab] = useState<'profiles' | 'import'>('profiles');
  const [importProfileId, setImportProfileId] = useState<string | null>(null);

  const ctx: ProfileContext = {
    attributes: io.attributes, groups: io.groups, categories: io.categories, trees: io.trees,
    primary: locales[0], locales,
  };
  const importProfiles = io.profiles.filter((p) => p.usage !== 'export');
  const importProfile = importProfiles.find((p) => p.id === importProfileId);
  const canImport = canWrite && (!importProfile || perms.canWrite(WRITE_MODULE[importProfile.entity]));

  const imports = io.logs.filter((l) => l.type === 'import');
  const kpis = {
    profiles: io.profiles.length,
    imports: imports.length,
    exports: io.logs.filter((l) => l.type !== 'import').length,
    ok: imports.reduce((s, l) => s + l.rows_ok, 0),
    errors: imports.reduce((s, l) => s + l.rows_error, 0),
  };

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⇅" iconBg="rgba(16,185,129,0.12)" title="Import / Export"
        subtitle="Perfiles predefinidos para exportar e importar datos de forma segura"
        actions={<span className="pim-readonly-badge">👁 Solo lectura</span>} />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(kpis.profiles)}</div><div className="stat-chip-lbl">Perfiles</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(kpis.imports)}</div><div className="stat-chip-lbl">Importaciones</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(kpis.exports)}</div><div className="stat-chip-lbl">Exportaciones</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(kpis.ok)}</div><div className="stat-chip-lbl">Registros importados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(kpis.errors)}</div><div className="stat-chip-lbl">Filas con error</div></div>
      </div>

      {io.error && <div className="mf-error" style={{ marginBottom: 12 }}>{io.error}</div>}

      <div className="ie-tabs">
        <button className={cn('ie-tab', tab === 'profiles' && 'active')} onClick={() => setTab('profiles')}>☰ Perfiles y exportación</button>
        <button className={cn('ie-tab', tab === 'import' && 'active')} onClick={() => setTab('import')}>↑ Importar</button>
      </div>

      {io.loading ? (
        <div className="activity-time" style={{ padding: '12px 0' }}>Cargando…</div>
      ) : (
        <>
          <div className={cn('ie-panel', tab === 'profiles' && 'active')}>
            <ProfilesPanel profiles={io.profiles} ctx={ctx} canWrite={canWrite}
              onSave={io.saveProfile} onCreateMany={io.createProfiles} onDelete={io.deleteProfile}
              onImport={(p) => { setImportProfileId(p.id); setTab('import'); }}
              fetchProducts={io.fetchProducts} fetchAssets={io.fetchAssets} logOperation={io.logOperation} />
          </div>
          <div className={cn('ie-panel', tab === 'import' && 'active')}>
            <ImportPanel profiles={importProfiles} profileId={importProfileId} onProfileChange={setImportProfileId}
              ctx={ctx} canImport={canImport}
              fetchExistingKeys={io.fetchExistingKeys} importRows={io.importRows} logOperation={io.logOperation} />
          </div>
        </>
      )}

      <IoHistory logs={io.logs} profiles={io.profiles} />
    </div>
  );
}
