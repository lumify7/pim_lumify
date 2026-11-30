'use client';

import { useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useImportExport } from '@/hooks/useImportExport';
import { ExportWizard } from '@/components/import-export/ExportWizard';
import { ImportPanel } from '@/components/import-export/ImportPanel';
import { IoHistory } from '@/components/import-export/IoHistory';
import { formatNumber } from '@/lib/format';
import { orgLocales } from '@/lib/locales';
import { cn } from '@/lib/utils';

export function ImportExportModule({ canWrite, canImport }: { canWrite: boolean; canImport: boolean }) {
  const locales = orgLocales(useCurrentUser().organization.locales);
  const io = useImportExport();
  const [tab, setTab] = useState<'export' | 'import'>('export');

  const imports = io.logs.filter((l) => l.type === 'import');
  const kpis = {
    imports: imports.length,
    exports: io.logs.filter((l) => l.type !== 'import').length,
    ok: imports.filter((l) => l.entity === 'products').reduce((s, l) => s + l.rows_ok, 0),
    errors: imports.reduce((s, l) => s + l.rows_error, 0),
  };

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⇅" iconBg="rgba(16,185,129,0.12)" title="Import / Export"
        subtitle="Plantillas inteligentes por tipología de producto"
        actions={<span className="pim-readonly-badge">👁 Solo lectura</span>} />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(kpis.imports)}</div><div className="stat-chip-lbl">Importaciones</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(kpis.exports)}</div><div className="stat-chip-lbl">Exportaciones</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(kpis.ok)}</div><div className="stat-chip-lbl">Productos importados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(kpis.errors)}</div><div className="stat-chip-lbl">Filas con error</div></div>
      </div>

      {io.error && <div className="mf-error" style={{ marginBottom: 12 }}>{io.error}</div>}

      <div className="ie-tabs">
        <button className={cn('ie-tab', tab === 'export' && 'active')} onClick={() => setTab('export')}>↓ Exportar plantilla</button>
        <button className={cn('ie-tab', tab === 'import' && 'active')} onClick={() => setTab('import')}>↑ Importar productos</button>
      </div>

      {io.loading ? (
        <div className="activity-time" style={{ padding: '12px 0' }}>Cargando…</div>
      ) : (
        <>
          <div className={cn('ie-panel', tab === 'export' && 'active')}>
            <ExportWizard trees={io.trees} categories={io.categories} productCounts={io.productCounts} groups={io.groups}
              attributes={io.attributes} locales={locales} canWrite={canWrite}
              fetchProducts={io.fetchProducts} logOperation={io.logOperation} />
          </div>
          <div className={cn('ie-panel', tab === 'import' && 'active')}>
            <ImportPanel attributes={io.attributes} categories={io.categories} locales={locales} canImport={canImport}
              fetchSkus={io.fetchSkus} importRows={io.importRows} logOperation={io.logOperation} onImported={io.reload} />
          </div>
        </>
      )}

      <IoHistory logs={io.logs} />
    </div>
  );
}
